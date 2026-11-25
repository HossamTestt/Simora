-- Standalone SQL test script for SIMORA stock engine
-- Run in Supabase SQL editor to verify stock deduction, restoration, and idempotency.

do $$
declare
  v_prod_id uuid;
  v_var_id uuid;
  v_cust_id uuid;
  v_order_id uuid;
  v_stock int;
  v_deducted boolean;
  v_orig_policy jsonb;
begin
  -- Save original policy to restore at end
  select value into v_orig_policy from settings where key = 'stock_policy';

  -- 1. Setup test product & variant with 10 units
  insert into products (slug, name_ar, name_en, price, cost_price, status)
  values ('test-stock-item-' || gen_random_uuid(), 'منتج تجربة المخزون', 'Test Stock Item', 100, 50, 'active')
  returning id into v_prod_id;

  insert into product_variants (product_id, size, color, stock)
  values (v_prod_id, 'M', 'Black', 10)
  returning id into v_var_id;

  insert into customers (full_name, phone)
  values ('عميل تجريبي', '01000000000')
  on conflict (phone) do update set full_name = excluded.full_name
  returning id into v_cust_id;

  -- =========================================================================
  -- TEST CASE A: stock_policy = 'on_confirm'
  -- =========================================================================
  update settings set value = '"on_confirm"' where key = 'stock_policy';

  -- Create order with quantity = 2
  insert into orders (
    customer_id, customer_name, phone, governorate, city, address,
    subtotal, total, status, payment_method, stock_deducted
  ) values (
    v_cust_id, 'عميل تجريبي', '01000000000', 'القاهرة', 'مدينة نصر', 'شارع 1',
    200, 250, 'new', 'cod', false
  ) returning id into v_order_id;

  insert into order_items (order_id, product_id, variant_id, name_snapshot, unit_price, quantity)
  values (v_order_id, v_prod_id, v_var_id, 'Test Item M', 100, 2);

  -- Assert: variant stock is still 10 before confirmation
  select stock into v_stock from product_variants where id = v_var_id;
  assert v_stock = 10, 'Expected stock 10 before confirmation, got ' || v_stock;

  -- Update order to 'confirmed'
  update orders set status = 'confirmed' where id = v_order_id;

  -- Assert: variant stock is now 8, stock_deducted is true
  select stock into v_stock from product_variants where id = v_var_id;
  select stock_deducted into v_deducted from orders where id = v_order_id;
  assert v_stock = 8, 'Expected stock 8 after confirmation, got ' || v_stock;
  assert v_deducted = true, 'Expected stock_deducted = true after confirmation';

  -- Update order status again (simulating multiple confirmations / updates)
  update orders set status = 'preparing' where id = v_order_id;
  update orders set status = 'confirmed' where id = v_order_id;

  -- Assert: stock must NOT decrease twice (idempotency check)
  select stock into v_stock from product_variants where id = v_var_id;
  assert v_stock = 8, 'Expected stock to remain 8 on duplicate confirmation, got ' || v_stock;

  -- Cancel the order
  update orders set status = 'cancelled' where id = v_order_id;

  -- Assert: stock restored to 10, stock_deducted is false
  select stock into v_stock from product_variants where id = v_var_id;
  select stock_deducted into v_deducted from orders where id = v_order_id;
  assert v_stock = 10, 'Expected stock 10 after cancellation, got ' || v_stock;
  assert v_deducted = false, 'Expected stock_deducted = false after cancellation';

  -- Simulate transition to returned after cancelled: no double restore
  update orders set status = 'returned' where id = v_order_id;
  select stock into v_stock from product_variants where id = v_var_id;
  assert v_stock = 10, 'Expected stock to remain 10 on subsequent returned status, got ' || v_stock;

  -- =========================================================================
  -- TEST CASE B: stock_policy = 'on_order'
  -- =========================================================================
  update settings set value = '"on_order"' where key = 'stock_policy';

  -- Reset variant stock to 10
  update product_variants set stock = 10 where id = v_var_id;

  -- Place order: under on_order, place_order applies stock deduction immediately
  insert into orders (
    customer_id, customer_name, phone, governorate, city, address,
    subtotal, total, status, payment_method, stock_deducted
  ) values (
    v_cust_id, 'عميل تجريبي', '01000000000', 'القاهرة', 'مدينة نصر', 'شارع 1',
    200, 250, 'new', 'cod', false
  ) returning id into v_order_id;

  insert into order_items (order_id, product_id, variant_id, name_snapshot, unit_price, quantity)
  values (v_order_id, v_prod_id, v_var_id, 'Test Item M', 100, 2);

  -- Perform apply_stock(-1) as done during place_order for on_order
  perform apply_stock(v_order_id, -1);

  select stock into v_stock from product_variants where id = v_var_id;
  select stock_deducted into v_deducted from orders where id = v_order_id;
  assert v_stock = 8, 'Expected stock 8 on order placement under on_order policy, got ' || v_stock;
  assert v_deducted = true, 'Expected stock_deducted = true on order placement';

  -- Now update to confirmed: trigger should NOT deduct again because pol = 'on_order'
  update orders set status = 'confirmed' where id = v_order_id;
  select stock into v_stock from product_variants where id = v_var_id;
  assert v_stock = 8, 'Expected stock to remain 8 on confirmation under on_order, got ' || v_stock;

  -- Cancel the order: stock should be restored to 10
  update orders set status = 'cancelled' where id = v_order_id;
  select stock into v_stock from product_variants where id = v_var_id;
  select stock_deducted into v_deducted from orders where id = v_order_id;
  assert v_stock = 10, 'Expected stock restored to 10 on cancellation, got ' || v_stock;
  assert v_deducted = false, 'Expected stock_deducted = false after cancellation';

  -- Cleanup test data
  delete from orders where id = v_order_id;
  delete from products where id = v_prod_id;

  -- Restore original stock policy
  update settings set value = v_orig_policy where key = 'stock_policy';

  raise notice 'SUCCESS: All stock engine tests (on_confirm, on_order, idempotency, restore) passed successfully!';
end $$;

