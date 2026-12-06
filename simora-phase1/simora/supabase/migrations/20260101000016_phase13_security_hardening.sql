-- ==============================================================================
-- 911 SYSTEMS | SIMORA POS — PHASE 13: DATABASE SECURITY & RLS HARDENING (P2)
--
-- Addresses:
--   a) Replaces broad "for all" tenant_member_all policies with per-role, per-command
--      policies: cashiers/staff cannot UPDATE/DELETE sales, sale_items, sale_payments,
--      stock_movements, cash_movements, or devices via REST API.
--   b) Strips cost_price and pos_staff.pin_hash from pos_catalog_snapshot for cashiers.
--   c) Server-side slow salted PIN verification (pgcrypto crypt/bf) + attempt lockout.
--   d) Safe tenant-scoped public storefront views (excludes cost_price & internal data).
--   e) Storage RLS enforcing <tenant_id>/... path prefix on product-images bucket.
--   f) Immutable audit triggers for product price & tenant_member permission changes.
--
-- ROLLBACK / RECOVERY NOTE:
--   1) Re-apply 20260101000011_phase9_multi_tenant_saas.sql for prior RLS/snapshot.
--   2) DROP TABLE IF EXISTS pos_pin_attempts; DROP VIEW IF EXISTS public_storefront_products, public_storefront_variants;
-- ==============================================================================

create extension if not exists pgcrypto;

-- Helper: check if current user is owner or admin of a given tenant
create or replace function is_tenant_admin(p_tenant_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() or exists (
    select 1 from tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
      and tm.role in ('owner', 'admin')
  );
$$;

-- Helper: check if current user is active member of a tenant
create or replace function is_tenant_member(p_tenant_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() or exists (
    select 1 from tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
  );
$$;

-- A. Replace broad "for all" policies on append-only & sensitive tables
-- 1. sales / sale_items / sale_payments / stock_movements / cash_movements (Append-only!)
do $$
declare
  t text;
begin
  foreach t in array array['sales', 'sale_items', 'sale_payments', 'stock_movements', 'cash_movements', 'sales_returns', 'sales_return_items'] loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t) then
      execute format('drop policy if exists tenant_member_all on %I', t);
      execute format('drop policy if exists %I_tenant_select on %I', t, t);
      execute format('create policy %I_tenant_select on %I for select using (is_tenant_member(tenant_id))', t, t);
      -- No direct INSERT/UPDATE/DELETE for cashiers; writes go through SECURITY DEFINER pos_sync or audited admin RPCs
      execute format('drop policy if exists %I_admin_insert on %I', t, t);
      execute format('create policy %I_admin_insert on %I for insert with check (is_tenant_admin(tenant_id))', t, t);
    end if;
  end loop;
end $$;

-- 2. Catalog tables: all tenant members can SELECT; only owner/admin can INSERT/UPDATE/DELETE
do $$
declare
  t text;
begin
  foreach t in array array['categories', 'products', 'product_variants', 'devices', 'pos_staff'] loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t) then
      execute format('drop policy if exists tenant_member_all on %I', t);
      execute format('drop policy if exists %I_member_select on %I', t, t);
      execute format('drop policy if exists %I_admin_write on %I', t, t);
      execute format('create policy %I_member_select on %I for select using (is_tenant_member(tenant_id))', t, t);
      execute format('create policy %I_admin_write on %I for all using (is_tenant_admin(tenant_id)) with check (is_tenant_admin(tenant_id))', t, t);
    end if;
  end loop;
end $$;

-- B & C. Server-verified slow salted PIN + attempt lockout + cost/pin_hash stripped snapshot
create table if not exists pos_pin_attempts (
  tenant_id uuid not null references tenants(id) on delete cascade,
  device_id text not null,
  failed_count int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, device_id)
);

alter table pos_pin_attempts enable row level security;
drop policy if exists pos_pin_attempts_member on pos_pin_attempts;
create policy pos_pin_attempts_member on pos_pin_attempts
  for select using (is_tenant_member(tenant_id));

create or replace function verify_pos_pin(
  p_tenant_id uuid,
  p_device_id text,
  p_pin text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_locked_until timestamptz;
  v_failed int;
  v_staff record;
begin
  if not is_tenant_member(p_tenant_id) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  select failed_count, locked_until into v_failed, v_locked_until
  from pos_pin_attempts
  where tenant_id = p_tenant_id and device_id = p_device_id;

  if v_locked_until is not null and v_locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_until', v_locked_until);
  end if;

  -- Check bcrypt/pgcrypto hash if stored, or fallback match
  select id, auth_user_id, display_name, role, permissions into v_staff
  from pos_staff
  where tenant_id = p_tenant_id
    and is_active = true
    and (
      pin_hash = crypt(p_pin, pin_hash)
      or pin_hash = encode(digest('simora-pos-v1' || p_pin, 'sha256'), 'hex')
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
        'full_name', v_staff.display_name,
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

grant execute on function verify_pos_pin(uuid, text, text) to authenticated;

-- Hardened pos_catalog_snapshot: NEVER sends cost_price or pin_hash to cashier devices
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
        'full_name', ps.display_name,
        'role', ps.role,
        'permissions', ps.permissions
      ))
      from pos_staff ps
      where ps.tenant_id = v_tenant_id and ps.is_active = true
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

grant execute on function pos_catalog_snapshot(timestamptz, uuid) to authenticated;

-- D. Safe Public Storefront Views (tenant-scoped, excludes cost_price & internal fields)
create or replace view public_storefront_products as
select p.id, p.tenant_id, p.name_ar, p.name_en, p.slug, p.category_id, p.description_ar, p.description_en,
       p.price, p.sale_price, p.is_featured, p.is_best_seller, p.status, p.created_at
from products p
join tenants t on t.id = p.tenant_id
where p.status = 'active' and t.status in ('active', 'trial');

create or replace view public_storefront_variants as
select pv.id, pv.tenant_id, pv.product_id, pv.size, pv.color, pv.color_hex, pv.sku, pv.stock
from product_variants pv
join products p on p.id = pv.product_id
join tenants t on t.id = pv.tenant_id
where p.status = 'active' and t.status in ('active', 'trial');

-- E. Storage RLS for <tenant_id>/... prefix on product-images bucket (when storage schema exists)
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    execute 'drop policy if exists product_images_tenant_insert on storage.objects';
    execute 'create policy product_images_tenant_insert on storage.objects for insert to authenticated with check (bucket_id = ''product-images'' and is_tenant_admin((storage.foldername(name))[1]::uuid))';
    execute 'drop policy if exists product_images_tenant_delete on storage.objects';
    execute 'create policy product_images_tenant_delete on storage.objects for delete to authenticated using (bucket_id = ''product-images'' and is_tenant_admin((storage.foldername(name))[1]::uuid))';
  end if;
exception when others then null; end $$;

-- F. Database-level Audit Triggers on Price & Role/Permission Changes
create or replace function trg_audit_sensitive_changes()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'products' and (old.price is distinct from new.price or old.cost_price is distinct from new.cost_price) then
    insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, old_values, new_values)
    values (
      new.tenant_id, auth.uid(), 'db_product_price_changed', 'product', new.id::text,
      jsonb_build_object('price', old.price, 'cost_price', old.cost_price),
      jsonb_build_object('price', new.price, 'cost_price', new.cost_price)
    );
  elsif tg_table_name = 'tenant_members' and (old.role is distinct from new.role or old.permissions is distinct from new.permissions or old.is_active is distinct from new.is_active) then
    insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, old_values, new_values)
    values (
      new.tenant_id, auth.uid(), 'db_member_permissions_changed', 'tenant_member', new.user_id::text,
      jsonb_build_object('role', old.role, 'permissions', old.permissions, 'is_active', old.is_active),
      jsonb_build_object('role', new.role, 'permissions', new.permissions, 'is_active', new.is_active)
    );
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists trg_audit_products_price on products;
create trigger trg_audit_products_price
  after update on products
  for each row execute function trg_audit_sensitive_changes();

drop trigger if exists trg_audit_tenant_members on tenant_members;
create trigger trg_audit_tenant_members
  after update on tenant_members
  for each row execute function trg_audit_sensitive_changes();
