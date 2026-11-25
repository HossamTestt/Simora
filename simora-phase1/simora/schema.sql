-- SIMORA schema (Supabase / Postgres). Run in Supabase SQL editor.
-- Brand name lives in `settings` (key = 'brand_name'), never hardcoded.

create extension if not exists "pgcrypto";

-- ========== ENUMS ==========
create type order_status as enum ('new','pending_confirmation','confirmed','preparing','ready_for_shipping','shipped','delivered','cancelled','returned');
create type payment_status as enum ('unpaid','pending_verification','paid','refunded');
create type payment_method as enum ('cod','instapay','vodafone_cash','card','bnpl','installments');
create type discount_type as enum ('fixed','percent');
create type staff_role as enum ('owner','admin','staff');

-- ========== STAFF / AUTH ==========
create table staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role staff_role not null default 'staff',
  full_name text,
  created_at timestamptz default now()
);
create or replace function is_staff() returns boolean language sql stable security definer as $$
  select exists (select 1 from staff_profiles where user_id = auth.uid());
$$;
create or replace function is_admin() returns boolean language sql stable security definer as $$
  select exists (select 1 from staff_profiles where user_id = auth.uid() and role in ('owner','admin'));
$$;

-- ========== SETTINGS ==========
create table settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);
insert into settings(key,value) values
 ('brand_name','"SIMORA"'),
 ('stock_policy','"on_confirm"'),               -- on_order | on_confirm
 ('payment_methods_enabled','{"cod":true,"instapay":true,"vodafone_cash":true,"card":false,"bnpl":false,"installments":false}'),
 ('instapay_details','{"handle":"","account_name":"","instructions_ar":"","instructions_en":""}'),
 ('vodafone_cash_details','{"number":"","account_name":"","instructions_ar":"","instructions_en":""}'),
 ('whatsapp_number','""'),
 ('low_stock_threshold','5'),
 ('currency','"EGP"');

-- ========== CATALOG ==========
create table categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references categories(id),
  slug text unique not null,
  name_ar text not null, name_en text not null,
  gender text check (gender in ('men','women','unisex','accessories')),
  image_url text, sort_order int default 0, is_active boolean default true
);

create table products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  category_id uuid references categories(id),
  name_ar text not null, name_en text not null,
  description_ar text, description_en text,
  price numeric(10,2) not null check (price >= 0),
  sale_price numeric(10,2) check (sale_price is null or sale_price < price),
  cost_price numeric(10,2) default 0,             -- for profit reports
  is_featured boolean default false,
  is_best_seller boolean default false,
  status text not null default 'active' check (status in ('active','draft','archived')),
  sales_count int default 0,
  created_at timestamptz default now()
);

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  size text, color text, color_hex text,
  sku text unique,
  stock int not null default 0 check (stock >= 0),
  unique (product_id, size, color)
);

create table product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  url text not null, alt text, sort_order int default 0
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  customer_name text not null,
  rating int not null check (rating between 1 and 5),
  comment text,
  is_approved boolean default false,             -- moderated
  created_at timestamptz default now()
);

-- ========== CUSTOMERS ==========
create table customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id),
  full_name text not null,
  phone text unique not null,
  email text,
  marketing_consent boolean default false,
  created_at timestamptz default now()
);
create table wishlists (
  customer_id uuid references customers(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  primary key (customer_id, product_id)
);

-- ========== SHIPPING ==========
create table shipping_zones (
  id uuid primary key default gen_random_uuid(),
  governorate_ar text not null, governorate_en text not null,
  area text,                                     -- optional finer pricing
  fee numeric(10,2) not null check (fee >= 0),
  free_shipping_threshold numeric(10,2),
  estimated_days_min int default 2, estimated_days_max int default 5,
  is_active boolean default true
);

-- ========== PROMOTIONS ==========
create table promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  type discount_type not null,
  value numeric(10,2) not null check (value > 0),
  min_order_value numeric(10,2) default 0,
  max_discount numeric(10,2),
  starts_at timestamptz, expires_at timestamptz,
  max_total_uses int, max_uses_per_customer int default 1,
  used_count int default 0,
  is_active boolean default true
);
create table campaigns (                          -- automatic discounts
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type discount_type not null, value numeric(10,2) not null,
  applies_to text not null default 'all' check (applies_to in ('all','category','product')),
  target_id uuid,
  starts_at timestamptz, ends_at timestamptz, is_active boolean default true
);

-- ========== ORDERS ==========
create sequence order_number_seq start 1001;
create table orders (
  id uuid primary key default gen_random_uuid(),
  order_number bigint unique not null default nextval('order_number_seq'),
  customer_id uuid references customers(id),
  customer_name text not null, phone text not null, alt_phone text,
  governorate text not null, city text not null, address text not null, notes text,
  subtotal numeric(10,2) not null, discount numeric(10,2) not null default 0,
  shipping_fee numeric(10,2) not null default 0, total numeric(10,2) not null,
  promo_code_id uuid references promo_codes(id),
  status order_status not null default 'new',
  payment_method payment_method not null,
  payment_status payment_status not null default 'unpaid',
  payment_reference text, payment_screenshot_path text,
  stock_deducted boolean not null default false,  -- idempotency flag
  delivery_company text, tracking_number text, internal_notes text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index on orders (phone); create index on orders (status, created_at);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id),
  variant_id uuid references product_variants(id),
  name_snapshot text not null, size text, color text,
  unit_price numeric(10,2) not null, unit_cost numeric(10,2) default 0,
  quantity int not null check (quantity > 0)
);
create table promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_code_id uuid references promo_codes(id),
  order_id uuid references orders(id) on delete cascade,
  phone text not null, amount numeric(10,2) not null, created_at timestamptz default now()
);
create table order_events (                        -- audit trail
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  actor uuid, event text not null, meta jsonb, created_at timestamptz default now()
);

-- ========== FINANCE / MARKETING ==========
create table expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null, amount numeric(10,2) not null,
  note text, spent_on date not null default current_date
);
create table abandoned_carts (
  id uuid primary key default gen_random_uuid(),
  session_id text not null, phone text, email text,
  cart jsonb not null, marketing_consent boolean default false,
  updated_at timestamptz default now(), recovered boolean default false
);

-- ========== STOCK ENGINE ==========
create or replace function apply_stock(p_order uuid, p_direction int) returns void
language plpgsql security definer as $$
declare r record; o orders%rowtype;
begin
  select * into o from orders where id = p_order for update;
  if p_direction = -1 and o.stock_deducted then return; end if;
  if p_direction = 1 and not o.stock_deducted then return; end if;
  for r in select variant_id, quantity, product_id from order_items where order_id = p_order loop
    update product_variants set stock = stock + (p_direction * r.quantity) where id = r.variant_id;
    if p_direction = -1 then
      update products set sales_count = sales_count + r.quantity where id = r.product_id;
    end if;
  end loop;
  update orders set stock_deducted = (p_direction = -1) where id = p_order;
end $$;

-- Status transition hook: deduct per policy, restore on cancel/return.
create or replace function on_order_status_change() returns trigger language plpgsql security definer as $$
declare pol text;
begin
  select value #>> '{}' into pol from settings where key = 'stock_policy';
  if new.status = 'confirmed' and pol = 'on_confirm' then perform apply_stock(new.id, -1); end if;
  if new.status in ('cancelled','returned') then perform apply_stock(new.id, 1); end if;
  new.updated_at = now();
  return new;
end $$;
create trigger trg_order_status before update of status on orders
  for each row when (old.status is distinct from new.status) execute function on_order_status_change();
-- NOTE: 'before' trigger calls apply_stock which reads the row; if you hit locking issues, switch to AFTER UPDATE.

-- ========== RLS ==========
alter table staff_profiles enable row level security;
alter table settings enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table product_variants enable row level security;
alter table product_images enable row level security;
alter table reviews enable row level security;
alter table customers enable row level security;
alter table wishlists enable row level security;
alter table shipping_zones enable row level security;
alter table promo_codes enable row level security;
alter table campaigns enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table promo_redemptions enable row level security;
alter table order_events enable row level security;
alter table expenses enable row level security;
alter table abandoned_carts enable row level security;

-- Public read: active catalog, shipping, approved reviews
create policy pub_cat on categories for select using (is_active);
create policy pub_prod on products for select using (status = 'active');
create policy pub_var on product_variants for select using (true);
create policy pub_img on product_images for select using (true);
create policy pub_ship on shipping_zones for select using (is_active);
create policy pub_rev on reviews for select using (is_approved);
create policy pub_rev_ins on reviews for insert with check (is_approved = false);
-- Public settings: expose only safe keys via a view/RPC, not the table.
-- Staff full access (admin-only for money-sensitive tables)
create policy staff_all_cat on categories for all using (is_staff()) with check (is_staff());
create policy staff_all_prod on products for all using (is_staff()) with check (is_staff());
create policy staff_all_var on product_variants for all using (is_staff()) with check (is_staff());
create policy staff_all_img on product_images for all using (is_staff()) with check (is_staff());
create policy staff_all_rev on reviews for all using (is_staff()) with check (is_staff());
create policy staff_all_ship on shipping_zones for all using (is_admin()) with check (is_admin());
create policy staff_all_orders on orders for all using (is_staff()) with check (is_staff());
create policy staff_all_items on order_items for all using (is_staff()) with check (is_staff());
create policy staff_all_cust on customers for all using (is_staff()) with check (is_staff());
create policy admin_promo on promo_codes for all using (is_admin()) with check (is_admin());
create policy admin_camp on campaigns for all using (is_admin()) with check (is_admin());
create policy admin_exp on expenses for all using (is_admin()) with check (is_admin());
create policy admin_set on settings for all using (is_admin()) with check (is_admin());
create policy staff_events on order_events for all using (is_staff()) with check (is_staff());
create policy staff_redeem on promo_redemptions for select using (is_staff());
create policy staff_aband on abandoned_carts for select using (is_staff());
create policy self_staff on staff_profiles for select using (user_id = auth.uid() or is_admin());
-- Guests NEVER insert into orders directly: orders are created only by the
-- server-side `place_order` route (service role) which recomputes prices,
-- validates stock/promo/shipping, and rate-limits. Order tracking = server
-- route matching order_number + phone.

-- Storage buckets (create in dashboard): product-images (public read, staff write),
-- payment-proofs (PRIVATE; signed URLs for staff only; max 5MB, image/* only).
