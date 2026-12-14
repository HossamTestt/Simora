-- ==============================================================================
-- 911 SYSTEMS | SIMORA — PHASE 14: BRANCH NETWORK, ROLE PERMISSIONS & TRANSFER REQUESTS
--
-- Model: every physical branch is its own isolated tenant (own owner email, own
-- staff, own catalog, own stock). Branches that belong to the same client business
-- are linked through `businesses` (tenants.business_id). Only sibling branches of
-- the same business can exchange stock, and only through the SECURITY DEFINER RPCs
-- below. Nothing here relaxes tenant isolation for anyone else.
--
-- A) P0 fix: cross-tenant stock edits
--    * BEFORE INSERT guard on stock_movements: tenant_id must match the variant's
--      tenant (fills it when NULL, so legacy apply_stock/adjust_variant_stock work).
--    * Tenant consistency guards on stocktake/transfer child tables.
--    * adjust_variant_stock now checks the caller's permission on the variant's tenant
--      (was: global is_staff(), i.e. any staff of any tenant).
--    * Write access on branches / stock transfers / stocktake tables restricted to
--      members holding `edit_inventory` (was: any member, incl. cashiers).
--    * New RPCs reconcile_stocktake / create_internal_stock_transfer replace the
--      service-role writes in the dashboard server actions.
-- B) has_tenant_permission(): server-side role + permission check (mirrors
--    lib/auth/permissions.ts defaults).
-- C) tenant_members.job_title (manager / cashier / sales_rep) — informational preset.
-- D) businesses + tenants.business_id + sibling helpers.
-- E) branch_transfer_requests (+ items) with request / approve / reject / cancel /
--    receive RPCs. Stock leaves the source branch on approval and enters the
--    requesting branch on receipt, both through the append-only stock ledger.
--
-- Backward compatible: only additive columns/tables, replaced functions keep their
-- signatures, no existing rows are modified.
--
-- ROLLBACK NOTE:
--   drop function if exists receive_branch_transfer_request(uuid), cancel_branch_transfer_request(uuid),
--     decide_branch_transfer_request(uuid, boolean, text), create_branch_transfer_request(uuid, uuid, jsonb, text),
--     search_sibling_variants(uuid, uuid, text, int), list_sibling_branches(uuid),
--     reconcile_stocktake(uuid, text, jsonb), create_internal_stock_transfer(uuid, uuid, uuid, uuid, int, text);
--   drop table if exists branch_transfer_request_items, branch_transfer_requests;
--   alter table tenants drop column if exists business_id; drop table if exists businesses;
--   drop trigger if exists trg_stock_movement_tenant_guard on stock_movements;
--   Re-apply 20260101000013 / 20260101000006 for the previous policies and adjust_variant_stock.
-- ==============================================================================

-- ─── B. Permission helpers ────────────────────────────────────────────────────

create or replace function is_service_role()
returns boolean
language sql stable set search_path = public as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  ) = 'service_role';
$$;

-- Default permission per role when a member row has no explicit value for the key.
-- Must stay in sync with defaultPermissionsForRole() in lib/auth/permissions.ts.
create or replace function role_default_permission(p_role text, p_permission text)
returns boolean
language sql immutable set search_path = public as $$
  select case
    when p_role = 'owner' then true
    when p_role = 'admin' then p_permission not in ('manage_devices', 'manage_staff')
    else p_permission in ('pos_sell', 'pos_shift_handover')
  end;
$$;

create or replace function has_tenant_permission(p_tenant_id uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() or exists (
    select 1
    from tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.is_active = true
      and (
        tm.role = 'owner'
        or case
             when p_permission = 'manage_staff' then false
             when tm.permissions ? p_permission then (tm.permissions ->> p_permission) = 'true'
             else role_default_permission(tm.role, p_permission)
           end
      )
  );
$$;

revoke all on function has_tenant_permission(uuid, text) from public, anon;
grant execute on function has_tenant_permission(uuid, text) to authenticated, service_role;

-- ─── C. Staff job titles ──────────────────────────────────────────────────────

alter table tenant_members add column if not exists job_title text;
do $$ begin
  if not exists (select 1 from information_schema.table_constraints where constraint_name = 'tenant_members_job_title_check') then
    alter table tenant_members add constraint tenant_members_job_title_check
      check (job_title is null or job_title in ('manager', 'cashier', 'sales_rep'));
  end if;
end $$;

-- ─── A. Cross-tenant stock guards ─────────────────────────────────────────────

create or replace function trg_guard_stock_movement_tenant()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_variant_tenant uuid;
begin
  select tenant_id into v_variant_tenant from product_variants where id = new.variant_id;
  if v_variant_tenant is null then
    raise exception 'variant_not_found' using errcode = '23503';
  end if;
  if new.tenant_id is null then
    new.tenant_id := v_variant_tenant;
  elsif new.tenant_id <> v_variant_tenant then
    raise exception 'cross_tenant_stock_movement' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_stock_movement_tenant_guard on stock_movements;
create trigger trg_stock_movement_tenant_guard
  before insert on stock_movements
  for each row execute function trg_guard_stock_movement_tenant();

-- inventory_logs.tenant_id is NOT NULL since phase 9; fill it from the variant.
create or replace function trg_fill_inventory_log_tenant()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_variant_tenant uuid;
begin
  select tenant_id into v_variant_tenant from product_variants where id = new.variant_id;
  if new.tenant_id is null then
    new.tenant_id := v_variant_tenant;
  elsif v_variant_tenant is not null and new.tenant_id <> v_variant_tenant then
    raise exception 'cross_tenant_inventory_log' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_inventory_log_tenant_guard on inventory_logs;
create trigger trg_inventory_log_tenant_guard
  before insert on inventory_logs
  for each row execute function trg_fill_inventory_log_tenant();

-- Child-table consistency: variant / branch must belong to the parent's tenant.
create or replace function trg_guard_inventory_child_tenant()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_parent_tenant uuid;
  v_variant_tenant uuid;
begin
  if tg_table_name = 'stocktake_items' then
    select tenant_id into v_parent_tenant from stocktake_sessions where id = new.session_id;
  elsif tg_table_name = 'stock_transfer_items' then
    select tenant_id into v_parent_tenant from stock_transfers where id = new.transfer_id;
  elsif tg_table_name = 'branch_inventory' then
    v_parent_tenant := new.tenant_id;
    if not exists (select 1 from branches b where b.id = new.branch_id and b.tenant_id = new.tenant_id) then
      raise exception 'cross_tenant_branch' using errcode = '42501';
    end if;
  end if;

  select tenant_id into v_variant_tenant from product_variants where id = new.variant_id;
  if v_parent_tenant is null or v_variant_tenant is null or v_parent_tenant <> v_variant_tenant then
    raise exception 'cross_tenant_variant' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_stocktake_items_tenant_guard on stocktake_items;
create trigger trg_stocktake_items_tenant_guard
  before insert or update on stocktake_items
  for each row execute function trg_guard_inventory_child_tenant();

drop trigger if exists trg_stock_transfer_items_tenant_guard on stock_transfer_items;
create trigger trg_stock_transfer_items_tenant_guard
  before insert or update on stock_transfer_items
  for each row execute function trg_guard_inventory_child_tenant();

drop trigger if exists trg_branch_inventory_tenant_guard on branch_inventory;
create trigger trg_branch_inventory_tenant_guard
  before insert or update on branch_inventory
  for each row execute function trg_guard_inventory_child_tenant();

create or replace function trg_guard_branch_refs_tenant()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'stock_transfers' then
    if not exists (select 1 from branches where id = new.from_branch_id and tenant_id = new.tenant_id)
       or not exists (select 1 from branches where id = new.to_branch_id and tenant_id = new.tenant_id) then
      raise exception 'cross_tenant_branch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'stocktake_sessions' then
    if new.branch_id is not null
       and not exists (select 1 from branches where id = new.branch_id and tenant_id = new.tenant_id) then
      raise exception 'cross_tenant_branch' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_stock_transfers_tenant_guard on stock_transfers;
create trigger trg_stock_transfers_tenant_guard
  before insert or update on stock_transfers
  for each row execute function trg_guard_branch_refs_tenant();

drop trigger if exists trg_stocktake_sessions_tenant_guard on stocktake_sessions;
create trigger trg_stocktake_sessions_tenant_guard
  before insert or update on stocktake_sessions
  for each row execute function trg_guard_branch_refs_tenant();

-- Tighten RLS: members read, only `edit_inventory` holders write.
drop policy if exists branches_tenant_rw on branches;
drop policy if exists branches_member_select on branches;
drop policy if exists branches_inventory_write on branches;
create policy branches_member_select on branches
  for select using (is_tenant_member(tenant_id));
create policy branches_inventory_write on branches
  for all using (has_tenant_permission(tenant_id, 'edit_inventory'))
  with check (has_tenant_permission(tenant_id, 'edit_inventory'));

do $$
declare
  t text;
begin
  foreach t in array array['branch_inventory', 'stock_transfers', 'stocktake_sessions'] loop
    execute format('drop policy if exists %I_tenant_rw on %I', t, t);
    execute format('drop policy if exists %I_rw on %I', t, t);
    execute format('drop policy if exists %I_member_select on %I', t, t);
    execute format('drop policy if exists %I_inventory_write on %I', t, t);
    execute format('create policy %I_member_select on %I for select using (is_tenant_member(tenant_id))', t, t);
    execute format(
      'create policy %I_inventory_write on %I for all using (has_tenant_permission(tenant_id, ''edit_inventory'')) with check (has_tenant_permission(tenant_id, ''edit_inventory''))',
      t, t
    );
  end loop;
end $$;

drop policy if exists stock_transfer_items_rw on stock_transfer_items;
drop policy if exists stock_transfer_items_member_select on stock_transfer_items;
drop policy if exists stock_transfer_items_inventory_write on stock_transfer_items;
create policy stock_transfer_items_member_select on stock_transfer_items
  for select using (exists (select 1 from stock_transfers st where st.id = transfer_id and is_tenant_member(st.tenant_id)));
create policy stock_transfer_items_inventory_write on stock_transfer_items
  for all using (exists (select 1 from stock_transfers st where st.id = transfer_id and has_tenant_permission(st.tenant_id, 'edit_inventory')))
  with check (exists (select 1 from stock_transfers st where st.id = transfer_id and has_tenant_permission(st.tenant_id, 'edit_inventory')));

drop policy if exists stocktake_items_rw on stocktake_items;
drop policy if exists stocktake_items_member_select on stocktake_items;
drop policy if exists stocktake_items_inventory_write on stocktake_items;
create policy stocktake_items_member_select on stocktake_items
  for select using (exists (select 1 from stocktake_sessions ss where ss.id = session_id and is_tenant_member(ss.tenant_id)));
create policy stocktake_items_inventory_write on stocktake_items
  for all using (exists (select 1 from stocktake_sessions ss where ss.id = session_id and has_tenant_permission(ss.tenant_id, 'edit_inventory')))
  with check (exists (select 1 from stocktake_sessions ss where ss.id = session_id and has_tenant_permission(ss.tenant_id, 'edit_inventory')));

-- adjust_variant_stock: tenant-scoped permission check (signature unchanged).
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
  v_delta int;
  v_actor uuid := coalesce(auth.uid(), p_actor);
begin
  if p_new_stock < 0 then
    raise exception 'stock_cannot_be_negative';
  end if;

  select * into v_var from product_variants where id = p_variant_id for update;
  if not found then
    raise exception 'variant_not_found';
  end if;

  if not (is_service_role() or has_tenant_permission(v_var.tenant_id, 'edit_inventory')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_old_stock := v_var.stock;
  v_delta := p_new_stock - v_old_stock;

  if v_delta <> 0 then
    insert into stock_movements(tenant_id, variant_id, qty_delta, reason, ref_id, created_by)
    values (v_var.tenant_id, p_variant_id, v_delta, 'adjustment'::stock_movement_reason, p_reason, v_actor);

    insert into inventory_logs(tenant_id, variant_id, delta, reason, actor, previous_stock, new_stock)
    values (v_var.tenant_id, p_variant_id, v_delta, p_reason, v_actor, v_old_stock, p_new_stock);
  end if;

  select * into v_var from product_variants where id = p_variant_id;
  return v_var;
end;
$$;

revoke all on function adjust_variant_stock(uuid, int, text, uuid) from public, anon;
grant execute on function adjust_variant_stock(uuid, int, text, uuid) to authenticated, service_role;

-- Stocktake reconciliation (replaces service-role writes in the dashboard action).
-- Delta is computed against the live, locked stock, never a client-supplied value.
create or replace function reconcile_stocktake(p_tenant_id uuid, p_name text, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_session_id uuid;
  v_item jsonb;
  v_variant product_variants%rowtype;
  v_counted int;
  v_delta int;
  v_adjusted int := 0;
begin
  if not has_tenant_permission(p_tenant_id, 'edit_inventory') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'invalid_items';
  end if;
  if jsonb_array_length(p_items) > 5000 then
    raise exception 'too_many_items';
  end if;

  insert into stocktake_sessions (tenant_id, name, status, created_by, reconciled_at)
  values (
    p_tenant_id,
    coalesce(nullif(trim(p_name), ''), 'Stocktake ' || to_char(now(), 'YYYY-MM-DD')),
    'reconciled', auth.uid(), now()
  )
  returning id into v_session_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_counted := (v_item ->> 'counted_qty')::int;
    if v_counted is null or v_counted < 0 then
      raise exception 'invalid_counted_qty';
    end if;

    select * into v_variant from product_variants
    where id = (v_item ->> 'variant_id')::uuid and tenant_id = p_tenant_id
    for update;
    if not found then
      raise exception 'cross_tenant_variant' using errcode = '42501';
    end if;

    insert into stocktake_items (session_id, variant_id, expected_qty, counted_qty)
    values (v_session_id, v_variant.id, v_variant.stock, v_counted)
    on conflict (session_id, variant_id) do update
      set expected_qty = excluded.expected_qty, counted_qty = excluded.counted_qty;

    v_delta := v_counted - v_variant.stock;
    if v_delta <> 0 then
      insert into stock_movements (tenant_id, variant_id, qty_delta, reason, ref_id, created_by)
      values (p_tenant_id, v_variant.id, v_delta, 'stocktake'::stock_movement_reason, 'stocktake:' || v_session_id, auth.uid());
      v_adjusted := v_adjusted + 1;
    end if;
  end loop;

  return jsonb_build_object('session_id', v_session_id, 'adjusted', v_adjusted);
end;
$$;

revoke all on function reconcile_stocktake(uuid, text, jsonb) from public, anon;
grant execute on function reconcile_stocktake(uuid, text, jsonb) to authenticated;

-- Internal (same-tenant) branch transfer record, tenant-validated.
create or replace function create_internal_stock_transfer(
  p_tenant_id uuid,
  p_from_branch_id uuid,
  p_to_branch_id uuid,
  p_variant_id uuid,
  p_qty int,
  p_notes text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_transfer_id uuid;
  v_transfer_no text;
begin
  if not has_tenant_permission(p_tenant_id, 'edit_inventory') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_qty is null or p_qty < 1 or p_qty > 100000 then
    raise exception 'invalid_qty';
  end if;
  if p_from_branch_id = p_to_branch_id then
    raise exception 'same_branch';
  end if;
  if not exists (select 1 from product_variants where id = p_variant_id and tenant_id = p_tenant_id) then
    raise exception 'cross_tenant_variant' using errcode = '42501';
  end if;

  v_transfer_no := 'TR-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));

  insert into stock_transfers (tenant_id, transfer_no, from_branch_id, to_branch_id, status, notes, created_by, completed_at)
  values (p_tenant_id, v_transfer_no, p_from_branch_id, p_to_branch_id, 'completed', nullif(trim(p_notes), ''), auth.uid(), now())
  returning id into v_transfer_id;

  insert into stock_transfer_items (transfer_id, variant_id, qty)
  values (v_transfer_id, p_variant_id, p_qty);

  return jsonb_build_object('id', v_transfer_id, 'transfer_no', v_transfer_no);
end;
$$;

revoke all on function create_internal_stock_transfer(uuid, uuid, uuid, uuid, int, text) from public, anon;
grant execute on function create_internal_stock_transfer(uuid, uuid, uuid, uuid, int, text) to authenticated;

-- ─── D. Businesses (groups of sibling branch tenants) ─────────────────────────

create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table businesses enable row level security;

alter table tenants add column if not exists business_id uuid references businesses(id) on delete set null;
create index if not exists idx_tenants_business on tenants(business_id);

drop policy if exists businesses_platform_manage on businesses;
create policy businesses_platform_manage on businesses
  for all using (is_platform_admin()) with check (is_platform_admin());

drop policy if exists businesses_member_read on businesses;
create policy businesses_member_read on businesses
  for select using (
    exists (select 1 from tenants t where t.business_id = businesses.id and is_tenant_member(t.id))
  );

create or replace function are_sibling_tenants(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select p_a is not null and p_b is not null and p_a <> p_b and exists (
    select 1
    from tenants a
    join tenants b on b.business_id = a.business_id
    where a.id = p_a and b.id = p_b
      and a.business_id is not null
      and a.status in ('active', 'trial')
      and b.status in ('active', 'trial')
  );
$$;

revoke all on function are_sibling_tenants(uuid, uuid) from public, anon;
grant execute on function are_sibling_tenants(uuid, uuid) to authenticated;

create or replace function list_sibling_branches(p_tenant_id uuid)
returns table (id uuid, name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_tenant_member(p_tenant_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select t.id, t.name
    from tenants me
    join tenants t on t.business_id = me.business_id and t.id <> me.id
    where me.id = p_tenant_id
      and me.business_id is not null
      and t.status in ('active', 'trial')
    order by t.name;
end;
$$;

revoke all on function list_sibling_branches(uuid) from public, anon;
grant execute on function list_sibling_branches(uuid) to authenticated;

-- ─── E. Inter-branch transfer requests ────────────────────────────────────────

create table if not exists branch_transfer_requests (
  id uuid primary key default gen_random_uuid(),
  request_no text not null unique,
  business_id uuid not null references businesses(id),
  requesting_tenant_id uuid not null references tenants(id) on delete cascade,
  source_tenant_id uuid not null references tenants(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled', 'received')),
  note text check (note is null or length(note) <= 500),
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  requested_by uuid references auth.users(id),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  received_by uuid references auth.users(id),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requesting_tenant_id <> source_tenant_id)
);

create index if not exists idx_btr_requesting on branch_transfer_requests(requesting_tenant_id, created_at desc);
create index if not exists idx_btr_source on branch_transfer_requests(source_tenant_id, created_at desc);
alter table branch_transfer_requests enable row level security;

create table if not exists branch_transfer_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references branch_transfer_requests(id) on delete cascade,
  source_variant_id uuid references product_variants(id) on delete set null,
  dest_variant_id uuid references product_variants(id) on delete set null,
  qty int not null check (qty > 0 and qty <= 100000),
  product_name_ar text,
  product_name_en text,
  size text,
  color text,
  sku text,
  barcode text,
  unique (request_id, source_variant_id)
);

create index if not exists idx_btr_items_request on branch_transfer_request_items(request_id);
alter table branch_transfer_request_items enable row level security;

-- Read-only via REST for members of either side; every write goes through RPCs.
drop policy if exists btr_parties_select on branch_transfer_requests;
create policy btr_parties_select on branch_transfer_requests
  for select using (is_tenant_member(requesting_tenant_id) or is_tenant_member(source_tenant_id));

drop policy if exists btr_items_parties_select on branch_transfer_request_items;
create policy btr_items_parties_select on branch_transfer_request_items
  for select using (
    exists (
      select 1 from branch_transfer_requests r
      where r.id = request_id
        and (is_tenant_member(r.requesting_tenant_id) or is_tenant_member(r.source_tenant_id))
    )
  );

revoke insert, update, delete on branch_transfer_requests, branch_transfer_request_items from anon, authenticated;

create or replace function search_sibling_variants(
  p_tenant_id uuid,
  p_source_tenant_id uuid,
  p_query text default null,
  p_limit int default 30
) returns table (
  variant_id uuid,
  product_name_ar text,
  product_name_en text,
  size text,
  color text,
  sku text,
  barcode text,
  stock int
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not has_tenant_permission(p_tenant_id, 'request_transfers') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not are_sibling_tenants(p_tenant_id, p_source_tenant_id) then
    raise exception 'not_sibling_branch' using errcode = '42501';
  end if;
  if v_q is not null then
    v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
    select pv.id, p.name_ar, p.name_en, pv.size, pv.color, pv.sku, pv.barcode, pv.stock
    from product_variants pv
    join products p on p.id = pv.product_id
    where pv.tenant_id = p_source_tenant_id
      and p.tenant_id = p_source_tenant_id
      and p.status <> 'archived'
      and pv.archived_at is null
      and (
        v_q is null
        or p.name_ar ilike v_q or p.name_en ilike v_q
        or pv.sku ilike v_q or pv.barcode ilike v_q
      )
    order by pv.stock desc, p.name_ar
    limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

revoke all on function search_sibling_variants(uuid, uuid, text, int) from public, anon;
grant execute on function search_sibling_variants(uuid, uuid, text, int) to authenticated;

create or replace function create_branch_transfer_request(
  p_tenant_id uuid,
  p_source_tenant_id uuid,
  p_items jsonb,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_business uuid;
  v_request_id uuid := gen_random_uuid();
  v_request_no text;
  v_item jsonb;
  v_qty int;
  v_src record;
  v_dest uuid;
begin
  if not has_tenant_permission(p_tenant_id, 'request_transfers') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not are_sibling_tenants(p_tenant_id, p_source_tenant_id) then
    raise exception 'not_sibling_branch' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'invalid_items';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'too_many_items';
  end if;

  select business_id into v_business from tenants where id = p_tenant_id;
  v_request_no := 'BTR-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(v_request_id::text, '-', ''), 1, 6));

  insert into branch_transfer_requests (id, request_no, business_id, requesting_tenant_id, source_tenant_id, status, note, requested_by)
  values (v_request_id, v_request_no, v_business, p_tenant_id, p_source_tenant_id, 'pending', nullif(trim(p_note), ''), auth.uid());

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 100000 then
      raise exception 'invalid_qty';
    end if;

    select pv.id, pv.size, pv.color, pv.sku, pv.barcode, p.name_ar, p.name_en
      into v_src
    from product_variants pv
    join products p on p.id = pv.product_id
    where pv.id = (v_item ->> 'source_variant_id')::uuid
      and pv.tenant_id = p_source_tenant_id;
    if not found then
      raise exception 'cross_tenant_variant' using errcode = '42501';
    end if;

    v_dest := nullif(v_item ->> 'dest_variant_id', '')::uuid;
    if v_dest is not null and not exists (
      select 1 from product_variants where id = v_dest and tenant_id = p_tenant_id
    ) then
      raise exception 'cross_tenant_variant' using errcode = '42501';
    end if;

    insert into branch_transfer_request_items
      (request_id, source_variant_id, dest_variant_id, qty, product_name_ar, product_name_en, size, color, sku, barcode)
    values
      (v_request_id, v_src.id, v_dest, v_qty, v_src.name_ar, v_src.name_en, v_src.size, v_src.color, v_src.sku, v_src.barcode);
  end loop;

  insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, new_values)
  values
    (p_tenant_id, auth.uid(), 'branch_transfer_requested', 'branch_transfer_request', v_request_id::text,
      jsonb_build_object('request_no', v_request_no, 'source_tenant_id', p_source_tenant_id)),
    (p_source_tenant_id, auth.uid(), 'branch_transfer_request_received', 'branch_transfer_request', v_request_id::text,
      jsonb_build_object('request_no', v_request_no, 'requesting_tenant_id', p_tenant_id));

  return jsonb_build_object('id', v_request_id, 'request_no', v_request_no);
end;
$$;

revoke all on function create_branch_transfer_request(uuid, uuid, jsonb, text) from public, anon;
grant execute on function create_branch_transfer_request(uuid, uuid, jsonb, text) to authenticated;

-- Source branch approves (stock leaves the source immediately) or rejects.
create or replace function decide_branch_transfer_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_req branch_transfer_requests%rowtype;
  v_item branch_transfer_request_items%rowtype;
  v_stock int;
begin
  select * into v_req from branch_transfer_requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if not has_tenant_permission(v_req.source_tenant_id, 'approve_transfers') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'invalid_status';
  end if;

  if p_approve then
    if not are_sibling_tenants(v_req.requesting_tenant_id, v_req.source_tenant_id) then
      raise exception 'not_sibling_branch' using errcode = '42501';
    end if;

    for v_item in select * from branch_transfer_request_items where request_id = p_request_id order by source_variant_id loop
      if v_item.source_variant_id is null then
        raise exception 'source_variant_missing';
      end if;
      select stock into v_stock from product_variants
      where id = v_item.source_variant_id and tenant_id = v_req.source_tenant_id
      for update;
      if not found then
        raise exception 'cross_tenant_variant' using errcode = '42501';
      end if;
      if v_stock < v_item.qty then
        raise exception 'insufficient_stock';
      end if;

      insert into stock_movements (tenant_id, variant_id, qty_delta, reason, ref_id, created_by)
      values (v_req.source_tenant_id, v_item.source_variant_id, -v_item.qty, 'transfer_out'::stock_movement_reason, v_req.request_no, auth.uid());
    end loop;
  end if;

  update branch_transfer_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      decision_note = nullif(trim(p_note), ''),
      decided_by = auth.uid(),
      decided_at = now(),
      updated_at = now()
  where id = p_request_id;

  insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, new_values)
  values (
    v_req.source_tenant_id, auth.uid(),
    case when p_approve then 'branch_transfer_approved' else 'branch_transfer_rejected' end,
    'branch_transfer_request', p_request_id::text,
    jsonb_build_object('request_no', v_req.request_no, 'note', nullif(trim(p_note), ''))
  );

  return jsonb_build_object('id', p_request_id, 'status', case when p_approve then 'approved' else 'rejected' end);
end;
$$;

revoke all on function decide_branch_transfer_request(uuid, boolean, text) from public, anon;
grant execute on function decide_branch_transfer_request(uuid, boolean, text) to authenticated;

create or replace function cancel_branch_transfer_request(p_request_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_req branch_transfer_requests%rowtype;
begin
  select * into v_req from branch_transfer_requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if not has_tenant_permission(v_req.requesting_tenant_id, 'request_transfers') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'invalid_status';
  end if;

  update branch_transfer_requests
  set status = 'cancelled', updated_at = now()
  where id = p_request_id;

  insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, new_values)
  values (v_req.requesting_tenant_id, auth.uid(), 'branch_transfer_cancelled', 'branch_transfer_request', p_request_id::text,
          jsonb_build_object('request_no', v_req.request_no));

  return jsonb_build_object('id', p_request_id, 'status', 'cancelled');
end;
$$;

revoke all on function cancel_branch_transfer_request(uuid) from public, anon;
grant execute on function cancel_branch_transfer_request(uuid) to authenticated;

-- Requesting branch confirms receipt: stock enters its own catalog. Items with no
-- mapped local variant are matched by product name + size + color, otherwise the
-- product/variant is created in the requesting tenant (new internal barcode).
create or replace function receive_branch_transfer_request(p_request_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_req branch_transfer_requests%rowtype;
  v_item branch_transfer_request_items%rowtype;
  v_src_variant product_variants%rowtype;
  v_src_product products%rowtype;
  v_dest uuid;
  v_dest_product uuid;
  v_created int := 0;
begin
  select * into v_req from branch_transfer_requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if not has_tenant_permission(v_req.requesting_tenant_id, 'request_transfers') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_req.status <> 'approved' then
    raise exception 'invalid_status';
  end if;

  for v_item in select * from branch_transfer_request_items where request_id = p_request_id order by id loop
    v_dest := v_item.dest_variant_id;

    if v_dest is null then
      select * into v_src_variant from product_variants where id = v_item.source_variant_id;
      if not found then
        raise exception 'source_variant_missing';
      end if;
      select * into v_src_product from products where id = v_src_variant.product_id;

      select pv.id into v_dest
      from product_variants pv
      join products p on p.id = pv.product_id
      where pv.tenant_id = v_req.requesting_tenant_id
        and p.tenant_id = v_req.requesting_tenant_id
        and pv.archived_at is null
        and p.status <> 'archived'
        and lower(p.name_ar) = lower(v_src_product.name_ar)
        and pv.size is not distinct from v_src_variant.size
        and pv.color is not distinct from v_src_variant.color
      order by pv.id
      limit 1;

      if v_dest is null then
        select p.id into v_dest_product
        from products p
        where p.tenant_id = v_req.requesting_tenant_id
          and p.status <> 'archived'
          and lower(p.name_ar) = lower(v_src_product.name_ar)
        order by p.created_at
        limit 1;

        if v_dest_product is null then
          insert into products (tenant_id, slug, name_ar, name_en, description_ar, description_en, price, sale_price, cost_price, status)
          values (
            v_req.requesting_tenant_id,
            v_src_product.slug || '-' || lower(substr(md5(gen_random_uuid()::text), 1, 6)),
            v_src_product.name_ar, v_src_product.name_en,
            v_src_product.description_ar, v_src_product.description_en,
            v_src_product.price, v_src_product.sale_price, v_src_product.cost_price,
            'active'
          )
          returning id into v_dest_product;
        end if;

        insert into product_variants (tenant_id, product_id, size, color, color_hex, barcode, stock)
        values (
          v_req.requesting_tenant_id, v_dest_product,
          v_src_variant.size, v_src_variant.color, v_src_variant.color_hex,
          next_ean13_barcode(v_req.requesting_tenant_id), 0
        )
        returning id into v_dest;
        v_created := v_created + 1;
      end if;

      update branch_transfer_request_items set dest_variant_id = v_dest where id = v_item.id;
    end if;

    insert into stock_movements (tenant_id, variant_id, qty_delta, reason, ref_id, created_by)
    values (v_req.requesting_tenant_id, v_dest, v_item.qty, 'transfer_in'::stock_movement_reason, v_req.request_no, auth.uid());
  end loop;

  update branch_transfer_requests
  set status = 'received', received_by = auth.uid(), received_at = now(), updated_at = now()
  where id = p_request_id;

  insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, new_values)
  values (v_req.requesting_tenant_id, auth.uid(), 'branch_transfer_received', 'branch_transfer_request', p_request_id::text,
          jsonb_build_object('request_no', v_req.request_no, 'created_variants', v_created));

  return jsonb_build_object('id', p_request_id, 'status', 'received', 'created_variants', v_created);
end;
$$;

revoke all on function receive_branch_transfer_request(uuid) from public, anon;
grant execute on function receive_branch_transfer_request(uuid) to authenticated;
