# SIMORA POS & Dashboard — System Architecture

**Product:** Simora POS & Dashboard  
**Publisher:** 911 Systems (*Software Development & Business Solutions*)

---

## 1. High-Level Topology

```text
+-------------------------------------------------------------------+
|                        911 SYSTEMS / SIMORA                       |
+---------------------------------+---------------------------------+
|   Web Dashboard & Storefront    |      Desktop / Offline POS      |
|   Next.js 16 (Vercel)           |      Electron 45 + Vite SPA     |
|   - /admin/* (Tenant-scoped)    |      - Dexie (IndexedDB)        |
|   - /platform/tenants (SaaS)    |      - Outbox Sync Engine       |
|   - /shop, /checkout (Store)    |      - Silent Thermal Print     |
+----------------+----------------+----------------+----------------+
                 |                                 |
                 | HTTPS / SSR / Server Actions    | HTTPS RPC (Online)
                 +----------------+----------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|                     SUPABASE (PostgreSQL + RLS)                   |
|  - Auth (JWT + auth.uid())                                        |
|  - Multi-Tenant Core: tenants, tenant_members, subscriptions      |
|  - Branches & Licenses: branches, licenses, devices               |
|  - Catalog: categories, products, product_variants, counters      |
|  - Append-Only Ledger: stock_movements -> trigger updates stock   |
|  - POS Ledger: shifts, sales, sale_items, sale_payments, returns  |
|  - Governance: audit_logs, import_batches, stock_transfers        |
+-------------------------------------------------------------------+
```

---

## 2. Multi-Tenant Isolation Model

1. **Tenant Resolution**: Every authenticated user maps to one or more rows in `tenant_members (tenant_id, user_id, role, permissions, branch_id)`.
2. **Database RLS**: All tenant-owned tables carry `tenant_id uuid references tenants(id)` with Row-Level Security policies checking `is_tenant_member(tenant_id)` or `is_platform_admin()`.
3. **POS Binding**:
   - POS authenticates via Supabase Auth (`signInWithPassword`).
   - Resolves `tenant_id` from `tenant_members` and caches `activation_state` + encrypted/hashed Quick PIN locally in Dexie.
   - `pos_catalog_snapshot(p_since, p_tenant_id)` and `pos_sync(p_batch, p_tenant_id)` enforce tenant ownership server-side (`SECURITY DEFINER` with explicit membership check).

---

## 3. Append-Only Stock Ledger Architecture

- `product_variants.stock` (and `branch_inventory.stock` for multi-branch) is a **derived balance** maintained by database triggers on `stock_movements`.
- Allowed `stock_movements.reason` values: `sale`, `return`, `import`, `import_undo`, `adjustment`, `receiving`, `transfer_in`, `transfer_out`, `stocktake`.
- Every POS sale/return creates local `stock_movements` with `synced_at: null`, adjusts local Dexie stock optimistically, and sends the batch via `outbox` -> `pos_sync` when online.
