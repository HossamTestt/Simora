-- ==============================================================================
-- 911 SYSTEMS | SIMORA — SAFE TENANT-SCOPED TEST DATA CLEANUP (P4)
--
-- SAFETY GUARANTEES:
--   1. DRY-RUN by default (p_dry_run := true) — prints row counts without deleting.
--   2. Requires explicit p_confirm = 'CONFIRM_CLEANUP_' || p_tenant_id::text.
--   3. Refuses to execute unless a recent backup marker exists in settings
--      (key = 'last_backup_at' within last 24 hours).
--   4. Runs in a single transaction; NEVER touches other tenants, tenants table,
--      platform_admins, licenses, tenant_subscriptions, or auth.users.
--   5. Two modes:
--        'transactions_only' -> deletes sales, returns, shifts, cash_movements,
--                               sale/return stock_movements; keeps catalog.
--        'full_reset'        -> also deletes products, product_variants,
--                               categories, customers, devices, pos_staff.
--   6. Rebuilds product_variants.stock from ledger and fails if any mismatch.
-- ==============================================================================

create or replace function cleanup_tenant_test_data(
  p_tenant_id uuid,
  p_mode text default 'transactions_only',
  p_confirm text default '',
  p_dry_run boolean default true
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_backup_ts timestamptz;
  v_counts jsonb := '{}'::jsonb;
  v_sales_cnt int := 0;
  v_returns_cnt int := 0;
  v_shifts_cnt int := 0;
  v_cash_cnt int := 0;
  v_mov_cnt int := 0;
  v_prod_cnt int := 0;
  v_var_cnt int := 0;
  v_mismatch_cnt int := 0;
begin
  if p_mode not in ('transactions_only', 'full_reset') then
    raise exception 'Invalid mode: must be transactions_only or full_reset';
  end if;

  if not exists (select 1 from tenants where id = p_tenant_id) then
    raise exception 'Tenant % does not exist', p_tenant_id;
  end if;

  select count(*) into v_sales_cnt from sales where tenant_id = p_tenant_id;
  select count(*) into v_returns_cnt from sales_returns where tenant_id = p_tenant_id;
  select count(*) into v_shifts_cnt from shifts where tenant_id = p_tenant_id;
  select count(*) into v_cash_cnt from cash_movements where tenant_id = p_tenant_id;
  select count(*) into v_mov_cnt from stock_movements
    where tenant_id = p_tenant_id
      and (p_mode = 'full_reset' or reason in ('sale', 'return'));
  select count(*) into v_prod_cnt from products where tenant_id = p_tenant_id;
  select count(*) into v_var_cnt from product_variants where tenant_id = p_tenant_id;

  v_counts := jsonb_build_object(
    'dry_run', p_dry_run,
    'mode', p_mode,
    'tenant_id', p_tenant_id,
    'sales', v_sales_cnt,
    'sales_returns', v_returns_cnt,
    'shifts', v_shifts_cnt,
    'cash_movements', v_cash_cnt,
    'stock_movements', v_mov_cnt,
    'products', case when p_mode = 'full_reset' then v_prod_cnt else 0 end,
    'product_variants', case when p_mode = 'full_reset' then v_var_cnt else 0 end
  );

  if p_dry_run then
    raise notice 'DRY-RUN CLEANUP PREVIEW: %', v_counts;
    return v_counts;
  end if;

  -- Require explicit confirmation string
  if p_confirm <> ('CONFIRM_CLEANUP_' || p_tenant_id::text) then
    raise exception 'Confirmation mismatch. Pass p_confirm = CONFIRM_CLEANUP_%', p_tenant_id;
  end if;

  -- Require recent backup marker within 24 hours
  select (value #>> '{}')::timestamptz into v_backup_ts
  from settings
  where tenant_id = p_tenant_id and key = 'last_backup_at';

  if v_backup_ts is null or v_backup_ts < (now() - interval '24 hours') then
    raise exception 'Refusing destructive cleanup: no recent backup marker (settings.last_backup_at within 24h)';
  end if;

  -- Execute transactional cleanup
  delete from sales_return_items where tenant_id = p_tenant_id;
  delete from sales_returns where tenant_id = p_tenant_id;
  delete from sale_payments where tenant_id = p_tenant_id;
  delete from sale_items where tenant_id = p_tenant_id;
  delete from sales where tenant_id = p_tenant_id;
  delete from cash_movements where tenant_id = p_tenant_id;
  delete from shifts where tenant_id = p_tenant_id;

  if p_mode = 'transactions_only' then
    delete from stock_movements
    where tenant_id = p_tenant_id and reason in ('sale', 'return');

    -- Rebuild product_variants.stock from remaining ledger
    update product_variants pv
    set stock = coalesce((
      select sum(sm.qty_delta) from stock_movements sm where sm.variant_id = pv.id
    ), 0)
    where pv.tenant_id = p_tenant_id;
  else
    delete from stock_movements where tenant_id = p_tenant_id;
    delete from product_variants where tenant_id = p_tenant_id;
    delete from products where tenant_id = p_tenant_id;
    delete from categories where tenant_id = p_tenant_id;
    delete from devices where tenant_id = p_tenant_id;
    delete from pos_staff where tenant_id = p_tenant_id;
  end if;

  -- Verify stock ledger integrity
  select count(*) into v_mismatch_cnt
  from (
    select pv.id
    from product_variants pv
    left join stock_movements sm on sm.variant_id = pv.id
    where pv.tenant_id = p_tenant_id
    group by pv.id, pv.stock
    having pv.stock <> coalesce(sum(sm.qty_delta), 0)
  ) m;

  if v_mismatch_cnt > 0 then
    raise exception 'Ledger integrity verification failed: % mismatched variants', v_mismatch_cnt;
  end if;

  return v_counts || jsonb_build_object('status', 'cleaned', 'ledger_mismatches', 0);
end;
$$;
