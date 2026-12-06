-- ==============================================================================
-- 911 SYSTEMS | SIMORA POS & DASHBOARD
-- Phase 10 Enterprise Hardening Migration (Idempotent & Additive)
--
-- Covers:
--   1. Atomic SKU & EAN-13 Barcode Counters + SKU Lock & Archive Guard
--   2. Import Batches History & Compensating Undo Support
--   3. Label Print History
--   4. Security Audit Logs (Price, Stock, Discount, Permissions, Devices)
--   5. Multi-Branch Core (branches, branch_inventory, stock_transfers)
--   6. Barcode Stocktaking Sessions
--
-- ROLLBACK / RECOVERY NOTE:
--   All tables and columns added here are strictly additive. To roll back:
--   1) Drop new tables in reverse dependency order:
--      stocktake_items, stocktake_sessions, stock_transfer_items,
--      stock_transfers, branch_inventory, branches, audit_logs,
--      label_print_history, import_batches, tenant_counters.
--   2) Drop helper functions: next_style_code, next_ean13_barcode, write_audit_log.
--   3) Optionally drop added columns sku_locked / last_printed_at on product_variants.
--   Existing sales, orders, products, and stock_movements remain untouched.
-- ==============================================================================

-- 0. Extend stock_movement_reason enum safely (must be outside transaction block if run standalone)
do $$ begin
  alter type stock_movement_reason add value if not exists 'import_undo';
exception when duplicate_object then null; end $$;

do $$ begin
  alter type stock_movement_reason add value if not exists 'transfer_in';
exception when duplicate_object then null; end $$;

do $$ begin
  alter type stock_movement_reason add value if not exists 'transfer_out';
exception when duplicate_object then null; end $$;

do $$ begin
  alter type stock_movement_reason add value if not exists 'stocktake';
exception when duplicate_object then null; end $$;

-- 1. SKU Locking & Archive Protection on product_variants
alter table product_variants add column if not exists sku_locked boolean not null default false;
alter table product_variants add column if not exists last_printed_at timestamptz;
alter table product_variants add column if not exists archived_at timestamptz;

-- 2. Atomic Tenant Counters (Style Numbers + Internal EAN-13 Barcodes)
create table if not exists tenant_counters (
  tenant_id uuid not null references tenants(id) on delete cascade,
  counter_key text not null,
  current_value bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, counter_key)
);

alter table tenant_counters enable row level security;

drop policy if exists tenant_counters_select on tenant_counters;
create policy tenant_counters_select on tenant_counters
  for select using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = tenant_counters.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

-- Atomic Style Counter RPC (returns 1, 2, 3...)
create or replace function next_style_code(p_tenant_id uuid)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_next bigint;
begin
  insert into tenant_counters (tenant_id, counter_key, current_value)
  values (p_tenant_id, 'style_seq', 1)
  on conflict (tenant_id, counter_key)
  do update set current_value = tenant_counters.current_value + 1,
                updated_at = now()
  returning current_value into v_next;
  return v_next;
end;
$$;

-- Atomic EAN-13 Internal Barcode Generator (200 + 9-digit seq + Luhn/GS1 check digit)
create or replace function next_ean13_barcode(p_tenant_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_seq bigint;
  v_base12 text;
  v_sum int := 0;
  v_digit int;
  v_check int;
  i int;
begin
  loop
    insert into tenant_counters (tenant_id, counter_key, current_value)
    values (p_tenant_id, 'ean13_seq', 100001)
    on conflict (tenant_id, counter_key)
    do update set current_value = tenant_counters.current_value + 1,
                  updated_at = now()
    returning current_value into v_seq;

    -- Prefix 200 (in-store / internal retail GS1 range) + 9 zero-padded digits
    v_base12 := '200' || lpad(v_seq::text, 9, '0');
    v_sum := 0;
    for i in 1..12 loop
      v_digit := substr(v_base12, i, 1)::int;
      if (i % 2) = 0 then
        v_sum := v_sum + (v_digit * 3);
      else
        v_sum := v_sum + v_digit;
      end if;
    end loop;
    v_check := (10 - (v_sum % 10)) % 10;

    -- Ensure never collides with existing or archived barcodes
    if not exists (
      select 1 from product_variants where barcode = v_base12 || v_check::text
    ) then
      return v_base12 || v_check::text;
    end if;
  end loop;
end;
$$;

grant execute on function next_style_code(uuid) to authenticated;
grant execute on function next_ean13_barcode(uuid) to authenticated;

-- 3. Import Batches History & Safe Undo
create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references auth.users(id),
  file_name text not null,
  total_rows int not null default 0,
  imported_count int not null default 0,
  auto_completed_count int not null default 0,
  rejected_count int not null default 0,
  status text not null default 'completed' check (status in ('completed', 'partial', 'undone', 'failed')),
  summary jsonb not null default '{}'::jsonb,
  undone_at timestamptz,
  undone_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_import_batches_tenant on import_batches(tenant_id, created_at desc);
alter table import_batches enable row level security;

drop policy if exists import_batches_tenant_read on import_batches;
create policy import_batches_tenant_read on import_batches
  for select using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = import_batches.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

-- 4. Label Print History
create table if not exists label_print_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references auth.users(id),
  template text not null default '50x30',
  total_labels int not null default 0,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_label_print_history_tenant on label_print_history(tenant_id, created_at desc);
alter table label_print_history enable row level security;

drop policy if exists label_print_history_tenant_rw on label_print_history;
create policy label_print_history_tenant_rw on label_print_history
  for all using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = label_print_history.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

-- 5. Security Audit Logs
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  actor_id uuid references auth.users(id),
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_tenant_time on audit_logs(tenant_id, created_at desc);
create index if not exists idx_audit_logs_entity on audit_logs(entity_type, entity_id);
alter table audit_logs enable row level security;

drop policy if exists audit_logs_tenant_read on audit_logs;
create policy audit_logs_tenant_read on audit_logs
  for select using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = audit_logs.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
        and tm.role in ('owner', 'admin')
    )
  );

-- 6. Multi-Branch Infrastructure
create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  code text not null,
  address text,
  phone text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create index if not exists idx_branches_tenant on branches(tenant_id);
alter table branches enable row level security;

drop policy if exists branches_tenant_rw on branches;
create policy branches_tenant_rw on branches
  for all using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = branches.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

create table if not exists branch_inventory (
  branch_id uuid not null references branches(id) on delete cascade,
  variant_id uuid not null references product_variants(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  stock int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (branch_id, variant_id)
);

alter table branch_inventory enable row level security;
drop policy if exists branch_inventory_tenant_rw on branch_inventory;
create policy branch_inventory_tenant_rw on branch_inventory
  for all using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = branch_inventory.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

create table if not exists stock_transfers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  transfer_no text not null,
  from_branch_id uuid not null references branches(id),
  to_branch_id uuid not null references branches(id),
  status text not null default 'completed' check (status in ('draft', 'in_transit', 'completed', 'cancelled')),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_stock_transfers_tenant on stock_transfers(tenant_id, created_at desc);
alter table stock_transfers enable row level security;

drop policy if exists stock_transfers_tenant_rw on stock_transfers;
create policy stock_transfers_tenant_rw on stock_transfers
  for all using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = stock_transfers.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

create table if not exists stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references stock_transfers(id) on delete cascade,
  variant_id uuid not null references product_variants(id),
  qty int not null check (qty > 0)
);

alter table stock_transfer_items enable row level security;
drop policy if exists stock_transfer_items_rw on stock_transfer_items;
create policy stock_transfer_items_rw on stock_transfer_items
  for all using (
    exists (
      select 1 from stock_transfers st
      join tenant_members tm on tm.tenant_id = st.tenant_id
      where st.id = stock_transfer_items.transfer_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

-- 7. Barcode Stocktaking Sessions
create table if not exists stocktake_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  name text not null,
  status text not null default 'open' check (status in ('open', 'reconciled', 'cancelled')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reconciled_at timestamptz
);

alter table stocktake_sessions enable row level security;
drop policy if exists stocktake_sessions_rw on stocktake_sessions;
create policy stocktake_sessions_rw on stocktake_sessions
  for all using (
    exists (
      select 1 from tenant_members tm
      where tm.tenant_id = stocktake_sessions.tenant_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );

create table if not exists stocktake_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references stocktake_sessions(id) on delete cascade,
  variant_id uuid not null references product_variants(id),
  expected_qty int not null default 0,
  counted_qty int not null default 0,
  unique (session_id, variant_id)
);

alter table stocktake_items enable row level security;
drop policy if exists stocktake_items_rw on stocktake_items;
create policy stocktake_items_rw on stocktake_items
  for all using (
    exists (
      select 1 from stocktake_sessions ss
      join tenant_members tm on tm.tenant_id = ss.tenant_id
      where ss.id = stocktake_items.session_id
        and tm.user_id = auth.uid()
        and tm.is_active = true
    )
  );
