-- SIMORA Phase 2: Admin, auth, products, orders, inventory additions.
-- Run AFTER schema.sql and phase1.sql.

-- ========== STEP 0 FIX: TRIGGER ORDER STATUS ==========
-- schema.sql had trg_order_status as BEFORE UPDATE, while apply_stock() updates the same orders row,
-- which can raise "tuple already modified" or lose the stock_deducted flag.
-- Fix: Move updated_at to a dedicated BEFORE UPDATE trigger, and make trg_order_status AFTER UPDATE.

drop trigger if exists trg_order_status on orders;

create or replace function set_orders_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_orders_updated_at on orders;
create trigger trg_orders_updated_at
  before update on orders
  for each row execute function set_orders_updated_at();

create or replace function on_order_status_change() returns trigger language plpgsql security definer set search_path = public as $$
declare pol text;
begin
  select value #>> '{}' into pol from settings where key = 'stock_policy';
  if new.status = 'confirmed' and pol = 'on_confirm' then
    perform apply_stock(new.id, -1);
  end if;
  if new.status in ('cancelled','returned') then
    perform apply_stock(new.id, 1);
  end if;
  return new;
end;
$$;

create trigger trg_order_status
  after update of status on orders
  for each row when (old.status is distinct from new.status)
  execute function on_order_status_change();

-- ========== STORAGE: PRODUCT IMAGES ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- Storage policies for product-images bucket
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public can view product images') then
    create policy "Public can view product images" on storage.objects
      for select using (bucket_id = 'product-images');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Staff can manage product images') then
    create policy "Staff can manage product images" on storage.objects
      for all using (bucket_id = 'product-images' and is_staff())
      with check (bucket_id = 'product-images' and is_staff());
  end if;
end $$;

-- ========== INVENTORY LOGS / AUDIT ==========
create table if not exists inventory_logs (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references product_variants(id) on delete cascade,
  delta int not null,
  reason text not null,
  actor uuid references auth.users(id),
  previous_stock int not null,
  new_stock int not null,
  created_at timestamptz default now()
);

alter table inventory_logs enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inventory_logs' and policyname = 'staff_inv_logs') then
    create policy staff_inv_logs on inventory_logs for all using (is_staff()) with check (is_staff());
  end if;
end $$;

-- Manual stock adjustment function with atomic auditing
create or replace function adjust_variant_stock(
  p_variant_id uuid,
  p_new_stock int,
  p_reason text,
  p_actor uuid default null
) returns product_variants
language plpgsql security definer set search_path = public as $$
declare
  v_var product_variants%rowtype;
  v_old_stock int;
begin
  if not is_staff() then
    raise exception 'forbidden';
  end if;
  if p_new_stock < 0 then
    raise exception 'stock_cannot_be_negative';
  end if;

  select * into v_var from product_variants where id = p_variant_id for update;
  if not found then
    raise exception 'variant_not_found';
  end if;

  v_old_stock := v_var.stock;

  update product_variants
  set stock = p_new_stock
  where id = p_variant_id
  returning * into v_var;

  insert into inventory_logs(variant_id, delta, reason, actor, previous_stock, new_stock)
  values (p_variant_id, p_new_stock - v_old_stock, p_reason, coalesce(p_actor, auth.uid()), v_old_stock, p_new_stock);

  return v_var;
end;
$$;

revoke all on function adjust_variant_stock(uuid, int, text, uuid) from public, anon;
grant execute on function adjust_variant_stock(uuid, int, text, uuid) to authenticated, service_role;

-- Helper to bootstrap the first owner account in SQL:
-- Call after signing up the user via Supabase Auth or supabase.auth.admin.createUser:
-- SELECT create_first_owner('user-uuid-from-auth.users', 'Owner Name');
create or replace function create_first_owner(p_user_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into staff_profiles(user_id, role, full_name)
  values (p_user_id, 'owner', p_name)
  on conflict (user_id) do update set role = 'owner', full_name = excluded.full_name;
end;
$$;

