-- SIMORA Phase 1 additions. Run AFTER schema.sql.

alter table orders add column if not exists public_token uuid not null default gen_random_uuid();

create table if not exists newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  created_at timestamptz default now()
);
alter table newsletter_subscribers enable row level security;
create policy staff_news on newsletter_subscribers for select using (is_staff());

insert into settings(key, value) values
  ('social_links', '{"instagram":"","facebook":"","tiktok":""}')
on conflict (key) do nothing;

-- Atomic, server-side order placement. Prices, stock, shipping are all computed
-- here from the database. The client only sends variant ids + quantities.
create or replace function place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_pm payment_method := (p->>'payment_method')::payment_method;
  enabled jsonb;
  pol text;
  it record;
  v record;
  z shipping_zones%rowtype;
  v_qty int;
  v_price numeric;
  v_sub numeric := 0;
  v_ship numeric := 0;
  v_cust uuid;
  o orders%rowtype;
begin
  select value into enabled from settings where key = 'payment_methods_enabled';
  if coalesce((enabled ->> v_pm::text)::boolean, false) = false then
    raise exception 'payment_method_disabled';
  end if;
  select value #>> '{}' into pol from settings where key = 'stock_policy';

  select * into z from shipping_zones
   where id = (p->>'zone_id')::uuid and is_active and area is null;
  if not found then raise exception 'invalid_zone'; end if;

  -- pass 1: validate + lock + price
  for it in select value from jsonb_array_elements(p->'items') loop
    v_qty := (it.value->>'qty')::int;
    if v_qty < 1 or v_qty > 20 then raise exception 'bad_qty'; end if;
    select pv.id, pv.stock, pr.name_ar, pr.price, pr.sale_price, pr.status
      into v
      from product_variants pv join products pr on pr.id = pv.product_id
     where pv.id = (it.value->>'variant_id')::uuid
       for update of pv;
    if not found or v.status <> 'active' then raise exception 'item_unavailable'; end if;
    if v.stock < v_qty then raise exception 'out_of_stock'; end if;
    v_sub := v_sub + coalesce(v.sale_price, v.price) * v_qty;
  end loop;

  if z.free_shipping_threshold is not null and v_sub >= z.free_shipping_threshold then
    v_ship := 0;
  else
    v_ship := z.fee;
  end if;

  insert into customers(full_name, phone) values (p->>'full_name', p->>'phone')
  on conflict (phone) do update set full_name = excluded.full_name
  returning id into v_cust;

  insert into orders(
    customer_id, customer_name, phone, alt_phone, governorate, city, address, notes,
    subtotal, discount, shipping_fee, total, status, payment_method, payment_status
  ) values (
    v_cust, p->>'full_name', p->>'phone', nullif(p->>'alt_phone', ''), z.governorate_ar,
    p->>'city', p->>'address', nullif(p->>'notes', ''),
    v_sub, 0, v_ship, v_sub + v_ship,
    case when v_pm = 'cod' then 'pending_confirmation'::order_status else 'new'::order_status end,
    v_pm, 'unpaid'
  ) returning * into o;

  -- pass 2: items (+ stock deduction when policy is on_order)
  for it in select value from jsonb_array_elements(p->'items') loop
    v_qty := (it.value->>'qty')::int;
    select pv.id, pv.size, pv.color, pr.id as pid, pr.name_ar, pr.price, pr.sale_price, pr.cost_price
      into v
      from product_variants pv join products pr on pr.id = pv.product_id
     where pv.id = (it.value->>'variant_id')::uuid;
    v_price := coalesce(v.sale_price, v.price);
    insert into order_items(order_id, product_id, variant_id, name_snapshot, size, color, unit_price, unit_cost, quantity)
    values (o.id, v.pid, v.id, v.name_ar, v.size, v.color, v_price, coalesce(v.cost_price, 0), v_qty);
  end loop;

  if pol = 'on_order' then
    perform apply_stock(o.id, -1);
  end if;

  insert into order_events(order_id, event) values (o.id, 'order_placed');

  return jsonb_build_object('order_number', o.order_number, 'public_token', o.public_token, 'total', o.total);
end $$;

revoke all on function place_order(jsonb) from public, anon, authenticated;
grant execute on function place_order(jsonb) to service_role;

-- Private bucket for payment proofs (service role only; no public policies).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
