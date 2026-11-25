-- ==============================================================================
-- SIMORA: FINAL UNIFIED MIGRATION (جاهز للنسخ والتشغيل المباشر بدون أي تعديل)
-- قم بنسخ هذا الملف بالكامل كما هو، والصقه في Supabase SQL Editor واضغط Run
-- ==============================================================================

-- 1. تصحيح مشغل المخزون وتحديث تاريخ الطلبات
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
  if new.status in ('confirmed', 'preparing', 'ready_for_shipping', 'shipped') and pol = 'on_confirm' and not coalesce(new.stock_deducted, false) then
    perform apply_stock(new.id, -1);
  end if;
  if new.status in ('cancelled','returned') and coalesce(new.stock_deducted, false) then
    perform apply_stock(new.id, 1);
  end if;
  return new;
end;
$$;

create trigger trg_order_status
  after update of status on orders
  for each row when (old.status is distinct from new.status)
  execute function on_order_status_change();


-- 2. جدول سجل تدقيق وحركات الجرد للمخزون (Inventory Logs)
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


-- 3. دالة الجرد والتعديل اليدوي للمخزون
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


-- 4. محرك فحص أكواد الخصم والكوبونات (Validate Promo Code RPC)
create or replace function validate_promo_code(
  p_code text,
  p_phone text,
  p_subtotal numeric
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pr promo_codes%rowtype;
  v_used int;
  v_discount numeric := 0;
begin
  if p_code is null or trim(p_code) = '' then
    return jsonb_build_object('valid', false, 'error', 'empty_code');
  end if;

  select * into pr from promo_codes where upper(code) = upper(trim(p_code));
  if not found or not pr.is_active then
    return jsonb_build_object('valid', false, 'error', 'invalid_or_inactive');
  end if;

  if pr.starts_at is not null and now() < pr.starts_at then
    return jsonb_build_object('valid', false, 'error', 'not_started_yet');
  end if;

  if pr.expires_at is not null and now() > pr.expires_at then
    return jsonb_build_object('valid', false, 'error', 'expired');
  end if;

  if pr.min_order_value is not null and p_subtotal < pr.min_order_value then
    return jsonb_build_object(
      'valid', false,
      'error', 'min_order_not_met',
      'min_order_value', pr.min_order_value
    );
  end if;

  if pr.max_total_uses is not null and pr.used_count >= pr.max_total_uses then
    return jsonb_build_object('valid', false, 'error', 'usage_limit_reached');
  end if;

  -- فحص عدد مرات الاستخدام لكل عميل برقم الهاتف
  if p_phone is not null and trim(p_phone) <> '' then
    select count(*) into v_used from promo_redemptions
     where promo_code_id = pr.id and phone = trim(p_phone);
    if pr.max_uses_per_customer is not null and v_used >= pr.max_uses_per_customer then
      return jsonb_build_object('valid', false, 'error', 'customer_limit_exceeded');
    end if;
  end if;

  -- حساب قيمة الخصم
  if pr.type = 'percent' then
    v_discount := round((p_subtotal * pr.value / 100.0), 2);
  else
    v_discount := pr.value;
  end if;

  if pr.max_discount is not null and v_discount > pr.max_discount then
    v_discount := pr.max_discount;
  end if;

  if v_discount > p_subtotal then
    v_discount := p_subtotal;
  end if;

  return jsonb_build_object(
    'valid', true,
    'code', pr.code,
    'type', pr.type,
    'value', pr.value,
    'discount', v_discount,
    'promo_id', pr.id
  );
end;
$$;

revoke all on function validate_promo_code(text, text, numeric) from public;
grant execute on function validate_promo_code(text, text, numeric) to anon, authenticated, service_role;


-- 5. محرك إنشاء الطلب الذري (Atomic place_order with Campaigns & Promos)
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
  v_unit_price numeric;
  v_sub numeric := 0;
  v_ship numeric := 0;
  v_discount numeric := 0;
  v_promo promo_codes%rowtype;
  v_promo_id uuid := null;
  v_used_cust int;
  v_cust uuid;
  o orders%rowtype;
  camp record;
  v_item_sub numeric;
begin
  -- فحص تفعيل وسيلة الدفع
  select value into enabled from settings where key = 'payment_methods_enabled';
  if coalesce((enabled ->> v_pm::text)::boolean, false) = false then
    raise exception 'payment_method_disabled';
  end if;
  select value #>> '{}' into pol from settings where key = 'stock_policy';

  -- فحص منطقة الشحن
  select * into z from shipping_zones
   where id = (p->>'zone_id')::uuid and is_active and area is null;
  if not found then raise exception 'invalid_zone'; end if;

  -- التحقق من المخزون وحساب المجموع مع العروض التلقائية
  for it in select value from jsonb_array_elements(p->'items') loop
    v_qty := (it.value->>'qty')::int;
    if v_qty < 1 or v_qty > 20 then raise exception 'bad_qty'; end if;

    select pv.id, pv.stock, pr.id as pid, pr.category_id, pr.name_ar, pr.price, pr.sale_price, pr.status
      into v
      from product_variants pv join products pr on pr.id = pv.product_id
     where pv.id = (it.value->>'variant_id')::uuid
       for update of pv;

    if not found or v.status <> 'active' then raise exception 'item_unavailable'; end if;
    if v.stock < v_qty then raise exception 'out_of_stock'; end if;

    v_unit_price := coalesce(v.sale_price, v.price);

    for camp in select * from campaigns
      where is_active
        and (starts_at is null or now() >= starts_at)
        and (ends_at is null or now() <= ends_at)
        and (
          applies_to = 'all'
          or (applies_to = 'category' and target_id = v.category_id)
          or (applies_to = 'product' and target_id = v.pid)
        )
      order by value desc limit 1 loop

      if camp.type = 'percent' then
        v_unit_price := round(v_unit_price * (1 - (camp.value / 100.0)), 2);
      elsif camp.type = 'fixed' then
        v_unit_price := greatest(0, v_unit_price - camp.value);
      end if;
    end loop;

    v_item_sub := v_unit_price * v_qty;
    v_sub := v_sub + v_item_sub;
  end loop;

  -- تطبيق كود الخصم بقفل الصف FOR UPDATE لمنع التضارب
  if p->>'promo_code' is not null and trim(p->>'promo_code') <> '' then
    select * into v_promo from promo_codes
     where upper(code) = upper(trim(p->>'promo_code'))
       for update;

    if not found or not v_promo.is_active then
      raise exception 'invalid_promo_code';
    end if;

    if (v_promo.starts_at is not null and now() < v_promo.starts_at) or
       (v_promo.expires_at is not null and now() > v_promo.expires_at) then
      raise exception 'promo_code_expired';
    end if;

    if v_promo.min_order_value is not null and v_sub < v_promo.min_order_value then
      raise exception 'promo_min_order_not_met';
    end if;

    if v_promo.max_total_uses is not null and v_promo.used_count >= v_promo.max_total_uses then
      raise exception 'promo_max_uses_exceeded';
    end if;

    select count(*) into v_used_cust from promo_redemptions
     where promo_code_id = v_promo.id and phone = trim(p->>'phone');
    if v_promo.max_uses_per_customer is not null and v_used_cust >= v_promo.max_uses_per_customer then
      raise exception 'promo_customer_limit_exceeded';
    end if;

    if v_promo.type = 'percent' then
      v_discount := round((v_sub * v_promo.value / 100.0), 2);
    else
      v_discount := v_promo.value;
    end if;

    if v_promo.max_discount is not null and v_discount > v_promo.max_discount then
      v_discount := v_promo.max_discount;
    end if;

    if v_discount > v_sub then
      v_discount := v_sub;
    end if;

    v_promo_id := v_promo.id;
  end if;

  -- حساب رسوم الشحن والشحن المجاني
  if z.free_shipping_threshold is not null and (v_sub - v_discount) >= z.free_shipping_threshold then
    v_ship := 0;
  else
    v_ship := z.fee;
  end if;

  -- حفظ العميل
  insert into customers(full_name, phone) values (p->>'full_name', p->>'phone')
  on conflict (phone) do update set full_name = excluded.full_name
  returning id into v_cust;

  -- إنشاء سجل الطلب
  insert into orders(
    customer_id, customer_name, phone, alt_phone, governorate, city, address, notes,
    subtotal, discount, shipping_fee, total, promo_code_id,
    status, payment_method, payment_status
  ) values (
    v_cust, p->>'full_name', p->>'phone', nullif(p->>'alt_phone', ''), z.governorate_ar,
    p->>'city', p->>'address', nullif(p->>'notes', ''),
    v_sub, v_discount, v_ship, greatest(0, (v_sub - v_discount) + v_ship), v_promo_id,
    case when v_pm = 'cod' then 'pending_confirmation'::order_status else 'new'::order_status end,
    v_pm, 'unpaid'
  ) returning * into o;

  if v_promo_id is not null then
    insert into promo_redemptions(promo_code_id, order_id, phone, amount)
    values (v_promo_id, o.id, p->>'phone', v_discount);

    update promo_codes
       set used_count = used_count + 1
     where id = v_promo_id;
  end if;

  -- حفظ عناصر الطلب وتكلفتها
  for it in select value from jsonb_array_elements(p->'items') loop
    v_qty := (it.value->>'qty')::int;
    select pv.id, pv.size, pv.color, pr.id as pid, pr.name_ar, pr.price, pr.sale_price, pr.cost_price
      into v
      from product_variants pv join products pr on pr.id = pv.product_id
     where pv.id = (it.value->>'variant_id')::uuid;

    v_unit_price := coalesce(v.sale_price, v.price);

    insert into order_items(order_id, product_id, variant_id, name_snapshot, size, color, unit_price, unit_cost, quantity)
    values (o.id, v.pid, v.id, v.name_ar, v.size, v.color, v_unit_price, coalesce(v.cost_price, 0), v_qty);
  end loop;

  -- خصم المخزون حسب السياسة المحددة
  if pol = 'on_order' then
    perform apply_stock(o.id, -1);
  end if;

  insert into order_events(order_id, event, meta)
  values (o.id, 'order_placed', jsonb_build_object('subtotal', v_sub, 'discount', v_discount, 'shipping', v_ship, 'total', o.total));

  return jsonb_build_object(
    'order_number', o.order_number,
    'total', o.total,
    'subtotal', o.subtotal,
    'discount', o.discount,
    'shipping_fee', o.shipping_fee
  );
end;
$$;

revoke all on function place_order(jsonb) from public, anon, authenticated;
grant execute on function place_order(jsonb) to service_role;


-- 6. فهارس تسريع الأداء والبحث (Performance Indexes)
create index if not exists idx_orders_order_number on orders(order_number);
create index if not exists idx_orders_phone on orders(phone);
create index if not exists idx_orders_customer_name on orders(customer_name);
create index if not exists idx_orders_status on orders(status);
create index if not exists idx_orders_payment_status on orders(payment_status);
create index if not exists idx_orders_payment_method on orders(payment_method);
create index if not exists idx_orders_created_at_desc on orders(created_at desc);

create index if not exists idx_order_items_order_id on order_items(order_id);
create index if not exists idx_order_items_product_id on order_items(product_id);
create index if not exists idx_order_items_variant_id on order_items(variant_id);

create index if not exists idx_product_variants_product_id on product_variants(product_id);
create index if not exists idx_product_variants_sku on product_variants(sku);
create index if not exists idx_product_variants_stock on product_variants(stock);

create index if not exists idx_promo_codes_code on promo_codes(upper(code));
create index if not exists idx_promo_redemptions_promo_id on promo_redemptions(promo_code_id);
create index if not exists idx_promo_redemptions_phone on promo_redemptions(phone);
create index if not exists idx_promo_redemptions_order_id on promo_redemptions(order_id);

create index if not exists idx_inventory_logs_variant_id on inventory_logs(variant_id);
create index if not exists idx_inventory_logs_created_at on inventory_logs(created_at desc);

create index if not exists idx_expenses_spent_on on expenses(spent_on desc);
create index if not exists idx_expenses_category on expenses(category);

create index if not exists idx_reviews_product_id on reviews(product_id);
create index if not exists idx_reviews_approved on reviews(is_approved);

create index if not exists idx_order_events_order_id on order_events(order_id);
create index if not exists idx_order_events_created_at on order_events(created_at desc);
