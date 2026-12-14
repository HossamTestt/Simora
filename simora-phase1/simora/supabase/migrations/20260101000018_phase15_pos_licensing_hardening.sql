-- ==============================================================================
-- 911 SYSTEMS | SIMORA POS — PHASE 15: SERVER-SIDE POS LICENSING & PIN PRIVACY (P0)
--
-- Fixes (audit 2026-12-14):
--   1. Licensing is enforced in the database, not the client:
--      - pos_sync no longer auto-creates devices. Every item must come from a device with an
--        ACTIVE license of the same tenant (and the same hardware fingerprint once bound).
--      - Expired / suspended / cancelled subscriptions (tenant_subscriptions.expires_at/status)
--        and suspended tenants are rejected at batch level. Nothing is accepted, nothing is lost:
--        the POS keeps the items in its outbox and retries after renewal.
--      - activate_pos_device enforces device_limit on ACTIVE LICENSES (row-locked), checks expiry.
--      - validate_pos_license now requires a license for the device (before: missing => valid).
--   2. Only Super Admin (platform admin) can write the licenses table directly. Tenant owners/admins
--      issue and revoke codes through create_pos_license / revoke_pos_license, which enforce the
--      device limit and subscription state set by Super Admin. Cashiers can no longer read codes.
--   3. pos_staff.pin_hash is no longer readable by anon/authenticated (column privileges).
--      pos_catalog_snapshot returns revoked_staff_ids so devices drop deactivated cashiers while
--      keeping their own local Quick PINs.
--   4. Fixes pos_catalog_snapshot / verify_pos_pin referencing pos_staff.display_name, a column
--      that does not exist when pos_staff was created by phase 8 (it has full_name). Both columns
--      are now ensured. verify_pos_pin also resolves pgcrypto in the Supabase "extensions" schema.
--
-- AFFECTS EXISTING RECORDS:
--   backfill_legacy_pos_licenses() creates one ACTIVE license (code LEGACY-xxxx, no hardware
--   binding) for every existing device row that has no license, so POS terminals already in use
--   keep syncing after this migration. Super Admin can revoke any of them from /platform.
--   Existing tenants may therefore temporarily hold more active licenses than device_limit; new
--   activations are refused until they are under the limit.
--
-- DEPLOY ORDER: apply after 20260101000017. Dashboard + POS builds from the same PR use the new RPCs;
--   older POS builds keep syncing for grandfathered devices (p_hardware_fingerprint defaults to null).
--
-- ROLLBACK / RECOVERY NOTE:
--   Re-apply 20260101000015 (pos_sync), 20260101000016 (snapshot, verify_pos_pin) and
--   20260101000012 (activate/validate). Restore licenses policies from 20260101000011 and
--   `grant select on pos_staff to authenticated`. Backfilled LEGACY licenses can be kept.
-- ==============================================================================

-- ─── 0. pos_staff name column compatibility ──────────────────────────────────
alter table pos_staff add column if not exists full_name text;
alter table pos_staff add column if not exists display_name text;

-- ─── 1. pin_hash is server-only ──────────────────────────────────────────────
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'pos_staff' and column_name <> 'pin_hash';

  execute 'revoke select on pos_staff from anon, authenticated';
  execute format('grant select (%s) on pos_staff to authenticated', v_cols);
end $$;

-- ─── 2. Commercial state helpers (internal; executed only inside SECURITY DEFINER RPCs) ──
create or replace function pos_subscription_block_reason(p_tenant_id uuid)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_tenant_status text;
  v_sub tenant_subscriptions%rowtype;
begin
  select status into v_tenant_status from tenants where id = p_tenant_id;
  if v_tenant_status is null or v_tenant_status not in ('active', 'trial') then
    return 'tenant_suspended';
  end if;

  select * into v_sub from tenant_subscriptions where tenant_id = p_tenant_id;
  if found then
    if v_sub.status in ('suspended', 'cancelled') then
      return 'subscription_suspended';
    end if;
    if v_sub.status = 'expired' or (v_sub.expires_at is not null and v_sub.expires_at <= now()) then
      return 'subscription_expired';
    end if;
  end if;
  return null;
end;
$$;

create or replace function pos_device_license_reason(
  p_tenant_id uuid,
  p_device_id text,
  p_hardware_fingerprint text
)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_lic licenses%rowtype;
begin
  if p_device_id is null or trim(p_device_id) = '' then
    return 'device_not_licensed';
  end if;

  select * into v_lic
  from licenses
  where tenant_id = p_tenant_id and device_id = p_device_id
  order by (status = 'active') desc, created_at desc
  limit 1;

  if not found or v_lic.status = 'unpaired' then
    return 'device_not_licensed';
  end if;
  if v_lic.status in ('revoked', 'expired') then
    return 'license_' || v_lic.status;
  end if;
  if v_lic.hardware_fingerprint is not null
     and v_lic.hardware_fingerprint is distinct from p_hardware_fingerprint then
    return 'hardware_mismatch';
  end if;
  return null;
end;
$$;

revoke all on function pos_subscription_block_reason(uuid) from public, anon, authenticated;
revoke all on function pos_device_license_reason(uuid, text, text) from public, anon, authenticated;

-- ─── 3. Grandfather devices that were in use before licensing was enforced ───
create or replace function backfill_legacy_pos_licenses()
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  insert into licenses (
    tenant_id, activation_code, device_id, device_name, device_prefix,
    status, activated_at, last_validated_at
  )
  select
    d.tenant_id,
    'LEGACY-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    d.id,
    coalesce(nullif(trim(d.name), ''), d.id),
    coalesce(nullif(trim(d.prefix), ''), 'P1'),
    'active',
    now(),
    now()
  from devices d
  where d.tenant_id is not null
    and coalesce(d.is_active, true)
    and not exists (
      select 1 from licenses l where l.tenant_id = d.tenant_id and l.device_id = d.id
    );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function backfill_legacy_pos_licenses() from public, anon, authenticated;
select backfill_legacy_pos_licenses();

-- ─── 4. licenses: Super Admin writes, tenant owner/admin reads ───────────────
drop policy if exists licenses_tenant_read on licenses;
drop policy if exists licenses_tenant_admin_manage on licenses;
drop policy if exists licenses_admin_read on licenses;
drop policy if exists licenses_platform_manage on licenses;

create policy licenses_admin_read on licenses
  for select using (is_tenant_admin(tenant_id));
create policy licenses_platform_manage on licenses
  for all using (is_platform_admin()) with check (is_platform_admin());

-- Tenant owner/admin: issue a code within the device limit Super Admin set.
create or replace function create_pos_license(
  p_tenant_id uuid,
  p_device_name text,
  p_device_prefix text default 'P1'
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_block text;
  v_limit int;
  v_used int;
  v_name text := left(coalesce(nullif(trim(p_device_name), ''), 'POS Terminal'), 60);
  v_prefix text := upper(coalesce(nullif(trim(p_device_prefix), ''), 'P1'));
  v_hex text;
  v_code text;
  v_id uuid;
begin
  if auth.uid() is null or not is_tenant_admin(p_tenant_id) then
    raise exception 'forbidden';
  end if;
  if v_prefix !~ '^[A-Z0-9]{1,6}$' then
    raise exception 'invalid_device_prefix';
  end if;

  v_block := pos_subscription_block_reason(p_tenant_id);
  if v_block is not null then
    raise exception '%', v_block;
  end if;

  -- Serialize concurrent issuers of the same tenant.
  perform 1 from tenants where id = p_tenant_id for update;
  select device_limit into v_limit from tenant_subscriptions where tenant_id = p_tenant_id;
  select count(*) into v_used
  from licenses
  where tenant_id = p_tenant_id and status in ('unpaired', 'active');
  if v_used >= coalesce(v_limit, 1) then
    raise exception 'device_limit_reached';
  end if;

  v_hex := upper(replace(gen_random_uuid()::text, '-', ''));
  v_code := 'SIMORA-' || substr(v_hex, 1, 4) || '-' || substr(v_hex, 13, 4) || '-' || substr(v_hex, 21, 4);

  insert into licenses (tenant_id, activation_code, device_name, device_prefix, status)
  values (p_tenant_id, v_code, v_name, v_prefix, 'unpaired')
  returning id into v_id;

  begin
    insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, new_values)
    values (p_tenant_id, auth.uid(), 'pos_license_created', 'license', v_id::text,
            jsonb_build_object('device_name', v_name, 'device_prefix', v_prefix));
  exception when others then null;
  end;

  return jsonb_build_object('license_id', v_id, 'activation_code', v_code);
end;
$$;

create or replace function revoke_pos_license(p_license_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_lic licenses%rowtype;
begin
  select * into v_lic from licenses where id = p_license_id for update;
  if not found or auth.uid() is null or not is_tenant_admin(v_lic.tenant_id) then
    raise exception 'forbidden';
  end if;

  update licenses set status = 'revoked' where id = v_lic.id;
  if v_lic.device_id is not null then
    update devices set is_active = false where tenant_id = v_lic.tenant_id and id = v_lic.device_id;
  end if;

  begin
    insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, old_values)
    values (v_lic.tenant_id, auth.uid(), 'pos_license_revoked', 'license', v_lic.id::text,
            jsonb_build_object('status', v_lic.status, 'device_id', v_lic.device_id));
  exception when others then null;
  end;

  return jsonb_build_object('license_id', v_lic.id, 'status', 'revoked');
end;
$$;

revoke all on function create_pos_license(uuid, text, text) from public, anon;
revoke all on function revoke_pos_license(uuid) from public, anon;
grant execute on function create_pos_license(uuid, text, text) to authenticated;
grant execute on function revoke_pos_license(uuid) to authenticated;

-- ─── 5. Device activation with expiry + device limit on ACTIVE licenses ──────
create or replace function activate_pos_device(
  p_activation_code text,
  p_hardware_fingerprint text,
  p_device_name text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_lic licenses%rowtype;
  v_tenant tenants%rowtype;
  v_block text;
  v_limit int;
  v_active_count int;
  v_device_id text;
  v_device_name text;
  v_prefix text;
  v_expires timestamptz;
begin
  if nullif(trim(p_hardware_fingerprint), '') is null then
    raise exception 'hardware_fingerprint_required';
  end if;

  select * into v_lic
  from licenses
  where activation_code = upper(trim(p_activation_code))
  for update;

  if not found then
    raise exception 'invalid_activation_code';
  end if;
  if v_lic.status in ('revoked', 'expired') then
    raise exception 'license_%', v_lic.status;
  end if;
  if v_lic.status = 'active'
     and v_lic.hardware_fingerprint is not null
     and v_lic.hardware_fingerprint <> p_hardware_fingerprint then
    raise exception 'license_bound_to_another_device';
  end if;

  v_block := pos_subscription_block_reason(v_lic.tenant_id);
  if v_block is not null then
    raise exception '%', v_block;
  end if;
  select * into v_tenant from tenants where id = v_lic.tenant_id for update;

  if v_lic.status <> 'active' then
    select device_limit into v_limit from tenant_subscriptions where tenant_id = v_lic.tenant_id;
    select count(*) into v_active_count
    from licenses
    where tenant_id = v_lic.tenant_id and status = 'active' and id <> v_lic.id;
    if v_active_count >= coalesce(v_limit, 1) then
      raise exception 'device_limit_reached';
    end if;
  end if;

  v_prefix := coalesce(nullif(v_lic.device_prefix, ''), 'P1');
  v_device_id := coalesce(
    nullif(v_lic.device_id, ''),
    'POS-' || v_prefix || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  );
  v_device_name := left(coalesce(nullif(trim(p_device_name), ''), v_lic.device_name, 'POS Station'), 60);

  insert into devices (tenant_id, id, name, prefix, is_active, last_seen)
  values (v_lic.tenant_id, v_device_id, v_device_name, v_prefix, true, now())
  on conflict (tenant_id, id) do update set
    name = excluded.name,
    is_active = true,
    last_seen = now();

  update licenses set
    status = 'active',
    hardware_fingerprint = p_hardware_fingerprint,
    device_id = v_device_id,
    device_name = v_device_name,
    activated_at = coalesce(activated_at, now()),
    last_validated_at = now()
  where id = v_lic.id;

  select expires_at into v_expires from tenant_subscriptions where tenant_id = v_lic.tenant_id;

  return jsonb_build_object(
    'success', true,
    'license_id', v_lic.id,
    'tenant_id', v_lic.tenant_id,
    'tenant_slug', v_tenant.slug,
    'tenant_name', v_tenant.name,
    'device_id', v_device_id,
    'device_name', v_device_name,
    'device_prefix', v_prefix,
    'expires_at', v_expires,
    'server_time', now()
  );
end;
$$;

revoke all on function activate_pos_device(text, text, text) from public;
grant execute on function activate_pos_device(text, text, text) to anon, authenticated;

-- ─── 6. License heartbeat: a license is REQUIRED; binds fingerprint on first use ─
create or replace function validate_pos_license(
  p_tenant_id uuid,
  p_device_id text,
  p_hardware_fingerprint text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_block text;
  v_reason text;
  v_sub tenant_subscriptions%rowtype;
  v_tenant_status text;
begin
  if auth.uid() is null or not is_tenant_member(p_tenant_id) then
    return jsonb_build_object('valid', false, 'reason', 'forbidden');
  end if;

  v_block := pos_subscription_block_reason(p_tenant_id);
  if v_block is not null then
    return jsonb_build_object('valid', false, 'reason', v_block, 'server_time', now());
  end if;

  -- Trust-on-first-use for grandfathered (LEGACY) licenses that were never hardware-bound.
  if nullif(trim(p_hardware_fingerprint), '') is not null then
    update licenses
    set hardware_fingerprint = p_hardware_fingerprint
    where tenant_id = p_tenant_id
      and device_id = p_device_id
      and status = 'active'
      and hardware_fingerprint is null;
  end if;

  v_reason := pos_device_license_reason(p_tenant_id, p_device_id, nullif(trim(p_hardware_fingerprint), ''));
  if v_reason is not null then
    return jsonb_build_object('valid', false, 'reason', v_reason, 'server_time', now());
  end if;

  update licenses set last_validated_at = now()
  where tenant_id = p_tenant_id and device_id = p_device_id and status = 'active';
  update devices set last_seen = now() where tenant_id = p_tenant_id and id = p_device_id;

  select status into v_tenant_status from tenants where id = p_tenant_id;
  select * into v_sub from tenant_subscriptions where tenant_id = p_tenant_id;

  return jsonb_build_object(
    'valid', true,
    'tenant_status', v_tenant_status,
    'subscription_status', coalesce(v_sub.status, 'active'),
    'expires_at', v_sub.expires_at,
    'server_time', now()
  );
end;
$$;

revoke all on function validate_pos_license(uuid, text, text) from public, anon;
grant execute on function validate_pos_license(uuid, text, text) to authenticated;

-- ─── 7. pos_sync: license-gated, no device auto-creation ─────────────────────
-- Signature gains p_hardware_fingerprint (default null) so older POS builds still resolve it.
drop function if exists pos_sync(jsonb, uuid);

create or replace function pos_sync(
  p_batch jsonb,
  p_tenant_id uuid default null,
  p_hardware_fingerprint text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tenant_id uuid;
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
  v_block text;
  v_license_cache jsonb := '{}'::jsonb;
  v_license_reason text;
  v_fp text := nullif(trim(p_hardware_fingerprint), '');
begin
  v_tenant_id := coalesce(p_tenant_id, current_user_tenant_id());
  if v_tenant_id is null or not is_tenant_member(v_tenant_id) then
    raise exception 'forbidden';
  end if;

  -- Expired / suspended subscription or tenant: refuse the WHOLE batch. Nothing is written, the
  -- POS keeps every item in its outbox and retries after renewal (no sale is lost).
  v_block := pos_subscription_block_reason(v_tenant_id);
  if v_block is not null then
    raise exception '%', v_block;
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
      -- shift_close payloads carry no device_id: use the device that opened the shift.
      if v_device_id is null and v_op_type = 'shift_close' then
        select device_id into v_device_id
        from shifts
        where id = nullif(v_payload ->> 'id', '')::uuid and tenant_id = v_tenant_id;
        if not found then
          raise exception 'shift_not_synced_yet';
        end if;
      end if;
      if v_device_id is null then
        raise exception 'device_id_required';
      end if;

      -- Server-side license gate (replaces the old device auto-creation).
      if v_license_cache ? v_device_id then
        v_license_reason := v_license_cache ->> v_device_id;
      else
        v_license_reason := pos_device_license_reason(v_tenant_id, v_device_id, v_fp);
        v_license_cache := v_license_cache || jsonb_build_object(v_device_id, v_license_reason);
        if v_license_reason is null then
          update devices set last_seen = now() where tenant_id = v_tenant_id and id = v_device_id;
        end if;
      end if;
      if v_license_reason is not null then
        raise exception 'license_blocked: %', v_license_reason;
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

revoke all on function pos_sync(jsonb, uuid, text) from public, anon;
grant execute on function pos_sync(jsonb, uuid, text) to authenticated;

-- ─── 8. PIN verification: existing column names + pgcrypto on Supabase ───────
create or replace function verify_pos_pin(
  p_tenant_id uuid,
  p_device_id text,
  p_pin text
)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_locked_until timestamptz;
  v_failed int;
  v_staff record;
begin
  if auth.uid() is null or not is_tenant_member(p_tenant_id) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  select failed_count, locked_until into v_failed, v_locked_until
  from pos_pin_attempts
  where tenant_id = p_tenant_id and device_id = p_device_id;

  if v_locked_until is not null and v_locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_until', v_locked_until);
  end if;

  -- Check bcrypt/pgcrypto hash if stored, or fallback match
  select id, auth_user_id, coalesce(nullif(full_name, ''), display_name) as staff_name, role, permissions into v_staff
  from pos_staff
  where tenant_id = p_tenant_id
    and is_active = true
    and (
      -- crypt() raises "invalid salt" on non-bcrypt values, so only call it for bcrypt hashes.
      case
        when pin_hash like '$2%' then pin_hash = crypt(p_pin, pin_hash)
        else pin_hash = encode(digest('simora-pos-v1' || p_pin, 'sha256'), 'hex')
      end
    )
  limit 1;

  if v_staff.id is not null then
    insert into pos_pin_attempts (tenant_id, device_id, failed_count, locked_until, updated_at)
    values (p_tenant_id, p_device_id, 0, null, now())
    on conflict (tenant_id, device_id) do update
      set failed_count = 0, locked_until = null, updated_at = now();
    return jsonb_build_object(
      'ok', true,
      'staff', jsonb_build_object(
        'id', v_staff.id,
        'auth_user_id', v_staff.auth_user_id,
        'full_name', v_staff.staff_name,
        'role', v_staff.role,
        'permissions', v_staff.permissions
      )
    );
  end if;

  v_failed := coalesce(v_failed, 0) + 1;
  if v_failed >= 5 then
    v_locked_until := now() + interval '60 seconds';
    v_failed := 0;
  else
    v_locked_until := null;
  end if;

  insert into pos_pin_attempts (tenant_id, device_id, failed_count, locked_until, updated_at)
  values (p_tenant_id, p_device_id, v_failed, v_locked_until, now())
  on conflict (tenant_id, device_id) do update
    set failed_count = v_failed, locked_until = v_locked_until, updated_at = now();

  return jsonb_build_object('ok', false, 'error', 'invalid_pin', 'locked_until', v_locked_until);
end;
$$;

revoke all on function verify_pos_pin(uuid, text, text) from public, anon;
grant execute on function verify_pos_pin(uuid, text, text) to authenticated;

-- ─── 9. Catalog snapshot: no hashes, fixed staff name, revoked staff list ────
create or replace function pos_catalog_snapshot(
  p_since timestamptz default null,
  p_tenant_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tenant_id uuid;
  v_is_admin boolean;
begin
  v_tenant_id := coalesce(p_tenant_id, current_user_tenant_id());
  if v_tenant_id is null or not is_tenant_member(v_tenant_id) then
    raise exception 'forbidden';
  end if;

  v_is_admin := is_tenant_admin(v_tenant_id);

  return jsonb_build_object(
    'schema_version', '1.0.0',
    'server_time', now(),
    'tenant_id', v_tenant_id,
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name_ar', p.name_ar,
        'name_en', p.name_en,
        'price', p.price,
        'sale_price', p.sale_price,
        'category_name', coalesce(c.name_ar, c.name_en, 'عام'),
        'updated_at', p.updated_at
      ))
      from products p
      left join categories c on c.id = p.category_id
      where p.tenant_id = v_tenant_id
        and p.status = 'active'
        and (p_since is null or p.updated_at >= p_since)
    ), '[]'::jsonb),
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pv.id,
        'product_id', pv.product_id,
        'name_snapshot', coalesce(p.name_ar, p.name_en, 'Item'),
        'sku', pv.sku,
        'barcode', pv.barcode,
        'size', pv.size,
        'color', pv.color,
        'stock', pv.stock,
        'unit_cost', case when v_is_admin then coalesce(p.cost_price, 0) else 0 end
      ))
      from product_variants pv
      join products p on p.id = pv.product_id
      where pv.tenant_id = v_tenant_id
        and p.status = 'active'
    ), '[]'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ps.id,
        'auth_user_id', ps.auth_user_id,
        'full_name', coalesce(nullif(ps.full_name, ''), ps.display_name),
        'role', ps.role,
        'permissions', ps.permissions
      ))
      from pos_staff ps
      where ps.tenant_id = v_tenant_id and ps.is_active = true
    ), '[]'::jsonb),
    -- Deactivated cashiers / members: the POS removes them locally (their Quick PIN stops working).
    'revoked_staff_ids', coalesce((
      select jsonb_agg(distinct r.uid)
      from (
        select coalesce(ps.auth_user_id::text, ps.id::text) as uid
        from pos_staff ps
        where ps.tenant_id = v_tenant_id and ps.is_active = false
        union
        select ps.id::text
        from pos_staff ps
        where ps.tenant_id = v_tenant_id and ps.is_active = false
        union
        select tm.user_id::text
        from tenant_members tm
        where tm.tenant_id = v_tenant_id and tm.is_active = false
      ) r
    ), '[]'::jsonb),
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'prefix', d.prefix
      ))
      from devices d
      where d.tenant_id = v_tenant_id
    ), '[]'::jsonb),
    'settings', coalesce((
      select jsonb_object_agg(s.key, s.value)
      from settings s
      where s.tenant_id = v_tenant_id
    ), '{}'::jsonb)
  );
end;
$$;

revoke all on function pos_catalog_snapshot(timestamptz, uuid) from public, anon;
grant execute on function pos_catalog_snapshot(timestamptz, uuid) to authenticated;
