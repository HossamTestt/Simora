-- ==============================================================================
-- SIMORA — Phase 9 Migration: Multi-Tenant SaaS Foundation, Isolation & Licensing
-- 1. Platform tables: platform_admins, tenants, tenant_members, subscription_plans,
--    tenant_subscriptions, licenses
-- 2. Seed Tenant #1 (Simora Flagship) & backfill all existing records
-- 3. Composite keys & tenant-scoped unique constraints (devices, settings, sales)
-- 4. Tenant-scoped security helpers & strict RLS policies
-- 5. Hardened pos_catalog_snapshot, pos_sync, activate_pos_device, validate_pos_license
-- ==============================================================================

-- ─── 1. Platform-Level Tables ─────────────────────────────────────────────────

create table if not exists platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz default now()
);

alter table platform_admins enable row level security;

create table if not exists tenants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  status text not null default 'active' check (status in ('trial', 'active', 'suspended', 'cancelled')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table tenants enable row level security;

create table if not exists tenant_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'staff')) default 'staff',
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  unique (tenant_id, user_id)
);

create index if not exists idx_tenant_members_user on tenant_members(user_id);
create index if not exists idx_tenant_members_tenant on tenant_members(tenant_id);
alter table tenant_members enable row level security;

create table if not exists subscription_plans (
  id text primary key,
  name text not null,
  max_devices int not null default 1,
  max_branches int not null default 1,
  price_monthly numeric(12,2) not null default 0,
  features jsonb not null default '{}'::jsonb
);

alter table subscription_plans enable row level security;

insert into subscription_plans (id, name, max_devices, max_branches, price_monthly, features)
values
  ('starter', 'Starter', 1, 1, 1200, '{"offline_grace_days": 14, "analytics": "standard"}'::jsonb),
  ('growth', 'Growth', 3, 2, 2500, '{"offline_grace_days": 14, "analytics": "advanced"}'::jsonb),
  ('enterprise', 'Enterprise', 50, 20, 5000, '{"offline_grace_days": 30, "analytics": "full"}'::jsonb)
on conflict (id) do nothing;

create table if not exists tenant_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references tenants(id) on delete cascade,
  plan_id text not null references subscription_plans(id),
  status text not null default 'active' check (status in ('trialing', 'active', 'past_due', 'suspended', 'cancelled')),
  device_limit int not null default 2,
  current_period_start timestamptz default now(),
  current_period_end timestamptz default (now() + interval '365 days'),
  created_at timestamptz default now()
);

alter table tenant_subscriptions enable row level security;

create table if not exists licenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  activation_code text unique not null,
  device_id text,
  device_name text not null,
  device_prefix text not null default 'P1',
  hardware_fingerprint text,
  status text not null default 'unpaired' check (status in ('unpaired', 'active', 'revoked', 'expired')),
  activated_at timestamptz,
  last_validated_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists idx_licenses_tenant on licenses(tenant_id);
create index if not exists idx_licenses_code on licenses(activation_code);
alter table licenses enable row level security;

-- ─── 2. Seed Tenant #1 (Simora Flagship) & Migrate Existing Users ─────────────

insert into tenants (id, slug, name, status)
values ('e0000000-0000-4000-8000-000000000001'::uuid, 'simora', 'SIMORA', 'active')
on conflict (id) do nothing;

insert into tenant_subscriptions (tenant_id, plan_id, status, device_limit)
values ('e0000000-0000-4000-8000-000000000001'::uuid, 'enterprise', 'active', 50)
on conflict (tenant_id) do nothing;

-- Migrate existing staff_profiles into tenant_members for Tenant #1
insert into tenant_members (tenant_id, user_id, role, permissions, is_active)
select
  'e0000000-0000-4000-8000-000000000001'::uuid,
  sp.user_id,
  sp.role::text,
  coalesce(sp.permissions, '{}'::jsonb),
  true
from staff_profiles sp
on conflict (tenant_id, user_id) do nothing;

-- Promote existing owner(s) to platform_admins so Super Admin portal is immediately accessible
insert into platform_admins (user_id, email)
select sp.user_id, u.email
from staff_profiles sp
left join auth.users u on u.id = sp.user_id
where sp.role::text = 'owner'
on conflict (user_id) do nothing;

-- ─── 3. Add tenant_id & Backfill All Business Tables ──────────────────────────

do $$
declare
  v_default_tenant uuid := 'e0000000-0000-4000-8000-000000000001'::uuid;
  v_tbl text;
  v_tables text[] := array[
    'settings',
    'categories',
    'products',
    'product_variants',
    'product_images',
    'stock_movements',
    'devices',
    'shifts',
    'cash_movements',
    'sales',
    'sale_items',
    'sale_payments',
    'sales_returns',
    'sales_return_items',
    'inventory_logs',
    'pos_staff',
    'customers',
    'expenses',
    'orders',
    'order_items',
    'order_events',
    'shipping_zones',
    'promo_codes',
    'promo_redemptions',
    'campaigns',
    'abandoned_carts',
    'reviews',
    'wishlists',
    'newsletter_subscribers'
  ];
begin
  foreach v_tbl in array v_tables loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = v_tbl) then
      execute format('alter table %I add column if not exists tenant_id uuid references tenants(id) on delete cascade', v_tbl);
      execute format('update %I set tenant_id = %L where tenant_id is null', v_tbl, v_default_tenant);
      execute format('alter table %I alter column tenant_id set not null', v_tbl);
      execute format('create index if not exists idx_%I_tenant on %I(tenant_id)', v_tbl, v_tbl);
    end if;
  end loop;
end $$;

-- Scope settings primary key to (tenant_id, key)
do $$
begin
  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public' and table_name = 'settings' and constraint_name = 'settings_pkey'
  ) then
    -- Only rebuild PK if it doesn't already include tenant_id
    if not exists (
      select 1 from information_schema.key_column_usage
      where table_schema = 'public' and table_name = 'settings' and constraint_name = 'settings_pkey' and column_name = 'tenant_id'
    ) then
      alter table settings drop constraint settings_pkey;
      alter table settings add constraint settings_pkey primary key (tenant_id, key);
    end if;
  end if;
end $$;

-- Scope devices primary key & prefix uniqueness to (tenant_id, id) and (tenant_id, prefix)
do $$
begin
  if not exists (
    select 1 from information_schema.key_column_usage
    where table_schema = 'public' and table_name = 'devices' and constraint_name = 'devices_pkey' and column_name = 'tenant_id'
  ) then
    alter table devices drop constraint if exists devices_pkey cascade;
    alter table devices drop constraint if exists devices_prefix_key;
    alter table devices add constraint devices_pkey primary key (tenant_id, id);
    alter table devices add constraint devices_tenant_prefix_unique unique (tenant_id, prefix);

    -- Re-attach composite foreign keys on device-referencing tables
    if not exists (select 1 from information_schema.table_constraints where constraint_name = 'fk_shifts_tenant_device') then
      alter table shifts add constraint fk_shifts_tenant_device foreign key (tenant_id, device_id) references devices(tenant_id, id);
    end if;
    if not exists (select 1 from information_schema.table_constraints where constraint_name = 'fk_sales_tenant_device') then
      alter table sales add constraint fk_sales_tenant_device foreign key (tenant_id, device_id) references devices(tenant_id, id);
    end if;
    if not exists (select 1 from information_schema.table_constraints where constraint_name = 'fk_sales_returns_tenant_device') then
      alter table sales_returns add constraint fk_sales_returns_tenant_device foreign key (tenant_id, device_id) references devices(tenant_id, id);
    end if;
    if not exists (select 1 from information_schema.table_constraints where constraint_name = 'fk_stock_movements_tenant_device') then
      alter table stock_movements add constraint fk_stock_movements_tenant_device foreign key (tenant_id, device_id) references devices(tenant_id, id);
    end if;
  end if;
end $$;

-- Scope sales.receipt_no, sales_returns.return_no, categories.slug, products.slug, sku, barcode per tenant
alter table sales drop constraint if exists sales_receipt_no_key;
do $$ begin
  if not exists (select 1 from information_schema.table_constraints where constraint_name = 'sales_tenant_receipt_unique') then
    alter table sales add constraint sales_tenant_receipt_unique unique (tenant_id, receipt_no);
  end if;
end $$;

alter table sales_returns drop constraint if exists sales_returns_return_no_key;
do $$ begin
  if not exists (select 1 from information_schema.table_constraints where constraint_name = 'sales_returns_tenant_return_no_unique') then
    alter table sales_returns add constraint sales_returns_tenant_return_no_unique unique (tenant_id, return_no);
  end if;
end $$;

alter table categories drop constraint if exists categories_slug_key;
do $$ begin
  if not exists (select 1 from information_schema.table_constraints where constraint_name = 'categories_tenant_slug_unique') then
    alter table categories add constraint categories_tenant_slug_unique unique (tenant_id, slug);
  end if;
end $$;

alter table products drop constraint if exists products_slug_key;
do $$ begin
  if not exists (select 1 from information_schema.table_constraints where constraint_name = 'products_tenant_slug_unique') then
    alter table products add constraint products_tenant_slug_unique unique (tenant_id, slug);
  end if;
end $$;

-- ─── 4. Tenant-Scoped Security Helpers ────────────────────────────────────────

create or replace function is_platform_admin()
returns boolean
language sql security definer set search_path = public
stable
as $$
  select exists (
    select 1 from platform_admins where user_id = auth.uid()
  );
$$;

create or replace function current_user_tenant_id()
returns uuid
language sql security definer set search_path = public
stable
as $$
  select tm.tenant_id
  from tenant_members tm
  where tm.user_id = auth.uid()
    and tm.is_active = true
  order by tm.created_at asc
  limit 1;
$$;

create or replace function is_tenant_member(p_tenant_id uuid)
returns boolean
language sql security definer set search_path = public
stable
as $$
  select is_platform_admin() or exists (
    select 1 from tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
  );
$$;

create or replace function is_tenant_admin(p_tenant_id uuid)
returns boolean
language sql security definer set search_path = public
stable
as $$
  select is_platform_admin() or exists (
    select 1 from tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
      and tm.role in ('owner', 'admin')
  );
$$;

create or replace function is_tenant_owner(p_tenant_id uuid)
returns boolean
language sql security definer set search_path = public
stable
as $$
  select is_platform_admin() or exists (
    select 1 from tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
      and tm.role = 'owner'
  );
$$;

-- ─── 5. Tenant-Aware RLS Policies ─────────────────────────────────────────────

-- Platform tables
drop policy if exists platform_admins_self on platform_admins;
create policy platform_admins_self on platform_admins
  for select using (user_id = auth.uid() or is_platform_admin());

drop policy if exists tenants_member_read on tenants;
create policy tenants_member_read on tenants
  for select using (is_tenant_member(id));

drop policy if exists tenants_platform_manage on tenants;
create policy tenants_platform_manage on tenants
  for all using (is_platform_admin()) with check (is_platform_admin());

drop policy if exists tenant_members_read on tenant_members;
create policy tenant_members_read on tenant_members
  for select using (user_id = auth.uid() or is_tenant_member(tenant_id));

drop policy if exists tenant_members_owner_manage on tenant_members;
create policy tenant_members_owner_manage on tenant_members
  for all using (is_tenant_owner(tenant_id)) with check (is_tenant_owner(tenant_id));

drop policy if exists plans_read_all on subscription_plans;
create policy plans_read_all on subscription_plans
  for select using (true);

drop policy if exists plans_platform_manage on subscription_plans;
create policy plans_platform_manage on subscription_plans
  for all using (is_platform_admin()) with check (is_platform_admin());

drop policy if exists tenant_subs_read on tenant_subscriptions;
create policy tenant_subs_read on tenant_subscriptions
  for select using (is_tenant_member(tenant_id));

drop policy if exists tenant_subs_platform_manage on tenant_subscriptions;
create policy tenant_subs_platform_manage on tenant_subscriptions
  for all using (is_platform_admin()) with check (is_platform_admin());

drop policy if exists licenses_tenant_read on licenses;
create policy licenses_tenant_read on licenses
  for select using (is_tenant_member(tenant_id));

drop policy if exists licenses_tenant_admin_manage on licenses;
create policy licenses_tenant_admin_manage on licenses
  for all using (is_tenant_admin(tenant_id)) with check (is_tenant_admin(tenant_id));

-- Tenant-owned operational tables: replace global is_staff() / pub_* with tenant-isolated policies
do $$
declare
  v_tbl text;
  v_member_tables text[] := array[
    'categories', 'products', 'product_variants', 'product_images',
    'stock_movements', 'devices', 'shifts', 'cash_movements',
    'sales', 'sale_items', 'sale_payments', 'sales_returns', 'sales_return_items',
    'inventory_logs', 'customers', 'orders', 'order_items', 'order_events',
    'reviews', 'abandoned_carts'
  ];
  v_admin_tables text[] := array[
    'settings', 'expenses', 'shipping_zones', 'promo_codes', 'campaigns'
  ];
begin
  -- Drop legacy global policies on core tables
  drop policy if exists pub_cat on categories;
  drop policy if exists pub_prod on products;
  drop policy if exists pub_var on product_variants;
  drop policy if exists pub_img on product_images;
  drop policy if exists pub_ship on shipping_zones;
  drop policy if exists pub_rev on reviews;
  drop policy if exists staff_all_cat on categories;
  drop policy if exists staff_all_prod on products;
  drop policy if exists staff_all_var on product_variants;
  drop policy if exists staff_all_img on product_images;
  drop policy if exists staff_all_rev on reviews;
  drop policy if exists staff_all_ship on shipping_zones;
  drop policy if exists staff_all_orders on orders;
  drop policy if exists staff_all_items on order_items;
  drop policy if exists staff_all_cust on customers;
  drop policy if exists admin_promo on promo_codes;
  drop policy if exists admin_camp on campaigns;
  drop policy if exists admin_exp on expenses;
  drop policy if exists admin_set on settings;
  drop policy if exists staff_events on order_events;
  drop policy if exists staff_aband on abandoned_carts;
  drop policy if exists staff_inv_logs on inventory_logs;
  drop policy if exists staff_stock_movements on stock_movements;
  drop policy if exists staff_devices on devices;
  drop policy if exists staff_shifts on shifts;
  drop policy if exists staff_cash_movements on cash_movements;
  drop policy if exists staff_sales on sales;
  drop policy if exists staff_sale_items on sale_items;
  drop policy if exists staff_sale_payments on sale_payments;
  drop policy if exists staff_sales_returns on sales_returns;
  drop policy if exists staff_sales_return_items on sales_return_items;

  foreach v_tbl in array v_member_tables loop
    execute format('drop policy if exists tenant_member_all on %I', v_tbl);
    execute format(
      'create policy tenant_member_all on %I for all using (is_tenant_member(tenant_id)) with check (is_tenant_member(tenant_id))',
      v_tbl
    );
  end loop;

  foreach v_tbl in array v_admin_tables loop
    execute format('drop policy if exists tenant_admin_all on %I', v_tbl);
    execute format(
      'create policy tenant_admin_all on %I for all using (is_tenant_admin(tenant_id)) with check (is_tenant_admin(tenant_id))',
      v_tbl
    );
  end loop;
end $$;

-- pos_staff tenant isolation
drop policy if exists staff_read_pos_staff on pos_staff;
drop policy if exists owner_manage_pos_staff on pos_staff;
create policy tenant_read_pos_staff on pos_staff
  for select using (is_tenant_member(tenant_id));
create policy tenant_owner_manage_pos_staff on pos_staff
  for all using (is_tenant_owner(tenant_id)) with check (is_tenant_owner(tenant_id));

-- ─── 6. Hardened Tenant-Isolated RPCs & Device Activation ─────────────────────

-- 6A. Activate POS Device with Activation Code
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
  if auth.uid() is null then
    raise exception 'auth_required';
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

  select * into v_sub from tenant_subscriptions where tenant_id = v_lic.tenant_id;
  if found and v_sub.status in ('suspended', 'cancelled') then
    raise exception 'subscription_suspended';
  end if;

  -- Check device limit if unpaired
  if v_lic.status = 'unpaired' and found then
    select count(*) into v_active_count
    from licenses
    where tenant_id = v_lic.tenant_id and status = 'active';
    if v_active_count >= v_sub.device_limit then
      raise exception 'device_limit_reached';
    end if;
  end if;

  -- Ensure caller is a member of this tenant (or platform admin)
  if not is_tenant_member(v_lic.tenant_id) then
    raise exception 'forbidden_tenant_mismatch';
  end if;

  v_device_id := coalesce(nullif(v_lic.device_id, ''), 'POS-' || upper(substr(replace(v_lic.id::text, '-', ''), 1, 6)));
  v_device_name := coalesce(nullif(trim(p_device_name), ''), v_lic.device_name, v_device_id);

  insert into devices (tenant_id, id, name, prefix, is_active, last_seen)
  values (v_lic.tenant_id, v_device_id, v_device_name, v_lic.device_prefix, true, now())
  on conflict (tenant_id, id) do update
    set name = excluded.name,
        last_seen = now(),
        is_active = true;

  update licenses
  set
    status = 'active',
    device_id = v_device_id,
    device_name = v_device_name,
    hardware_fingerprint = p_hardware_fingerprint,
    activated_at = coalesce(activated_at, now()),
    last_validated_at = now()
  where id = v_lic.id;

  return jsonb_build_object(
    'tenant_id', v_tenant.id,
    'tenant_slug', v_tenant.slug,
    'tenant_name', v_tenant.name,
    'tenant_status', v_tenant.status,
    'device_id', v_device_id,
    'device_name', v_device_name,
    'device_prefix', v_lic.device_prefix,
    'license_id', v_lic.id,
    'server_time', now()
  );
end;
$$;

-- 6B. Validate POS License Heartbeat
create or replace function validate_pos_license(
  p_tenant_id uuid,
  p_device_id text,
  p_hardware_fingerprint text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tenant tenants%rowtype;
  v_sub tenant_subscriptions%rowtype;
  v_lic licenses%rowtype;
begin
  if not is_tenant_member(p_tenant_id) then
    return jsonb_build_object('valid', false, 'reason', 'forbidden');
  end if;

  select * into v_tenant from tenants where id = p_tenant_id;
  if not found or v_tenant.status not in ('active', 'trial') then
    return jsonb_build_object('valid', false, 'reason', 'tenant_suspended');
  end if;

  select * into v_sub from tenant_subscriptions where tenant_id = p_tenant_id;
  if found and v_sub.status in ('suspended', 'cancelled') then
    return jsonb_build_object('valid', false, 'reason', 'subscription_suspended');
  end if;

  select * into v_lic
  from licenses
  where tenant_id = p_tenant_id and device_id = p_device_id
  order by created_at desc
  limit 1;

  if found then
    if v_lic.status in ('revoked', 'expired') then
      return jsonb_build_object('valid', false, 'reason', 'license_' || v_lic.status);
    end if;
    if p_hardware_fingerprint is not null
       and v_lic.hardware_fingerprint is not null
       and v_lic.hardware_fingerprint <> p_hardware_fingerprint then
      return jsonb_build_object('valid', false, 'reason', 'hardware_mismatch');
    end if;
    update licenses set last_validated_at = now() where id = v_lic.id;
  end if;

  return jsonb_build_object(
    'valid', true,
    'tenant_status', v_tenant.status,
    'subscription_status', coalesce(v_sub.status, 'active'),
    'server_time', now()
  );
end;
$$;

-- 6C. Hardened Tenant-Isolated pos_catalog_snapshot
create or replace function pos_catalog_snapshot(
  p_since timestamptz default null,
  p_tenant_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tenant_id uuid;
  v_tenant_status text;
  v_schema_version text;
  v_products jsonb;
  v_variants jsonb;
  v_settings jsonb;
  v_staff jsonb;
  v_devices jsonb;
  v_server_time timestamptz := now();
begin
  v_tenant_id := coalesce(p_tenant_id, current_user_tenant_id());
  if v_tenant_id is null or not is_tenant_member(v_tenant_id) then
    raise exception 'forbidden';
  end if;

  select status into v_tenant_status from tenants where id = v_tenant_id;
  if v_tenant_status not in ('active', 'trial') then
    raise exception 'tenant_suspended';
  end if;

  select value #>> '{}' into v_schema_version
  from settings
  where tenant_id = v_tenant_id and key = 'pos_schema_version';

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
    left join categories c on c.id = pr.category_id and c.tenant_id = v_tenant_id
    where pr.tenant_id = v_tenant_id
      and (p_since is null or coalesce(pr.updated_at, pr.created_at) >= p_since)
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
    where pr.tenant_id = v_tenant_id
      and pv.tenant_id = v_tenant_id
      and (p_since is null or coalesce(pv.updated_at, pr.updated_at, pr.created_at) >= p_since)
  ) v;

  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_settings
  from settings
  where tenant_id = v_tenant_id
    and key in (
      'brand_name', 'currency', 'low_stock_threshold',
      'receipt_header', 'receipt_footer', 'return_policy',
      'paper_width', 'pos_schema_version'
    );

  select coalesce(jsonb_agg(s), '[]'::jsonb) into v_staff
  from (
    select id, auth_user_id, full_name, role, pin_hash, permissions, is_active
    from pos_staff
    where tenant_id = v_tenant_id and is_active = true
  ) s;

  select coalesce(jsonb_agg(d), '[]'::jsonb) into v_devices
  from (
    select id, name, prefix, device_pin_hash, is_active
    from devices
    where tenant_id = v_tenant_id and is_active = true
  ) d;

  return jsonb_build_object(
    'tenant_id', v_tenant_id,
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

-- 6D. Hardened Tenant-Isolated pos_sync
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
  v_variant_valid boolean;
  v_exists boolean;
  v_actor uuid;
  v_raw_actor text;
  v_safe_shift_id uuid;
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
        if v_actor is null then
          v_actor := auth.uid();
        end if;
      exception when others then
        v_actor := auth.uid();
      end;
    end if;

    begin
      if v_device_id is not null then
        insert into devices (tenant_id, id, name, prefix)
        values (
          v_tenant_id,
          v_device_id,
          v_device_id,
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
            v_shift_id,
            v_tenant_id,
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
            v_movement_id,
            v_tenant_id,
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
            v_sale_id,
            v_tenant_id,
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
            -- Security check: verify variant belongs to this tenant
            select exists(
              select 1 from product_variants pv
              where pv.id = (v_sale_item ->> 'variant_id')::uuid
                and pv.tenant_id = v_tenant_id
            ) into v_variant_valid;

            if not v_variant_valid then
              raise exception 'cross_tenant_variant_rejected: %', v_sale_item ->> 'variant_id';
            end if;

            select coalesce(p.sale_price, p.price) into v_catalog_price
            from product_variants pv
            join products p on p.id = pv.product_id
            where pv.id = (v_sale_item ->> 'variant_id')::uuid
              and pv.tenant_id = v_tenant_id;

            if v_catalog_price is not null and (v_sale_item ->> 'unit_price')::numeric <> v_catalog_price then
              v_anomalies := v_anomalies || jsonb_build_object(
                'type', 'price_mismatch',
                'variant_id', v_sale_item ->> 'variant_id',
                'expected', v_catalog_price,
                'actual', (v_sale_item ->> 'unit_price')::numeric
              );
            end if;

            insert into sale_items (
              id, tenant_id, sale_id, variant_id, name_snapshot, sku, barcode, qty, unit_price, unit_cost, discount
            ) values (
              coalesce(nullif(v_sale_item ->> 'id', '')::uuid, gen_random_uuid()),
              v_tenant_id,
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
              id, tenant_id, variant_id, qty_delta, reason, ref_id, device_id, created_by, created_at_client, synced_at
            ) values (
              v_movement_id,
              v_tenant_id,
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
            insert into sale_payments (id, tenant_id, sale_id, method, amount, reference)
            values (
              coalesce(nullif(v_payment ->> 'id', '')::uuid, gen_random_uuid()),
              v_tenant_id,
              v_sale_id,
              v_payment ->> 'method',
              (v_payment ->> 'amount')::numeric,
              v_payment ->> 'reference'
            )
            on conflict (id) do nothing;
          end loop;

          if jsonb_array_length(v_anomalies) > 0 then
            update sales set anomalies = v_anomalies where id = v_sale_id and tenant_id = v_tenant_id;
          end if;

          v_results := v_results || jsonb_build_object(
            'id', v_op_id,
            'status', 'inserted',
            'anomalies', v_anomalies
          );
        end if;

      elsif v_op_type = 'return' then
        v_return_id := (v_payload ->> 'id')::uuid;
        select exists(select 1 from sales_returns where id = v_return_id and tenant_id = v_tenant_id) into v_exists;

        if v_exists then
          v_results := v_results || jsonb_build_object('id', v_op_id, 'status', 'duplicate');
        else
          insert into sales_returns (
            id, tenant_id, return_no, sale_id, device_id, cashier_id, refund_total, refund_method, created_at_client, synced_at
          ) values (
            v_return_id,
            v_tenant_id,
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
            select exists(
              select 1 from product_variants pv
              where pv.id = (v_ret_item ->> 'variant_id')::uuid
                and pv.tenant_id = v_tenant_id
            ) into v_variant_valid;

            if not v_variant_valid then
              raise exception 'cross_tenant_variant_rejected: %', v_ret_item ->> 'variant_id';
            end if;

            insert into sales_return_items (id, tenant_id, return_id, variant_id, qty, refund_unit_price)
            values (
              coalesce(nullif(v_ret_item ->> 'id', '')::uuid, gen_random_uuid()),
              v_tenant_id,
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
              id, tenant_id, variant_id, qty_delta, reason, ref_id, device_id, created_by, created_at_client, synced_at
            ) values (
              v_movement_id,
              v_tenant_id,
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

revoke all on function activate_pos_device(text, text, text) from public, anon;
grant execute on function activate_pos_device(text, text, text) to authenticated, service_role;

revoke all on function validate_pos_license(uuid, text, text) from public, anon;
grant execute on function validate_pos_license(uuid, text, text) to authenticated, service_role;

revoke all on function pos_catalog_snapshot(timestamptz, uuid) from public, anon;
grant execute on function pos_catalog_snapshot(timestamptz, uuid) to authenticated, service_role;

revoke all on function pos_sync(jsonb, uuid) from public, anon;
grant execute on function pos_sync(jsonb, uuid) to authenticated, service_role;
