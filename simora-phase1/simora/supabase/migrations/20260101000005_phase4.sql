-- SIMORA Phase 4: Production Hardening, Performance Indexes & Security Lockdown
-- Run AFTER schema.sql, phase1.sql, phase2.sql, phase3.sql

-- ==============================================================================
-- 1. Performance Indexes for Admin Filtering, Search & Order Lookups
-- ==============================================================================

-- Orders indexing
create index if not exists idx_orders_order_number on orders(order_number);
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'customer_phone') then
    create index if not exists idx_orders_customer_phone on orders(customer_phone);
  end if;
end $$;
create index if not exists idx_orders_customer_name on orders(customer_name);
create index if not exists idx_orders_status on orders(status);
create index if not exists idx_orders_payment_status on orders(payment_status);
create index if not exists idx_orders_payment_method on orders(payment_method);
create index if not exists idx_orders_created_at_desc on orders(created_at desc);
create index if not exists idx_orders_filter_composite on orders(status, payment_status, created_at desc);

-- Order items indexing
create index if not exists idx_order_items_order_id on order_items(order_id);
create index if not exists idx_order_items_product_id on order_items(product_id);
create index if not exists idx_order_items_variant_id on order_items(variant_id);

-- Product variants indexing
create index if not exists idx_product_variants_product_id on product_variants(product_id);
create index if not exists idx_product_variants_sku on product_variants(sku);
create index if not exists idx_product_variants_stock on product_variants(stock);

-- Products indexing
create index if not exists idx_products_slug on products(slug);
create index if not exists idx_products_status on products(status);
create index if not exists idx_products_category_id on products(category_id);
create index if not exists idx_products_featured on products(is_featured) where is_featured = true;
create index if not exists idx_products_best_seller on products(is_best_seller) where is_best_seller = true;
create index if not exists idx_products_created_at on products(created_at desc);

-- Promo & Discounts indexing
create index if not exists idx_promo_codes_code on promo_codes(upper(code));
create index if not exists idx_promo_codes_active on promo_codes(is_active);
create index if not exists idx_promo_redemptions_promo_id on promo_redemptions(promo_code_id);
create index if not exists idx_promo_redemptions_phone on promo_redemptions(phone);
create index if not exists idx_promo_redemptions_order_id on promo_redemptions(order_id);

-- Inventory logs indexing
create index if not exists idx_inventory_logs_variant_id on inventory_logs(variant_id);
create index if not exists idx_inventory_logs_created_at on inventory_logs(created_at desc);

-- Expenses indexing
create index if not exists idx_expenses_spent_on on expenses(spent_on desc);
create index if not exists idx_expenses_category on expenses(category);

-- Reviews indexing
create index if not exists idx_reviews_product_id on reviews(product_id);
create index if not exists idx_reviews_approved on reviews(is_approved);

-- Order events audit trail indexing
create index if not exists idx_order_events_order_id on order_events(order_id);
create index if not exists idx_order_events_created_at on order_events(created_at desc);


-- ==============================================================================
-- 2. Security Grants Lockdown
-- Ensure anon has no direct table write access and only reads public data.
-- ==============================================================================

-- Revoke direct permissions on critical admin tables from anon/authenticated
revoke insert, update, delete on staff_profiles from anon, authenticated;
revoke insert, update, delete on settings from anon, authenticated;
revoke insert, update, delete on expenses from anon, authenticated;
revoke insert, update, delete on campaigns from anon, authenticated;
revoke insert, update, delete on promo_codes from anon, authenticated;
revoke insert, update, delete on inventory_logs from anon, authenticated;

-- Ensure SECURITY DEFINER functions have execute permissions for authenticated/anon as needed
grant execute on function place_order(jsonb) to anon, authenticated;
grant execute on function validate_promo_code(text, text, numeric) to anon, authenticated;
grant execute on function adjust_variant_stock(uuid, int, text, uuid) to authenticated;
grant execute on function create_first_owner(uuid, text) to service_role;
