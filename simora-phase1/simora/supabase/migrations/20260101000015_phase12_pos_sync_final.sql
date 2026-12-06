-- ==============================================================================
-- 911 SYSTEMS | SIMORA POS — PHASE 12: FINAL TENANT-SAFE POS SYNC
--
-- Fixes & Hardening:
--   1. Drops legacy 1-arg pos_sync(jsonb) and pos_catalog_snapshot(timestamptz)
--      so no un-scoped RPC overload can ever be called.
--   2. Makes sale_items.variant_id and sales_return_items.variant_id nullable
--      with ON DELETE SET NULL.
--   3. Variant belonging to ANOTHER tenant -> REJECTED (cross_tenant_variant_rejected).
--   4. UNKNOWN variant (deleted or local-only) -> sale kept with variant_id NULL
--      + "unknown_variant" anomaly, NO stock movement written.
--   5. Validates returns against original sale_id & remaining returnable qty,
--      blocks duplicate returns, and records approved_by.
--
-- ROLLBACK / RECOVERY NOTE:
--   Re-apply 20260101000011_phase9_multi_tenant_saas.sql to restore prior pos_sync.
-- ==============================================================================

drop function if exists pos_sync(jsonb);
drop function if exists pos_catalog_snapshot(timestamptz);

alter table sale_items alter column variant_id drop not null;
alter table sales_return_items alter column variant_id drop not null;

alter table sale_items drop constraint if exists sale_items_variant_id_fkey;
alter table sale_items add constraint sale_items_variant_id_fkey
  foreign key (variant_id) references product_variants(id) on delete set null;

alter table sales_return_items drop constraint if exists sales_return_items_variant_id_fkey;
alter table sales_return_items add constraint sales_return_items_variant_id_fkey
  foreign key (variant_id) references product_variants(id) on delete set null;

alter table sales_returns add column if not exists approved_by uuid references auth.users(id);

create or replace function pos_sync(
  p_batch jsonb,
  p_tenant_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tenant_id uuid;
  v_tenant_status text;
  v_results jsonb := '[]'::jsonb;
  v_item jsonb;
  v_op_id text;
  v_op_type text;
  v_payload jsonb;
  v_sale_id uuid;
  v_shift_id uuid;
  v_return_id uuid;
  v_movement_id uuid;
  v_device_id text;
  v_anomalies jsonb;
  v_sale_item jsonb;
  v_payment jsonb;
  v_ret_item jsonb;
  v_catalog_price numeric;
  v_variant_tenant uuid;
  v_safe_variant uuid;
  v_exists boolean;
  v_actor uuid;
  v_raw_actor text;
  v_safe_shift_id uuid;
  v_orig_sale_id uuid;
  v_sold_qty int;
  v_already_returned int;
  v_req_ret_qty int;
begin
  v_tenant_id := coalesce(p_tenant_id, current_user_tenant_id());
  if v_tenant_id is null or not is_tenant_member(v_tenant_id) then
    raise exception 'forbidden';
  end if;

  select status into v_tenant_status from tenants where id = v_tenant_id;
  if v_tenant_status not in ('active', 'trial') then
    raise exception 'tenant_suspended';
  end if;

  if jsonb_typeof(p_batch) <> 'array' then
    raise exception 'batch_must_be_array';
  end if;

  for v_item in select * from jsonb_array_elements(p_batch) loop
    v_op_id := v_item ->> 'id';
    v_op_type := v_item ->> 'type';
    v_payload := v_item -> 'payload';
    v_device_id := nullif(trim(v_payload ->> 'device_id'), '');

    v_raw_actor := coalesce(
      nullif(v_payload ->> 'cashier_id', ''),
      nullif(v_payload ->> 'opened_by', ''),
      nullif(v_payload ->> 'closed_by', ''),
      nullif(v_payload ->> 'created_by', '')
    );
    v_actor := auth.uid();
    if v_raw_actor is not null then
      begin
        select id into v_actor from auth.users where id = v_raw_actor::uuid;
        if v_actor is null then v_actor := auth.uid(); end if;
      exception when others then
        v_actor := auth.uid();
      end;
    end if;

    begin
      if v_device_id is not null then
        insert into devices (tenant_id, id, name, prefix)
        values (
          v_tenant_id, v_device_id, v_device_id,
          coalesce(nullif(left(regexp_replace(v_device_id, '[^A-Za-z0-9]', '', 'g'), 6), ''), 'POS1')
        )
        on conflict (tenant_id, id) do nothing;
        update devices set last_seen = now() where tenant_id = v_tenant_id and id = v_device_id;
      end if;

      if v_op_type = 'shift_open' then
        v_shift_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from shifts where id = v_shift_id and tenant_id = v_tenant_id) into v_exists;
        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into shifts (id, tenant_id, device_id, opened_by, cashier_name, opening_cash, status, opened_at)
          values (
            v_shift_id, v_tenant_id, v_device_id, v_actor,
            nullif(v_payload ->> 'cashier_name', ''),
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
          closed_by = v_actor,
          counted_cash = (v_payload ->> 'counted_cash')::numeric,
          expected_cash = (v_payload ->> 'expected_cash')::numeric,
          cash_sales_total = coalesce((v_payload ->> 'cash_sales_total')::numeric, 0),
          cash_refunds_total = coalesce((v_payload ->> 'cash_refunds_total')::numeric, 0),
          card_total = coalesce((v_payload ->> 'card_total')::numeric, 0),
          handover_to = nullif(v_payload ->> 'handover_to', ''),
          handover_notes = nullif(v_payload ->> 'handover_notes', ''),
          notes = coalesce(nullif(v_payload ->> 'handover_notes', ''), v_payload ->> 'notes'),
          closed_at = coalesce((v_payload ->> 'closed_at')::timestamptz, now())
        where id = v_shift_id and tenant_id = v_tenant_id and status = 'open';
        v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');

      elsif v_op_type = 'cash_movement' then
        v_movement_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from cash_movements where id = v_movement_id and tenant_id = v_tenant_id) into v_exists;
        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into cash_movements (id, tenant_id, shift_id, type, amount, reason, created_by, created_at)
          values (
            v_movement_id, v_tenant_id, (v_payload ->> 'shift_id')::uuid,
            v_payload ->> 'type', (v_payload ->> 'amount')::numeric,
            coalesce(v_payload ->> 'reason', 'POS cash movement'),
            v_actor, coalesce((v_payload ->> 'created_at')::timestamptz, now())
          )
          on conflict (id) do nothing;
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');
        end if;

      elsif v_op_type = 'sale' then
        v_sale_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from sales where id = v_sale_id and tenant_id = v_tenant_id) into v_exists;

        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          v_anomalies := '[]'::jsonb;
          v_safe_shift_id := null;
          if nullif(v_payload ->> 'shift_id', '') is not null then
            select id into v_safe_shift_id from shifts where id = (v_payload ->> 'shift_id')::uuid and tenant_id = v_tenant_id;
          end if;

          insert into sales (
            id, tenant_id, receipt_no, device_id, shift_id, cashier_id, customer_id,
            subtotal, discount_total, total, status, notes, created_at_client, synced_at
          ) values (
            v_sale_id, v_tenant_id, v_payload ->> 'receipt_no', v_device_id,
            v_safe_shift_id, v_actor, nullif(v_payload ->> 'customer_id', '')::uuid,
            coalesce((v_payload ->> 'subtotal')::numeric, 0),
            coalesce((v_payload ->> 'discount_total')::numeric, 0),
            coalesce((v_payload ->> 'total')::numeric, 0),
            coalesce(v_payload ->> 'status', 'completed'),
            v_payload ->> 'notes',
            coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
            now()
          );

          for v_sale_item in select * from jsonb_array_elements(v_payload -> 'items') loop
            v_variant_tenant := null;
            v_safe_variant := null;
            if nullif(v_sale_item ->> 'variant_id', '') is not null then
              select pv.tenant_id into v_variant_tenant
              from product_variants pv
              where pv.id = (v_sale_item ->> 'variant_id')::uuid;
            end if;

            if v_variant_tenant is not null and v_variant_tenant <> v_tenant_id then
              -- Variant belongs to ANOTHER tenant: reject entire sale
              raise exception 'cross_tenant_variant_rejected: %', v_sale_item ->> 'variant_id';
            elsif v_variant_tenant = v_tenant_id then
              v_safe_variant := (v_sale_item ->> 'variant_id')::uuid;
              select coalesce(p.sale_price, p.price) into v_catalog_price
              from product_variants pv
              join products p on p.id = pv.product_id
              where pv.id = v_safe_variant and pv.tenant_id = v_tenant_id;

              if v_catalog_price is not null and (v_sale_item ->> 'unit_price')::numeric <> v_catalog_price then
                v_anomalies := v_anomalies || jsonb_build_object(
                  'type', 'price_mismatch',
                  'variant_id', v_safe_variant,
                  'expected', v_catalog_price,
                  'actual', (v_sale_item ->> 'unit_price')::numeric
                );
              end if;
            else
              -- Unknown variant: preserve sale with NULL variant_id + anomaly, NO stock movement
              v_safe_variant := null;
              v_anomalies := v_anomalies || jsonb_build_object(
                'type', 'unknown_variant',
                'raw_variant_id', v_sale_item ->> 'variant_id',
                'sku', v_sale_item ->> 'sku'
              );
            end if;

            insert into sale_items (
              id, tenant_id, sale_id, variant_id, name_snapshot, sku, barcode, qty, unit_price, unit_cost, discount
            ) values (
              coalesce(nullif(v_sale_item ->> 'id', '')::uuid, gen_random_uuid()),
              v_tenant_id, v_sale_id, v_safe_variant,
              coalesce(v_sale_item ->> 'name_snapshot', 'Item'),
              v_sale_item ->> 'sku', v_sale_item ->> 'barcode',
              (v_sale_item ->> 'qty')::int, (v_sale_item ->> 'unit_price')::numeric,
              coalesce((v_sale_item ->> 'unit_cost')::numeric, 0),
              coalesce((v_sale_item ->> 'discount')::numeric, 0)
            )
            on conflict (id) do nothing;

            if v_safe_variant is not null then
              v_movement_id := coalesce(nullif(v_sale_item ->> 'movement_id', '')::uuid, gen_random_uuid());
              insert into stock_movements (
                id, tenant_id, variant_id, qty_delta, reason, ref_id, device_id, created_by, created_at_client, synced_at
              ) values (
                v_movement_id, v_tenant_id, v_safe_variant,
                -((v_sale_item ->> 'qty')::int), 'sale'::stock_movement_reason,
                v_payload ->> 'receipt_no', v_device_id, v_actor,
                coalesce((v_payload ->> 'created_at_client')::timestamptz, now()), now()
              )
              on conflict (id) do nothing;
            end if;
          end loop;

          for v_payment in select * from jsonb_array_elements(v_payload -> 'payments') loop
            insert into sale_payments (id, tenant_id, sale_id, method, amount, reference)
            values (
              coalesce(nullif(v_payment ->> 'id', '')::uuid, gen_random_uuid()),
              v_tenant_id, v_sale_id, v_payment ->> 'method',
              (v_payment ->> 'amount')::numeric, v_payment ->> 'reference'
            )
            on conflict (id) do nothing;
          end loop;

          if jsonb_array_length(v_anomalies) > 0 then
            update sales set anomalies = v_anomalies where id = v_sale_id and tenant_id = v_tenant_id;
          end if;

          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted', 'anomalies', v_anomalies);
        end if;

      elsif v_op_type = 'return' then
        v_return_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from sales_returns where id = v_return_id and tenant_id = v_tenant_id) into v_exists;
        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          v_orig_sale_id := nullif(v_payload ->> 'sale_id', '')::uuid;
          if v_orig_sale_id is null or not exists(select 1 from sales where id = v_orig_sale_id and tenant_id = v_tenant_id) then
            raise exception 'invalid_return_sale_id';
          end if;

          insert into sales_returns (id, tenant_id, return_no, sale_id, device_id, cashier_id, approved_by, refund_total, refund_method, reason, created_at_client)
          values (
            v_return_id, v_tenant_id, v_payload ->> 'return_no', v_orig_sale_id, v_device_id, v_actor,
            coalesce(nullif(v_payload ->> 'approved_by', '')::uuid, v_actor),
            coalesce((v_payload ->> 'refund_total')::numeric, 0),
            coalesce(v_payload ->> 'refund_method', 'cash'),
            v_payload ->> 'reason',
            coalesce((v_payload ->> 'created_at_client')::timestamptz, now())
          );

          for v_ret_item in select * from jsonb_array_elements(v_payload -> 'items') loop
            v_safe_variant := nullif(v_ret_item ->> 'variant_id', '')::uuid;
            v_req_ret_qty := (v_ret_item ->> 'qty')::int;

            select coalesce(sum(qty), 0) into v_sold_qty
            from sale_items
            where sale_id = v_orig_sale_id and variant_id = v_safe_variant and tenant_id = v_tenant_id;

            select coalesce(sum(sri.qty), 0) into v_already_returned
            from sales_return_items sri
            join sales_returns sr on sr.id = sri.return_id
            where sr.sale_id = v_orig_sale_id and sri.variant_id = v_safe_variant and sr.tenant_id = v_tenant_id and sr.id <> v_return_id;

            if v_req_ret_qty <= 0 or (v_already_returned + v_req_ret_qty) > v_sold_qty then
              raise exception 'return_qty_exceeds_sold';
            end if;

            insert into sales_return_items (id, tenant_id, return_id, variant_id, qty, refund_unit_price)
            values (
              coalesce(nullif(v_ret_item ->> 'id', '')::uuid, gen_random_uuid()),
              v_tenant_id, v_return_id, v_safe_variant, v_req_ret_qty, (v_ret_item ->> 'refund_unit_price')::numeric
            )
            on conflict (id) do nothing;

            if v_safe_variant is not null then
              insert into stock_movements (id, tenant_id, variant_id, qty_delta, reason, ref_id, device_id, created_by, created_at_client, synced_at)
              values (
                gen_random_uuid(), v_tenant_id, v_safe_variant, v_req_ret_qty,
                'return'::stock_movement_reason, v_payload ->> 'return_no', v_device_id, v_actor,
                coalesce((v_payload ->> 'created_at_client')::timestamptz, now()), now()
              );
            end if;
          end loop;

          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');
        end if;
      end if;

    exception when others then
      v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'error', 'error', sqlerrm);
    end;
  end loop;

  return v_results;
end;
$$;

grant execute on function pos_sync(jsonb, uuid) to authenticated;
