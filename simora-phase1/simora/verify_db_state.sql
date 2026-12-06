-- Read-only Database State Verification Script
select 'tenants' as check_name, count(*)::text as result from tenants
union all
select 'pos_sync_overloads', count(*)::text from pg_proc where proname = 'pos_sync'
union all
select 'pos_catalog_snapshot_overloads', count(*)::text from pg_proc where proname = 'pos_catalog_snapshot'
union all
select 'rls_enabled_tables', count(*)::text from pg_tables where schemaname = 'public' and rowsecurity = true
union all
select 'stock_ledger_mismatches', count(*)::text from (
  select pv.id, pv.stock, coalesce(sum(sm.qty_delta), 0) as ledger_sum
  from product_variants pv
  left join stock_movements sm on sm.variant_id = pv.id
  group by pv.id, pv.stock
  having pv.stock <> coalesce(sum(sm.qty_delta), 0)
) m;
