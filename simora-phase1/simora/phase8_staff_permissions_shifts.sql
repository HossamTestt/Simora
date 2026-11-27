-- ==============================================================================
-- SIMORA — Phase 8 Migration:
-- 1. Helper functions: is_staff(), is_owner()
-- 2. Device password (device_pin_hash) on devices
-- 3. POS Staff table (pos_staff) with PIN hash & granular permissions
-- 4. Granular permissions on staff_profiles for web admin
-- 5. Shift Handover audit columns on shifts
-- 6. Updated pos_catalog_snapshot & pos_sync RPCs
-- ==============================================================================

-- 0. Ensure helper functions exist (idempotent)
create or replace function is_staff()
returns boolean
language sql security definer set search_path = public
stable
as $$
  select exists (
    select 1 from staff_profiles
    where user_id = auth.uid()
  );
$$;

create or replace function is_owner()
returns boolean
language sql security definer set search_path = public
stable
as $$
  select exists (
    select 1 from staff_profiles
    where user_id = auth.uid()
      and role in ('owner', 'system_admin')
  );
$$;

-- 1. Device password hash
alter table devices add column if not exists device_pin_hash text;

-- 2. Granular permissions on web staff_profiles
alter table staff_profiles add column if not exists permissions jsonb not null default '{}'::jsonb;

-- 3. POS Staff table (supports POS-only PIN employees without requiring auth.users email)
create table if not exists pos_staff (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  role text not null check (role in ('owner', 'admin', 'staff')) default 'staff',
  pin_hash text not null,
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table pos_staff enable row level security;

drop policy if exists staff_read_pos_staff on pos_staff;
create policy staff_read_pos_staff on pos_staff
  for select using (is_staff());

drop policy if exists owner_manage_pos_staff on pos_staff;
create policy owner_manage_pos_staff on pos_staff
  for all using (is_owner()) with check (is_owner());

-- 4. Shift handover audit columns on shifts
alter table shifts add column if not exists cashier_name text;
alter table shifts add column if not exists cash_sales_total numeric(12,2) default 0;
alter table shifts add column if not exists cash_refunds_total numeric(12,2) default 0;
alter table shifts add column if not exists card_total numeric(12,2) default 0;
alter table shifts add column if not exists handover_to text;
alter table shifts add column if not exists handover_notes text;

-- 5. Update pos_catalog_snapshot to include active pos_staff & devices for offline POS auth
create or replace function pos_catalog_snapshot(p_since timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_schema_version text;
  v_products jsonb;
  v_variants jsonb;
  v_settings jsonb;
  v_staff jsonb;
  v_devices jsonb;
  v_server_time timestamptz := now();
begin
  if not is_staff() then
    raise exception 'forbidden';
  end if;

  select value #>> '{}' into v_schema_version from settings where key = 'pos_schema_version';

  select coalesce(jsonb_agg(p), '[]'::jsonb) into v_products
  from (
    select
      pr.id,
      pr.name_ar,
      pr.name_en,
      pr.price,
      pr.sale_price,
      (pr.status = 'active') as is_active,
      coalesce(c.name_ar, c.name_en, 'عام') as category_name,
      coalesce(pr.updated_at, pr.created_at, now()) as updated_at
    from products pr
    left join categories c on c.id = pr.category_id
    where p_since is null or coalesce(pr.updated_at, pr.created_at) >= p_since
  ) p;

  select coalesce(jsonb_agg(v), '[]'::jsonb) into v_variants
  from (
    select
      pv.id,
      pv.product_id,
      coalesce(pv.sku, '') as sku,
      pv.barcode,
      pv.size,
      pv.color,
      pv.stock,
      coalesce(pr.name_ar, pr.name_en) as name_snapshot,
      coalesce(pr.cost_price, 0) as unit_cost,
      coalesce(pv.updated_at, pr.updated_at, pr.created_at, now()) as updated_at
    from product_variants pv
    join products pr on pr.id = pv.product_id
    where p_since is null or coalesce(pv.updated_at, pr.updated_at, pr.created_at) >= p_since
  ) v;

  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_settings
  from settings
  where key in (
    'brand_name', 'currency', 'low_stock_threshold',
    'receipt_header', 'receipt_footer', 'return_policy',
    'paper_width', 'pos_schema_version'
  );

  select coalesce(jsonb_agg(s), '[]'::jsonb) into v_staff
  from (
    select id, auth_user_id, full_name, role, pin_hash, permissions, is_active
    from pos_staff
    where is_active = true
  ) s;

  select coalesce(jsonb_agg(d), '[]'::jsonb) into v_devices
  from (
    select id, name, prefix, device_pin_hash, is_active
    from devices
    where is_active = true
  ) d;

  return jsonb_build_object(
    'schema_version', coalesce(v_schema_version, '1.0.0'),
    'server_time', v_server_time,
    'products', v_products,
    'variants', v_variants,
    'settings', v_settings,
    'staff', v_staff,
    'devices', v_devices
  );
end;
$$;

-- 6. Update pos_sync to persist shift handover details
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
  v_device_id text;
  v_anomalies jsonb;
  v_sale_item jsonb;
  v_payment jsonb;
  v_ret_item jsonb;
  v_catalog_price numeric;
  v_exists boolean;
  v_actor uuid;
  v_raw_actor text;
  v_safe_shift_id uuid;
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
        if v_actor is null then
          v_actor := auth.uid();
        end if;
      exception when others then
        v_actor := auth.uid();
      end;
    end if;

    begin
      if v_device_id is not null then
        insert into devices (id, name, prefix)
        values (
          v_device_id,
          v_device_id,
          coalesce(nullif(left(regexp_replace(v_device_id, '[^A-Za-z0-9]', '', 'g'), 6), ''), 'POS1')
        )
        on conflict do nothing;
        update devices set last_seen = now() where id = v_device_id;
      end if;

      if v_op_type = 'shift_open' then
        v_shift_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from shifts where id = v_shift_id) into v_exists;
        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into shifts (id, device_id, opened_by, cashier_name, opening_cash, status, opened_at)
          values (
            v_shift_id,
            v_device_id,
            v_actor,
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
            v_actor,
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
          v_safe_shift_id := null;
          if nullif(v_payload ->> 'shift_id', '') is not null then
            select id into v_safe_shift_id from shifts where id = (v_payload ->> 'shift_id')::uuid;
          end if;

          insert into sales (
            id, receipt_no, device_id, shift_id, cashier_id, customer_id,
            subtotal, discount_total, total, status, notes, created_at_client, synced_at
          ) values (
            v_sale_id,
            v_payload ->> 'receipt_no',
            v_device_id,
            v_safe_shift_id,
            v_actor,
            nullif(v_payload ->> 'customer_id', '')::uuid,
            coalesce((v_payload ->> 'subtotal')::numeric, 0),
            coalesce((v_payload ->> 'discount_total')::numeric, 0),
            coalesce((v_payload ->> 'total')::numeric, 0),
            coalesce(v_payload ->> 'status', 'completed'),
            v_payload ->> 'notes',
            coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
            now()
          );

          for v_sale_item in select * from jsonb_array_elements(v_payload -> 'items') loop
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
              v_device_id,
              v_actor,
              coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
              now()
            )
            on conflict (id) do nothing;
          end loop;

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
            v_device_id,
            v_actor,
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
              v_device_id,
              v_actor,
              coalesce((v_payload ->> 'created_at_client')::timestamptz, now()),
              now()
            )
            on conflict (id) do nothing;
          end loop;

          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'inserted');
        end if;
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

revoke all on function pos_catalog_snapshot(timestamptz) from public, anon;
grant execute on function pos_catalog_snapshot(timestamptz) to authenticated, service_role;

revoke all on function pos_sync(jsonb) from public, anon;
grant execute on function pos_sync(jsonb) to authenticated, service_role;
