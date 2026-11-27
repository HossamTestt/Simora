# SIMORA — MULTI-TENANT SAAS IMPLEMENTATION ROADMAP

> **Document Status**: Execution Roadmap & Phase Breakdown  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Roadmap Architecture & Phase Progression

```
+-----------------------------------------------------------------------------------+
| Phase 0: Baseline Data Protection & Migration Preparation                        |
| - Full backup of existing Simora database                                         |
| - Verify data integrity & row counts                                              |
+----------------------------------------+------------------------------------------+
                                         v
+-----------------------------------------------------------------------------------+
| Phase 1: Database Multi-Tenant Isolation                                          |
| - Create tenants, tenant_members, licenses, subscription_plans                    |
| - Seed Tenant #1 (Simora Flagship) & migrate existing staff profiles              |
| - Backfill tenant_id across all business tables & apply constraints               |
+----------------------------------------+------------------------------------------+
                                         v
+-----------------------------------------------------------------------------------+
| Phase 2: RPC & Function Security Hardening                                        |
| - Re-author pos_catalog_snapshot() with mandatory tenant_id isolation             |
| - Re-author pos_sync() with cross-tenant variant validation & device checks       |
| - Update RLS policies across all tables to enforce tenant_members membership      |
+----------------------------------------+------------------------------------------+
                                         v
+-----------------------------------------------------------------------------------+
| Phase 3: Web Admin Multi-Tenant Adaptation                                        |
| - Introduce TenantContext & session resolver in Next.js Server Actions            |
| - Update /admin/devices to manage tenant licenses & activation codes              |
| - Build Super Admin Portal (/platform/tenants) for global tenant management       |
+----------------------------------------+------------------------------------------+
                                         v
+-----------------------------------------------------------------------------------+
| Phase 4: POS Universal Installer & Dynamic Activation                             |
| - Strip hardcoded branding and static device IDs from apps/pos                    |
| - Implement DeviceActivationScreen & RPC activate_pos_device()                    |
| - Strip demo PINs (0000/9999) and enforce dynamic tenant hydration                |
| - Implement 14-day offline grace period & clock rollback defenses                |
+----------------------------------------+------------------------------------------+
                                         v
+-----------------------------------------------------------------------------------+
| Phase 5: End-to-End Multi-Tenant Verification & Build Packaging                   |
| - Spin up Test Tenant #2; verify 100% data isolation between Tenant 1 & 2         |
| - Verify simultaneous POS terminals syncing across different shops               |
| - Package universal installer SIMORA POS-Setup-1.0.0.exe                         |
+-----------------------------------------------------------------------------------+
```

---

## 2. Detailed Phase Specifications

### Phase 0: Baseline Data Protection & Migration Preparation
- **Objective**: Guarantee zero loss or degradation of the existing Simora store baseline.
- **Dependencies**: None.
- **Key Tasks**:
  1. Generate cold pg_dump snapshot of existing Supabase database.
  2. Document baseline row counts (`products`: X, `product_variants`: Y, `sales`: Z).
  3. Validate baseline unit test suite (`30/30 vitest` passing).
- **Definition of Done (DoD)**: Verified backup file stored securely; baseline test suite green.

---

### Phase 1: Database Multi-Tenant Isolation
- **Objective**: Restructure database to support multiple independent organizations without disrupting existing Simora records.
- **Dependencies**: Phase 0.
- **Key Tasks**:
  1. Create `tenants`, `tenant_members`, `licenses`, `subscription_plans`, and `tenant_subscriptions` tables.
  2. Seed Tenant #1 (`slug = 'simora-flagship'`).
  3. Migrate existing `staff_profiles` rows into `tenant_members` for Tenant #1.
  4. Add nullable `tenant_id` column to all existing inventory, product, device, and sales tables.
  5. Backfill `tenant_id = 'e0000000-0000-4000-8000-000000000001'` for all existing rows.
  6. Apply `NOT NULL` constraints and foreign keys to `tenants(id)`.
  7. Refactor `devices` primary key to composite `(tenant_id, id)`.
- **Definition of Done (DoD)**: 100% of existing rows belong to Tenant #1; no orphaned rows; foreign key constraints active.

---

### Phase 2: RPC & Function Security Hardening
- **Objective**: Prevent cross-tenant data leaks and unauthorized RPC execution.
- **Dependencies**: Phase 1.
- **Key Tasks**:
  1. Create helper functions `is_tenant_member(p_tenant_id uuid, p_user_id uuid)` and `is_tenant_owner(p_tenant_id uuid, p_user_id uuid)`.
  2. Rewrite `pos_catalog_snapshot(p_tenant_id, p_since)`: enforce tenant membership; scope queries strictly to `tenant_id`.
  3. Rewrite `pos_sync(p_tenant_id, p_batch)`: validate device ownership under tenant; reject any sales item whose `variant_id` does not belong to `tenant_id`.
  4. Rewrite all table RLS policies to enforce `tenant_id in (select tenant_id from tenant_members where user_id = auth.uid() and is_active = true)`.
- **Definition of Done (DoD)**: Calling RPCs with mismatched tenant tokens returns immediate 403 Forbidden; cross-tenant SQL injection and stock modification blocked.

---

### Phase 3: Web Admin Multi-Tenant Adaptation
- **Objective**: Enable shop owners to manage their own tenant records and introduce platform-wide administration.
- **Dependencies**: Phase 2.
- **Key Tasks**:
  1. Create Next.js server utility `getTenantContext()` resolving tenant from user session.
  2. Scope all dashboard queries and Server Actions in `/admin/(authenticated)/*` by `tenant_id`.
  3. Build License Management UI inside `/admin/devices`: generate activation codes, view paired hardware, revoke licenses.
  4. Build Platform Super Admin route `/platform/tenants`: provision new shops, adjust plan quotas, suspend/reinstate tenants.
- **Definition of Done (DoD)**: Shop owners only see their own products, sales, and devices; Super Admin can provision and toggle tenant accounts.

---

### Phase 4: POS Universal Installer & Dynamic Activation
- **Objective**: Transform POS into a single universal executable activated via code.
- **Dependencies**: Phase 2, Phase 3.
- **Key Tasks**:
  1. Remove hardcoded store names and static device selectors from POS.
  2. Implement `DeviceActivationScreen.tsx`: input activation code, query `activate_pos_device` RPC, store activation state in Dexie.
  3. Update `catalogSync.ts` and `syncEngine.ts` to include `tenant_id` and device credentials in sync payloads.
  4. Remove demo PINs `0000` and `9999` from production build.
  5. Implement 14-day offline grace period countdown and clock rollback detection.
- **Definition of Done (DoD)**: Clean POS.exe launches to activation screen; entering valid code downloads tenant catalog; entering invalid code rejects.

---

### Phase 5: End-to-End Multi-Tenant Verification & Build Packaging
- **Objective**: Rigorous QA of multi-tenant isolation and final universal installer packaging.
- **Dependencies**: Phase 4.
- **Key Tasks**:
  1. Create Tenant #2 ("Demo Boutique") with distinct products and prices.
  2. Launch two independent POS terminals simultaneously (one activated for Tenant #1, one for Tenant #2).
  3. Perform offline sales on both terminals; reconnect to network.
  4. Verify Tenant #1 sales sync ONLY to Tenant #1 dashboard, and Tenant #2 sales sync ONLY to Tenant #2 dashboard.
  5. Verify no stock cross-contamination.
  6. Package production Windows installer `SIMORA POS-Setup-1.0.0.exe`.
- **Definition of Done (DoD)**: Complete cross-tenant audit passes 100%; universal installer successfully activates on fresh Windows machine.
