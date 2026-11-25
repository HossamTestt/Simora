-- SIMORA Phase 3: Promo engine, campaigns, analytics views & RPCs
-- Run AFTER schema.sql, phase1.sql, phase2.sql.

-- 1. Validate promo code RPC for checkout preview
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

  -- Validate per-customer usage by phone
  if p_phone is not null and trim(p_phone) <> '' then
    select count(*) into v_used from promo_redemptions
     where promo_code_id = pr.id and phone = trim(p_phone);
    if pr.max_uses_per_customer is not null and v_used >= pr.max_uses_per_customer then
      return jsonb_build_object('valid', false, 'error', 'customer_limit_exceeded');
    end if;
  end if;

  -- Compute discount
  if pr.type = 'percent' then
    v_discount := round((p_subtotal * pr.value / 100.0), 2);
  else
    v_discount := pr.value;
  end if;

  -- Apply cap if defined
  if pr.max_discount is not null and v_discount > pr.max_discount then
    v_discount := pr.max_discount;
  end if;

  -- Cannot exceed subtotal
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

-- 2. Enhanced atomic place_order function with Campaign & Promo Engine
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
  -- Validate payment method
  select value into enabled from settings where key = 'payment_methods_enabled';
  if coalesce((enabled ->> v_pm::text)::boolean, false) = false then
    raise exception 'payment_method_disabled';
  end if;
  select value #>> '{}' into pol from settings where key = 'stock_policy';

  -- Validate shipping zone
  select * into z from shipping_zones
   where id = (p->>'zone_id')::uuid and is_active and area is null;
  if not found then raise exception 'invalid_zone'; end if;

  -- Pass 1: Validate stock & compute subtotal (with automatic campaigns if active)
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

    -- Check active automatic campaigns for this product/category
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

  -- Promo Code Evaluation (Race-safe with row lock)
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

    -- Per-customer usage check by phone
    select count(*) into v_used_cust from promo_redemptions
     where promo_code_id = v_promo.id and phone = trim(p->>'phone');
    if v_promo.max_uses_per_customer is not null and v_used_cust >= v_promo.max_uses_per_customer then
      raise exception 'promo_customer_limit_exceeded';
    end if;

    -- Calculate promo discount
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

  -- Shipping calculation
  if z.free_shipping_threshold is not null and (v_sub - v_discount) >= z.free_shipping_threshold then
    v_ship := 0;
  else
    v_ship := z.fee;
  end if;

  -- Upsert customer
  insert into customers(full_name, phone) values (p->>'full_name', p->>'phone')
  on conflict (phone) do update set full_name = excluded.full_name
  returning id into v_cust;

  -- Insert order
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

  -- If promo was applied, record redemption and increment counter
  if v_promo_id is not null then
    insert into promo_redemptions(promo_code_id, order_id, phone, amount)
    values (v_promo_id, o.id, p->>'phone', v_discount);

    update promo_codes
       set used_count = used_count + 1
     where id = v_promo_id;
  end if;

  -- Pass 2: Insert order items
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

  -- Stock deduction per policy
  if pol = 'on_order' then
    perform apply_stock(o.id, -1);
  end if;

  insert into order_events(order_id, event, meta)
  values (o.id, 'order_placed', jsonb_build_object('subtotal', v_sub, 'discount', v_discount, 'shipping', v_ship, 'total', o.total));

  return jsonb_build_object(
    'order_number', o.order_number,
    'public_token', o.public_token,
    'total', o.total,
    'subtotal', o.subtotal,
    'discount', o.discount,
    'shipping_fee', o.shipping_fee
  );
end;
$$;

revoke all on function place_order(jsonb) from public, anon, authenticated;
grant execute on function place_order(jsonb) to service_role;

