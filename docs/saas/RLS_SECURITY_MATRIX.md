# SIMORA — RLS & APPLICATION SECURITY AUDIT MATRIX

> **Document Status**: Complete Baseline Security Assessment  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Security Architecture Summary & Critical Verdict

**VERDICT**: 🚨 **NOT READY FOR MULTI-TENANT OPERATION WITHOUT REMEDIATION.**

While the current codebase exhibits well-structured defenses for a single-shop deployment (including HMAC/SHA256 password hashing for devices, granular permission maps, and server action guards), its security model assumes **1 Database = 1 Shop**. 

Under a shared multi-tenant database, the current implementation would result in **immediate and critical cross-tenant data leakage, cross-shop sales hijacking, and catalog exposure**.

---

## 2. Comprehensive Security Risk Matrix

| Risk ID | Severity | Category | Affected Object(s) | Verified Vulnerability / File Reference | Impact in Multi-Tenant Context | Recommended Remediated Design |
|---|---|---|---|---|---|---|
| **SEC-01** | **CRITICAL** | Authorization Bypass / Data Leakage | `pos_catalog_snapshot()` | `phase8_staff_permissions_shifts.sql:73-132` | Any authenticated staff member of ANY shop can call `pos_catalog_snapshot` and retrieve the complete product catalog, variant cost prices, and active device lists of ALL shops in the database. | Redesign function to accept `p_tenant_id uuid` and enforce `is_tenant_member(p_tenant_id)`. Filter all queries strictly by `tenant_id`. |
| **SEC-02** | **CRITICAL** | Cross-Tenant Insertion & Stock Corruption | `pos_sync()` | `phase8_staff_permissions_shifts.sql:160-435` | The sync engine does not validate `tenant_id`. A POS terminal belonging to Shop A can send sales, stock deductions, or returns affecting variant IDs belonging to Shop B. | Enforce `tenant_id` at RPC level. Validate that `variant_id` belongs to the requesting tenant before inserting `stock_movements`. |
| **SEC-03** | **CRITICAL** | Global Helper Scope | `is_staff()`, `is_owner()` | `phase8_staff_permissions_shifts.sql:12-33` | Functions check whether `auth.uid()` exists in `staff_profiles` globally. An owner of Shop A evaluating `is_owner()` returns `true` across the entire database. | Replace with `is_tenant_staff(p_tenant_id)` and `is_tenant_owner(p_tenant_id)`. Set RLS policies to compare user membership against the specific row's `tenant_id`. |
| **SEC-04** | **CRITICAL** | RLS Scope Failure | `staff_all_prod`, `staff_sales`, `staff_devices`, etc. | `schema.sql:260`, `phase5_ledger.sql:284,293` | All table policies use `using (is_staff())`. Because `is_staff()` is global, staff of Shop A have full read/write access to Shop B's sales, devices, and inventory logs via PostgREST. | Update all RLS policies to `using (tenant_id in (select tenant_id from tenant_members where user_id = auth.uid() and is_active = true))`. |
| **SEC-05** | **HIGH** | Hardcoded Demo Credentials | `LoginScreen.tsx`, `DiscountOverrideModal.tsx` | `apps/pos/src/screens/LoginScreen.tsx:44-63`, `DiscountOverrideModal.tsx:58` | Hardcoded demo PINs `0000` (Cashier) and `9999` (Manager Override) exist in client code. If a shop has not yet synced staff, any user can type 9999 to unlock unlimited discounts. | Strip all demo PIN fallbacks from production builds. Require valid tenant activation and synced credentials before enabling the terminal. |
| **SEC-06** | **HIGH** | Device ID Namespace Collision | `devices` table, `pos_sync()` | `phase5_ledger.sql:158`, `phase8_staff_permissions_shifts.sql:193-201` | `devices.id` is a non-namespaced text primary key (e.g. `POS-01`). If Shop A and Shop B both name their cash registers `POS-01`, Shop B will overwrite Shop A's `last_seen` and link its shifts to the same device record. | Make `tenant_id` part of the device primary key or enforce `UNIQUE(tenant_id, device_code)`. Bind devices via cryptographically secure activation tokens. |
| **SEC-07** | **HIGH** | Cross-Shop PIN Collisions | `pos_staff` table | `phase8_staff_permissions_shifts.sql:42-50` | `pos_staff` stores PIN hashes (`simora-pos-v1` + pin). Two cashiers in different shops using PIN `1234` generate identical hashes. If downloaded without tenant filtering, a cashier could authenticate on any register. | Always scope `pos_staff` queries and Dexie caching strictly by `tenant_id`. Incorporate `tenant_id` into the salt when hashing PINs. |
| **SEC-08** | **HIGH** | Public Product Catalog Exposure | `pub_prod`, `pub_var`, `pub_cat` | `schema.sql:250-252` | `create policy pub_prod on products for select using (status = 'active')` allows anonymous access to all active products without tenant filtering. | Scope public read policies by tenant header/subdomain or restrict catalog queries to authenticated tenant sessions. |
| **SEC-09** | **MEDIUM** | Storage Bucket Cross-Contamination | `storage.objects` policies | `phase2.sql:54-62` | Product images are stored in a shared bucket without folder-level tenant isolation in the storage policies. | Enforce bucket path convention: `<tenant_id>/products/<filename>` and enforce via Supabase storage RLS. |
| **SEC-10** | **LOW** | Client Bundle Credential Verification | POS Vite Bundle | `apps/pos/dist/assets/*.js` | **VERIFIED CLEAN**: Grep of built bundle confirmed `SUPABASE_SERVICE_ROLE_KEY` is NOT present. Only `VITE_SUPABASE_ANON_KEY` is embedded. | Maintain strict build hygiene to ensure service-role keys remain exclusively in server environments. |

---

## 3. In-Depth Analysis of Critical RPC Functions

### A. `pos_catalog_snapshot(p_since timestamptz)`
- **Current Definition**: `phase8_staff_permissions_shifts.sql:73`
- **Security Check**:
  ```sql
  if not is_staff() then
    raise exception 'forbidden';
  end if;
  ```
- **Vulnerability**: Once authenticated, the function runs:
  ```sql
  select coalesce(jsonb_agg(p), '[]'::jsonb) into v_products
  from products pr ...
  ```
  **No WHERE clause restricts products to the caller's shop.** It dumps every product from every shop in the database into the POS terminal.
- **Remediation**:
  Must require `p_tenant_id uuid` and verify membership:
  ```sql
  if not is_tenant_member(p_tenant_id, auth.uid()) then
    raise exception 'forbidden: unauthorized tenant access';
  end if;
  ```
  And filter every query: `where tenant_id = p_tenant_id`.

### B. `pos_sync(p_batch jsonb)`
- **Current Definition**: `phase8_staff_permissions_shifts.sql:160`
- **Security Check**: Only verifies `if not is_staff() then raise exception 'forbidden';`.
- **Vulnerability**:
  - `v_device_id := nullif(trim(v_payload ->> 'device_id'), '');`
  - Upserts device without checking tenant ownership:
    ```sql
    insert into devices (id, name, prefix) values (v_device_id, ...) on conflict do nothing;
    ```
  - Inserts stock movements and sales with arbitrary `variant_id` values supplied by the client payload:
    ```sql
    insert into stock_movements (id, variant_id, qty_delta, ...)
    ```
  - A rogue POS client could submit sales referencing variant UUIDs belonging to a competitor, modifying stock records and corrupting financial ledgers across tenants.
- **Remediation**:
  The sync batch must be bound to an authenticated, verified `tenant_id` and `device_id`. The server must reject any batch item whose `variant_id` does not belong to `tenant_id`.

---

## 4. Super Admin Security Isolation
A central Super Admin role must be introduced:
- Super Admin users belong to a platform-level table (`platform_admins`).
- Standard tenant owners must never inherit platform-wide privileges.
- Tenant switching in the admin dashboard must require explicit role checks against `platform_admins`.
