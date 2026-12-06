-- ==============================================================================
-- FIX: Allow POS to call activate_pos_device before Cashier Sign-in
-- ==============================================================================

-- 1. Redefine activate_pos_device WITHOUT auth.uid() check
-- (Because a newly installed POS only has anon key + activation code)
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
  v_sub tenant_subscriptions%rowtype;
  v_active_count int;
  v_device_id text;
  v_device_name text;
begin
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

  -- If already active on a DIFFERENT hardware fingerprint, block hijacking
  if v_lic.status = 'active'
     and v_lic.hardware_fingerprint is not null
     and v_lic.hardware_fingerprint <> p_hardware_fingerprint then
    raise exception 'license_bound_to_another_device';
  end if;

  select * into v_tenant from tenants where id = v_lic.tenant_id;
  if not found or v_tenant.status not in ('active', 'trial') then
    raise exception 'tenant_suspended';
  end if;

  -- Check device limit on subscription
  select * into v_sub from tenant_subscriptions where tenant_id = v_lic.tenant_id;
  select count(*) into v_active_count
  from devices
  where tenant_id = v_lic.tenant_id and is_active = true;

  if v_lic.status = 'unpaired' and v_active_count >= coalesce(v_sub.device_limit, 1) then
    raise exception 'device_limit_reached';
  end if;

  -- Derive device ID: either existing or generated
  v_device_id := coalesce(
    v_lic.device_id,
    'POS-' || coalesce(nullif(v_lic.device_prefix, ''), 'P1') || '-' || substr(md5(random()::text), 1, 4)
  );
  v_device_name := coalesce(nullif(p_device_name, ''), v_lic.device_name, 'POS Station');

  -- Upsert device record in tenant
  insert into devices (tenant_id, id, name, prefix, is_active)
  values (v_lic.tenant_id, v_device_id, v_device_name, coalesce(v_lic.device_prefix, 'P1'), true)
  on conflict (tenant_id, id) do update set
    name = excluded.name,
    is_active = true;

  -- Update license binding
  update licenses set
    status = 'active',
    hardware_fingerprint = p_hardware_fingerprint,
    device_id = v_device_id,
    device_name = v_device_name,
    activated_at = coalesce(activated_at, now()),
    last_validated_at = now()
  where id = v_lic.id;

  return jsonb_build_object(
    'success', true,
    'tenant_id', v_lic.tenant_id,
    'tenant_slug', v_tenant.slug,
    'tenant_name', v_tenant.name,
    'device_id', v_device_id,
    'device_name', v_device_name,
    'device_prefix', coalesce(v_lic.device_prefix, 'P1')
  );
end;
$$;

-- 2. Grant execute to anon and authenticated
grant execute on function activate_pos_device(text, text, text) to anon, authenticated, service_role;
grant execute on function validate_pos_license(uuid, text, text) to anon, authenticated, service_role;
