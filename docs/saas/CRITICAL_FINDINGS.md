# SIMORA — CRITICAL ARCHITECTURAL FINDINGS & RISKS

> **Document Status**: Complete Baseline Architectural & Security Risk Report  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Executive Summary

This document highlights **critical technical obstacles, security gaps, and architectural contradictions** discovered during the technical audit of the current Simora codebase.

These items **must be resolved during the transformation phases** to ensure data isolation, business continuity, and commercial viability.

---

## 2. Top 10 Critical Technical Findings

### 1. `pos_catalog_snapshot()` Dumps Global Data to Any Authenticated Staff
- **Location**: `phase8_staff_permissions_shifts.sql:73-132`
- **Issue**: The RPC only checks `if not is_staff() then raise exception 'forbidden';`. Once passed, it queries `from products pr` without ANY tenant filtering.
- **Risk**: A cashier from "Shop B" will download the entirety of "Shop A's" catalog, prices, and unit costs onto their local machine.
- **Remediation Priority**: **CRITICAL (P0)**. Must be parameterized by `tenant_id` and verified against caller permissions.

---

### 2. `pos_sync()` Accepts Cross-Tenant Sales & Variant Stock Deductions
- **Location**: `phase8_staff_permissions_shifts.sql:160-435`
- **Issue**: The sync engine accepts an array of operations. It resolves `v_actor` and upserts `devices` globally, but does NOT verify that the items in `v_payload -> 'items'` belong to the tenant executing the sync.
- **Risk**: A malicious or misconfigured terminal could submit stock movement deltas or sales referencing competitor `variant_id` UUIDs, altering foreign stock levels.
- **Remediation Priority**: **CRITICAL (P0)**. Server RPC must validate that every `variant_id` belongs to the authenticated tenant.

---

### 3. Flat User Architecture in `staff_profiles`
- **Location**: `schema.sql:14-19`, `lib/auth/staff.ts:4-30`
- **Issue**: `staff_profiles` uses `user_id uuid primary key references auth.users(id)`. This assumes a user only exists in one shop.
- **Risk**: Platform operators or store managers managing multiple branches/shops cannot exist in the current database design without duplicate user accounts.
- **Remediation Priority**: **HIGH (P1)**. Transition to `tenant_members` table with composite unique constraint `(tenant_id, user_id)`.

---

### 4. Hardcoded Demo PINs (`0000` and `9999`) in Client Code
- **Location**: `apps/pos/src/screens/LoginScreen.tsx:44-63`, `apps/pos/src/components/pos/DiscountOverrideModal.tsx:58`
- **Issue**: When no staff are synced locally, the POS allows login with `0000` (Cashier) and `9999` (Owner). Furthermore, `DiscountOverrideModal` falls back to `pin === '9999'` to approve discounts > 10%.
- **Risk**: In a commercial environment, staff could trigger unlimited discount overrides or access demo modes.
- **Remediation Priority**: **HIGH (P1)**. Demo PINs must be completely eliminated from the production universal installer.

---

### 5. Non-Namespaced Device Identifiers
- **Location**: `phase5_ledger.sql:158`, `apps/pos/src/screens/LoginScreen.tsx:69`
- **Issue**: The `devices` table uses `id text primary key` (e.g. `POS-01`).
- **Risk**: Independent shops will inevitably name their registers `POS-01` or `Cashier-1`. As soon as Shop B connects with `POS-01`, it collides with Shop A's device row.
- **Remediation Priority**: **HIGH (P1)**. Primary key must be updated to `(tenant_id, id)` and devices must be bound via unique activation tokens.

---

### 6. Public Catalog Exposure via Overly Permissive RLS
- **Location**: `schema.sql:250-252`
- **Issue**: `create policy pub_prod on products for select using (status = 'active')` and `pub_var on product_variants for select using (true)` allow unauthenticated anonymous access to all products.
- **Risk**: Competitors can scrape the complete product catalog and inventory quantities of all tenants on the shared Supabase project.
- **Remediation Priority**: **HIGH (P1)**. Public access must either be restricted by tenant headers/subdomains or disabled for backend-only POS+Dashboard tenants.

---

### 7. POS Staff PIN Salt Namespace Collision
- **Location**: `apps/pos/src/screens/LoginScreen.tsx:7`, `app/admin/(authenticated)/devices/actions.ts:11`
- **Issue**: PIN hashing uses static salt `'simora-pos-v1' + pin`.
- **Risk**: Identical PINs across different shops result in identical hashes. If a terminal accidentally downloads staff from another tenant, cashiers could cross-authenticate.
- **Remediation Priority**: **MEDIUM (P2)**. Salt must incorporate the `tenant_id`: `'simora-pos-' + tenant_id + '-' + pin`.

---

### 8. Global Key-Value `settings` Table
- **Location**: `schema.sql:28-34`
- **Issue**: `settings` table uses `key text primary key`.
- **Risk**: Brand settings (receipt header, store name, currency, paper width) cannot be customized per shop.
- **Remediation Priority**: **HIGH (P1)**. Change primary key to `(tenant_id, key)` or store tenant settings as JSON in the `tenants` table.

---

### 9. Static POS Installer Build Pipeline
- **Location**: `apps/pos/scripts/build-brand.mjs`
- **Issue**: The current packaging script burns branding assets into the binary during compilation via `--brand=simora`.
- **Risk**: Contradicts the approved decision: "One universal Windows POS installer (`POS.exe`) for all customers".
- **Remediation Priority**: **HIGH (P1)**. Refactor POS to load branding dynamically from local Dexie metadata post-activation.

---

### 10. Potential Stock Movement Trigger Duplication
- **Location**: `phase5_ledger.sql:52-65`
- **Issue**: `trg_update_stock_from_movement` updates `product_variants.stock` upon `stock_movements` insertion. However, some legacy code paths also call `adjust_variant_stock()`.
- **Risk**: Inconsistent inventory levels if both a direct RPC adjustment and a trigger-based movement insert occur for the same event.
- **Remediation Priority**: **MEDIUM (P2)**. Standardize inventory updates strictly through `stock_movements` ledger insertions.

---

## 3. Readiness Assessment

| Evaluation Dimension | Status | Notes |
|---|---|---|
| **Code Quality & Architecture** | **READY** | Clean React 19, Next.js 16, Vite, Dexie, and Zustand structure. Excellent separation of concerns. |
| **Offline POS Engine** | **READY** | Outbox, crash-safe cart, and idempotent sync engines are solid and production-ready. |
| **Single-Tenant Baseline** | **STABLE** | Tests (30/30) passing, builds clean, verified functioning. |
| **Multi-Tenant Readiness** | 🛑 **BLOCKED** | Database and RPCs must be restructured for tenant isolation before exposing to multiple customers. |

**Final Recommendation**: The project has an outstanding, high-quality foundation for a retail POS and dashboard. Proceed with Phase 0 and Phase 1 of the Multi-Tenant Implementation Roadmap immediately.
