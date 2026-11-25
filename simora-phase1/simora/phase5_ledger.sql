-- ==============================================================================
-- SIMORA — Phase 5 Migration: Append-Only Stock Ledger & POS Data Model
-- Fully additive, idempotent, and non-breaking for existing online storefront
-- ==============================================================================

-- 1. Barcode field on product_variants
alter table product_variants add column if not exists barcode text unique;
create index if not exists idx_product_variants_barcode on product_variants(barcode);

-- 2. Enum for Stock Movement Reasons
do $$ begin
  if not exists (select 1 from pg_type where typname = 'stock_movement_reason') then
    create type stock_movement_reason as enum (
      'opening_stock',
      'sale',
      'return',
      'adjustment',
      'receive',
      'online_order',
      'cancel_restore'
    );
  end if;
end $$;

-- 3. Append-Only Stock Movements Ledger Table
create table if not exists stock_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references product_variants(id) on delete cascade,
  qty_delta int not null,
  reason stock_movement_reason not null,
  ref_id text,
  device_id text,
  created_by uuid references auth.users(id),
  created_at_client timestamptz default now(),
  synced_at timestamptz default now()
);

create index if not exists idx_stock_movements_variant on stock_movements(variant_id, created_at_client desc);
create index if not exists idx_stock_movements_reason on stock_movements(reason);
create index if not exists idx_stock_movements_ref on stock_movements(ref_id);

-- 4. Backfill opening_stock for existing variants where stock != 0
insert into stock_movements (variant_id, qty_delta, reason, ref_id)
select pv.id, pv.stock, 'opening_stock'::stock_movement_reason, 'initial_backfill'
from product_variants pv
where not exists (
  select 1 from stock_movements sm
  where sm.variant_id = pv.id
);

-- 5. Trigger to maintain product_variants.stock automatically on new movements
create or replace function trg_update_stock_from_movement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update product_variants
  set stock = stock + new.qty_delta
  where id = new.variant_id;
  return new;
end;
$$;

drop trigger if exists trg_stock_movement_apply on stock_movements;
create trigger trg_stock_movement_apply
  after insert on stock_movements
  for each row execute function trg_update_stock_from_movement();

-- 6. Update apply_stock to route online store orders into the append-only ledger
create or replace function apply_stock(p_order uuid, p_direction int) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  o orders%rowtype;
  v_reason stock_movement_reason;
begin
  select * into o from orders where id = p_order for update;
  if p_direction = -1 and o.stock_deducted then return; end if;
  if p_direction = 1 and not o.stock_deducted then return; end if;

  if p_direction = -1 then
    v_reason := 'online_order'::stock_movement_reason;
  else
    v_reason := 'cancel_restore'::stock_movement_reason;
  end if;

  for r in select variant_id, quantity, product_id from order_items where order_id = p_order loop
    insert into stock_movements (variant_id, qty_delta, reason, ref_id)
    values (r.variant_id, p_direction * r.quantity, v_reason, p_order::text);

    if p_direction = -1 then
      update products set sales_count = sales_count + r.quantity where id = r.product_id;
    end if;
  end loop;

  update orders set stock_deducted = (p_direction = -1) where id = p_order;
end;
$$;

-- 7. Update manual stock adjustment RPC to write into stock_movements ledger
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
  v_delta := p_new_stock - v_old_stock;

  if v_delta <> 0 then
    insert into stock_movements(variant_id, qty_delta, reason, ref_id, created_by)
    values (p_variant_id, v_delta, 'adjustment'::stock_movement_reason, p_reason, coalesce(p_actor, auth.uid()));

    insert into inventory_logs(variant_id, delta, reason, actor, previous_stock, new_stock)
    values (p_variant_id, v_delta, p_reason, coalesce(p_actor, auth.uid()), v_old_stock, p_new_stock);
  end if;

  select * into v_var from product_variants where id = p_variant_id;
  return v_var;
end;
$$;

-- 8. Integrity verification helper (proves SUM(movements) = stock)
create or replace function verify_stock_ledger_integrity() returns table (
  variant_id uuid,
  cached_stock int,
  ledger_sum bigint,
  discrepancy bigint
) language sql security definer set search_path = public as $$
  select 
    pv.id as variant_id,
    pv.stock as cached_stock,
    coalesce(sum(sm.qty_delta), 0) as ledger_sum,
    (pv.stock - coalesce(sum(sm.qty_delta), 0)) as discrepancy
  from product_variants pv
  left join stock_movements sm on sm.variant_id = pv.id
  group by pv.id, pv.stock
  having pv.stock <> coalesce(sum(sm.qty_delta), 0);
$$;

-- 9. POS Physical Devices Table
create table if not exists devices (
  id text primary key,
  name text not null,
  prefix text not null unique,
  last_seen timestamptz default now(),
  is_active boolean default true,
  created_at timestamptz default now()
);

-- 10. Cashier Shifts Table
create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  device_id text references devices(id),
  opened_by uuid references auth.users(id),
  closed_by uuid references auth.users(id),
  opening_cash numeric(12,2) not null default 0,
  counted_cash numeric(12,2),
  expected_cash numeric(12,2),
  status text not null check (status in ('open', 'closed')) default 'open',
  notes text,
  opened_at timestamptz default now(),
  closed_at timestamptz
);

-- 11. Shift Cash In / Out Movements
create table if not exists cash_movements (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references shifts(id) on delete cascade,
  type text not null check (type in ('cash_in', 'cash_out')),
  amount numeric(12,2) not null,
  reason text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);

-- 12. POS Sales Table
create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  device_id text references devices(id),
  shift_id uuid references shifts(id),
  cashier_id uuid references auth.users(id),
  customer_id uuid references customers(id),
  subtotal numeric(12,2) not null default 0,
  discount_total numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  status text not null check (status in ('completed', 'voided', 'returned_partial', 'returned')) default 'completed',
  notes text,
  created_at_client timestamptz default now(),
  synced_at timestamptz default now()
);

create index if not exists idx_sales_receipt on sales(receipt_no);
create index if not exists idx_sales_device on sales(device_id);
create index if not exists idx_sales_shift on sales(shift_id);
create index if not exists idx_sales_created_at on sales(created_at_client desc);

-- 13. POS Sale Items Table
create table if not exists sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references sales(id) on delete cascade,
  variant_id uuid not null references product_variants(id),
  name_snapshot text not null,
  sku text,
  barcode text,
  qty int not null check (qty > 0),
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) default 0,
  discount numeric(12,2) default 0
);

create index if not exists idx_sale_items_sale on sale_items(sale_id);
create index if not exists idx_sale_items_variant on sale_items(variant_id);

-- 14. POS Sale Payments Table (Split Payments Supported)
create table if not exists sale_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references sales(id) on delete cascade,
  method text not null check (method in ('cash', 'card', 'instapay', 'vodafone_cash', 'store_credit')),
  amount numeric(12,2) not null check (amount > 0),
  reference text,
  created_at timestamptz default now()
);

create index if not exists idx_sale_payments_sale on sale_payments(sale_id);

-- 15. POS Returns and Exchanges Table
create table if not exists sales_returns (
  id uuid primary key default gen_random_uuid(),
  return_no text not null unique,
  sale_id uuid references sales(id),
  device_id text references devices(id),
  cashier_id uuid references auth.users(id),
  refund_total numeric(12,2) not null default 0,
  refund_method text not null check (refund_method in ('cash', 'store_credit')),
  created_at_client timestamptz default now(),
  synced_at timestamptz default now()
);

create table if not exists sales_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references sales_returns(id) on delete cascade,
  variant_id uuid not null references product_variants(id),
  qty int not null check (qty > 0),
  refund_unit_price numeric(12,2) not null
);

-- 16. Store Credit Balance on Customers Table
alter table customers add column if not exists store_credit numeric(12,2) default 0;

-- 17. Security / RLS policies for staff
alter table stock_movements enable row level security;
alter table devices enable row level security;
alter table shifts enable row level security;
alter table cash_movements enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table sale_payments enable row level security;
alter table sales_returns enable row level security;
alter table sales_return_items enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'stock_movements' and policyname = 'staff_stock_movements') then
    create policy staff_stock_movements on stock_movements for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'devices' and policyname = 'staff_devices') then
    create policy staff_devices on devices for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'shifts' and policyname = 'staff_shifts') then
    create policy staff_shifts on shifts for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cash_movements' and policyname = 'staff_cash_movements') then
    create policy staff_cash_movements on cash_movements for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sales' and policyname = 'staff_sales') then
    create policy staff_sales on sales for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sale_items' and policyname = 'staff_sale_items') then
    create policy staff_sale_items on sale_items for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sale_payments' and policyname = 'staff_sale_payments') then
    create policy staff_sale_payments on sale_payments for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sales_returns' and policyname = 'staff_sales_returns') then
    create policy staff_sales_returns on sales_returns for all using (is_staff()) with check (is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sales_return_items' and policyname = 'staff_sales_return_items') then
    create policy staff_sales_return_items on sales_return_items for all using (is_staff()) with check (is_staff());
  end if;
end $$;
