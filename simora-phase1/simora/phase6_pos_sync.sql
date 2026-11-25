-- ==============================================================================
-- SIMORA — Phase 6 Migration: Idempotent POS Sync RPC & Catalog Snapshot
-- Fully additive, idempotent, safe to re-run
-- ==============================================================================

-- 1. Schema version setting for client compatibility check
insert into settings (key, value)
values ('pos_schema_version', '"1.0.0"'::jsonb)
on conflict (key) do nothing;

-- 2. Add anomaly flags column to sales if not exists
alter table sales add column if not exists anomalies jsonb default '[]'::jsonb;

-- 3. Catalog Snapshot & Delta Sync RPC
create or replace function pos_catalog_snapshot(p_since timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_schema_version text;
  v_products jsonb;
  v_variants jsonb;
  v_settings jsonb;
  v_server_time timestamptz := now();
begin
  if not is_staff() then
    raise exception 'forbidden';
  end if;

  select value #>> '{}' into v_schema_version from settings where key = 'pos_schema_version';

  select coalesce(jsonb_agg(p), '[]'::jsonb) into v_products
  from (
    select id, name_ar, name_en, price, sale_price, is_active, updated_at
    from products
    where p_since is null or updated_at >= p_since
  ) p;

  select coalesce(jsonb_agg(v), '[]'::jsonb) into v_variants
  from (
    select
      pv.id,
      pv.product_id,
      pv.sku,
      pv.barcode,
      pv.size,
      pv.color,
      pv.stock,
      coalesce(pr.name_ar, pr.name_en) as name_snapshot,
      pr.cost_price,
      coalesce(pv.updated_at, pr.updated_at, now()) as updated_at
    from product_variants pv
    join products pr on pr.id = pv.product_id
    where p_since is null or coalesce(pv.updated_at, pr.updated_at) >= p_since
  ) v;

  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_settings
  from settings
  where key in (
    'brand_name', 'currency', 'low_stock_threshold',
    'receipt_header', 'receipt_footer', 'return_policy',
    'paper_width', 'pos_schema_version'
  );

  return jsonb_build_object(
    'schema_version', coalesce(v_schema_version, '1.0.0'),
    'server_time', v_server_time,
    'products', v_products,
    'variants', v_variants,
    'settings', v_settings
  );
end;
$$;

revoke all on function pos_catalog_snapshot(timestamptz) from public, anon;
grant execute on function pos_catalog_snapshot(timestamptz) to authenticated, service_role;

-- 4. Idempotent POS Sync RPC: pos_sync(batch jsonb)
-- Processes an array of operations:
--   { id: uuid, type: 'shift_open' | 'shift_close' | 'sale' | 'return' | 'cash_movement', payload: {...} }
-- Never rejects completed sales for negative stock; flags price/discount anomalies instead.
-- Replaying the exact same batch changes nothing (returns 'duplicate').
create or replace function pos_sync(p_batch jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_results jsonb := '[]'::jsonb;
  v_item jsonb;
  v_op_id text;
  v_op_type text;
  v_payload jsonb;
  v_sale_id uuid;
  v_shift_id uuid;
  v_return_id uuid;
  v_movement_id uuid;
  v_anomalies jsonb;
  v_sale_item jsonb;
  v_payment jsonb;
  v_ret_item jsonb;
  v_catalog_price numeric;
  v_exists boolean;
begin
  if not is_staff() then
    raise exception 'forbidden';
  end if;

  if jsonb_typeof(p_batch) <> 'array' then
    raise exception 'batch_must_be_array';
  end if;

  for v_item in select * from jsonb_array_elements(p_batch) loop
    v_op_id := v_item ->> 'id';
    v_op_type := v_item ->> 'type';
    v_payload := v_item -> 'payload';

    begin
      if v_op_type = 'shift_open' then
        v_shift_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from shifts where id = v_shift_id) into v_exists;
        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into shifts (id, device_id, opened_by, opening_cash, status, opened_at)
          values (
            v_shift_id,
            v_payload ->> 'device_id',
            coalesce((v_payload ->> 'cashier_id')::uuid, auth.uid()),
            coalesce((v_payload ->> 'opening_cash')::numeric, 0),
            'open',
            coalesce((v_payload ->> 'opened_at')::timestamptz, now())
          )
          on conflict (id) do nothing;
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');
        end if;

      elsif v_op_type = 'shift_close' then
        v_shift_id := (v_payload ->> 'id')::uuid;
        update shifts
        set
          status = 'closed',
          closed_by = coalesce((v_payload ->> 'closed_by')::uuid, auth.uid()),
          counted_cash = (v_payload ->> 'counted_cash')::numeric,
          expected_cash = (v_payload ->> 'expected_cash')::numeric,
          notes = v_payload ->> 'notes',
          closed_at = coalesce((v_payload ->> 'closed_at')::timestamptz, now())
        where id = v_shift_id and status = 'open';
        v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');

      elsif v_op_type = 'cash_movement' then
        v_movement_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from cash_movements where id = v_movement_id) into v_exists;
        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into cash_movements (id, shift_id, type, amount, reason, created_by, created_at)
          values (
            v_movement_id,
            (v_payload ->> 'shift_id')::uuid,
            v_payload ->> 'type',
            (v_payload ->> 'amount')::numeric,
            coalesce(v_payload ->> 'reason', 'POS cash movement'),
            coalesce((v_payload ->> 'created_by')::uuid, auth.uid()),
            coalesce((v_payload ->> 'created_at')::timestamptz, now())
          )
          on conflict (id) do nothing;
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');
        end if;

      elsif v_op_type = 'sale' then
        v_sale_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from sales where id = v_sale_id) into v_exists;

        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          v_anomalies := '[]'::jsonb;

          insert into sales (
            id, receipt_no, device_id, shift_id, cashier_id, customer_id,
            subtotal, discount_total, total, status, notes, created_at_client, synced_at
          ) values (
            v_sale_id,
            v_payload ->> 'receipt_no',
            v_payload ->> 'device_id',
            (v_payload ->> 'shift_id')::uuid,
            coalesce((v_payload ->> 'cashier_id')::uuid, auth.uid()),
            nullif(v_payload ->> 'customer_id', '')::uuid,
            coalesce((v_payload ->> 'subtotal')::numeric, 0),
            coalesce((v_payload ->> 'discount_total')::numeric, 0),
            coalesce((v_payload ->> 'total')::numeric, 0),
            coalesce(v_payload ->> 'status', 'completed'),
            v_payload ->> 'notes',
            coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
            now()
          );

          -- Insert sale items & deduct stock via append-only ledger
          for v_sale_item in select * from jsonb_array_elements(v_payload -> 'items') loop
            -- Check catalog price for anomaly flagging (never reject)
            select coalesce(p.sale_price, p.price) into v_catalog_price
            from product_variants pv
            join products p on p.id = pv.product_id
            where pv.id = (v_sale_item ->> 'variant_id')::uuid;

            if v_catalog_price is not null and (v_sale_item ->> 'unit_price')::numeric <> v_catalog_price then
              v_anomalies := v_anomalies || jsonb_build_object(
                'type', 'price_mismatch',
                'variant_id', v_sale_item ->> 'variant_id',
                'expected', v_catalog_price,
                'actual', (v_sale_item ->> 'unit_price')::numeric
              );
            end if;

            insert into sale_items (
              id, sale_id, variant_id, name_snapshot, sku, barcode, qty, unit_price, unit_cost, discount
            ) values (
              coalesce(nullif(v_sale_item ->> 'id', '')::uuid, gen_random_uuid()),
              v_sale_id,
              (v_sale_item ->> 'variant_id')::uuid,
              coalesce(v_sale_item ->> 'name_snapshot', 'Item'),
              v_sale_item ->> 'sku',
              v_sale_item ->> 'barcode',
              (v_sale_item ->> 'qty')::int,
              (v_sale_item ->> 'unit_price')::numeric,
              coalesce((v_sale_item ->> 'unit_cost')::numeric, 0),
              coalesce((v_sale_item ->> 'discount')::numeric, 0)
            )
            on conflict (id) do nothing;

            -- Idempotent stock_movement keyed by deterministic/client UUID if provided
            v_movement_id := coalesce(
              nullif(v_sale_item ->> 'movement_id', '')::uuid,
              gen_random_uuid()
            );

            insert into stock_movements (
              id, variant_id, qty_delta, reason, ref_id, device_id, created_by, created_at_client, synced_at
            ) values (
              v_movement_id,
              (v_sale_item ->> 'variant_id')::uuid,
              -((v_sale_item ->> 'qty')::int),
              'sale'::stock_movement_reason,
              v_payload ->> 'receipt_no',
              v_payload ->> 'device_id',
              coalesce((v_payload ->> 'cashier_id')::uuid, auth.uid()),
              coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
              now()
            )
            on conflict (id) do nothing;
          end loop;

          -- Insert sale payments
          for v_payment in select * from jsonb_array_elements(v_payload -> 'payments') loop
            insert into sale_payments (id, sale_id, method, amount, reference)
            values (
              coalesce(nullif(v_payment ->> 'id', '')::uuid, gen_random_uuid()),
              v_sale_id,
              v_payment ->> 'method',
              (v_payment ->> 'amount')::numeric,
              v_payment ->> 'reference'
            )
            on conflict (id) do nothing;
          end loop;

          if jsonb_array_length(v_anomalies) > 0 then
            update sales set anomalies = v_anomalies where id = v_sale_id;
          end if;

          v_results := v_results || jsonb_build_object(
            'id', v_op_id,
            'status', 'inserted',
            'anomalies', v_anomalies
          );
        end if;

      elsif v_op_type = 'return' then
        v_return_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from sales_returns where id = v_return_id) into v_exists;

        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into sales_returns (
            id, return_no, sale_id, device_id, cashier_id, refund_total, refund_method, created_at_client, synced_at
          ) values (
            v_return_id,
            v_payload ->> 'return_no',
            nullif(v_payload ->> 'sale_id', '')::uuid,
            v_payload ->> 'device_id',
            coalesce((v_payload ->> 'cashier_id')::uuid, auth.uid()),
            coalesce((v_payload ->> 'refund_total')::numeric, 0),
            coalesce(v_payload ->> 'refund_method', 'cash'),
            coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
            now()
          );

          for v_ret_item in select * from jsonb_array_elements(v_payload -> 'items') loop
            insert into sales_return_items (id, return_id, variant_id, qty, refund_unit_price)
            values (
              coalesce(nullif(v_ret_item ->> 'id', '')::uuid, gen_random_uuid()),
              v_return_id,
              (v_ret_item ->> 'variant_id')::uuid,
              (v_ret_item ->> 'qty')::int,
              (v_ret_item ->> 'refund_unit_price')::numeric
            )
            on conflict (id) do nothing;

            v_movement_id := coalesce(
              nullif(v_ret_item ->> 'movement_id', '')::uuid,
              gen_random_uuid()
            );

            insert into stock_movements (
              id, variant_id, qty_delta, reason, ref_id, device_id, created_by, created_at_client, synced_at
            ) values (
              v_movement_id,
              (v_ret_item ->> 'variant_id')::uuid,
              (v_ret_item ->> 'qty')::int,
              'return'::stock_movement_reason,
              v_payload ->> 'return_no',
              v_payload ->> 'device_id',
              coalesce((v_payload ->> 'cashier_id')::uuid, auth.uid()),
              coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
              now()
            )
            on conflict (id) do nothing;
          end loop;

          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');
        end if;

      else
        v_results := v_results || jsonb_build_object(
          'id', v_op_id,
          'status', 'error',
          'error', 'unknown_operation_type'
        );
      end if;

    exception when others then
      v_results := v_results || jsonb_build_object(
        'id', v_op_id,
        'status', 'error',
        'error', SQLERRM
      );
    end;
  end loop;

  return v_results;
end;
$$;

revoke all on function pos_sync(jsonb) from public, anon;
grant execute on function pos_sync(jsonb) to authenticated, service_role;
