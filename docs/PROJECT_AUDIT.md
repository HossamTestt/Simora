# SIMORA POS & Dashboard — Project Audit Report (Phase 0)

**Date:** 2026-12-04  
**Auditor:** 911 Systems Engineering  
**Branch:** `feat/911-systems-hardening`  
**Parent Company:** 911 Systems (*Smart Systems. Bigger Possibilities.*)

---

## 1. Executive Summary

Simora consists of two primary applications backed by a shared Supabase (PostgreSQL + Auth + Storage + RLS + RPC) backend:
1. **Web Storefront & Admin Dashboard** (`simora-phase1/simora/` — Next.js 16.4.5, React 19, TypeScript, Tailwind CSS v4, Vitest).
2. **Desktop & Offline-First POS** (`apps/pos/` — React 19, Vite 6, Zustand, Dexie/IndexedDB, Electron 45 + electron-builder NSIS).

The multi-tenant SaaS foundation (`phase9_multi_tenant_saas.sql`) and offline POS sync (`pos_catalog_snapshot`, `pos_sync`) are operational, with 30/30 baseline unit tests passing and clean builds on both apps. However, several critical data-integrity, security, UX, and commercial-readiness gaps exist and are documented below.

---

## 2. Codebase Inventory

| Area | Path | Stack / Role |
|---|---|---|
| Dashboard & Storefront | `simora-phase1/simora/app/` | Next.js App Router (`/admin/*`, `/platform/tenants`, `/shop`, `/api/*`) |
| Shared Libs & Auth | `simora-phase1/simora/lib/` | `auth/staff.ts`, `auth/tenant.ts`, `auth/permissions.ts`, `validation.ts`, `i18n.ts` |
| SQL Migrations | `simora-phase1/simora/*.sql` | `schema.sql`, `phase1.sql`–`phase9_multi_tenant_saas.sql`, `phase9_never_block_sale.sql` |
| Unit Tests | `simora-phase1/simora/tests/` | 7 Vitest suites (30 tests) |
| POS Application | `apps/pos/src/` | Offline-first SPA (`App.tsx`, `POSScreen.tsx`, `LoginScreen.tsx`, `lib/sync/*`, `lib/db/schema.ts`) |
| Electron Shell | `apps/pos/electron/` | `main.cjs`, `preload.cjs` (silent print, daily JSON backups) |

---

## 3. Critical Findings & Gaps

### A. Data Integrity & Product Pipeline (Phase 1)
1. **Import bypasses Stock Ledger** (`app/admin/(authenticated)/products/import/actions.ts`):
   - `importProductsAction` writes `stock: row.stock ?? 0` directly to `product_variants`, bypassing `stock_movements`.
   - Sequential per-row DB calls inside a `for` loop — will time out or degrade on 1,000–10,000 rows.
   - `importProductsAction` does not bind `tenant_id` on `products` / `product_variants` upserts.
   - Missing: XLSX/XLS/CSV unified parser with Arabic digit normalization, scientific-notation barcode rejection, dry-run preview, batch import history, safe compensating undo, and rejected-rows CSV export.
2. **SKU & Barcode Generation** (`app/admin/(authenticated)/products/actions.ts`):
   - Uses `${slug}-STD` instead of deterministic `CATEGORY2-STYLE4-COLOR3-SIZE`.
   - No database-side atomic counters for style numbers or internal EAN-13 barcodes with check-digit calculation.
   - No SKU/barcode locking after first sale or label print.
3. **Product Images**:
   - Missing browser-side WebP compression (max 1600px) + thumbnail generation, max 8 images enforcement, drag-to-reorder, bulk image import by style code, and orphan cleanup report.
4. **Label Printing** (`app/admin/(authenticated)/products/labels/`):
   - Needs 50x30mm, 40x25mm, and A4 3x8 templates, live preview, EAN-13 barcode rendering, print history, and single-label reprint.

### B. Security, RBAC & Auditability (Phase 2)
1. **Granular Permission Enforcement**:
   - `requireStaff()` verifies authentication and tenant membership, but several server actions (`products`, `import`, `inventory`, `orders`, `expenses`) do not enforce granular `PermissionKey` checks (`edit_inventory`, `view_revenue`, `manage_devices`, `manage_staff`).
2. **PIN Security**:
   - Local POS Quick PIN lacks attempt-rate limiting and temporary lockout.
   - Cashiers should not see `cost_price` or `pin_hash` in POS catalog/session payloads.
3. **Audit Log**:
   - No unified `audit_logs` table recording who changed prices, stock, discounts, permissions, or device status and when.
4. **Device Revocation**:
   - Disabled/revoked devices (`licenses.status = 'revoked'` or `'suspended'`) must be blocked from selling on next sync.

### C. POS & Dashboard UI/UX + Branding (Phases 3, 4, 7)
1. **911 Systems Parent Identity**:
   - Currently lacks 911 Systems logo/wordmark system (horizontal, compact, icon-only, dark/light/mono), `#0A0A0A` / `#151515` / `#D4AF37` / `#F2D675` / `#1677FF` design tokens, and `© 2026 911 Systems. All rights reserved.` metadata.
2. **POS UX**:
   - Needs keyboard shortcut guide, per-line discount + undo remove item, cash quick-amount keypad in payment modal, pending/failed sales diagnostic view, virtualized/debounced product grid for 5,000+ variants, and print retry/PDF fallback.
3. **Dashboard UX**:
   - Needs low-stock alerts, pending sync / device health alerts, stock discrepancy alerts, variant matrix editor, quick inline stock/price edits, and unsaved-changes warnings.

### D. Multi-Branch & Commercial SaaS Readiness (Phases 5 & 6)
1. **Branches**:
   - `branches` table / branch-level inventory & inter-branch stock transfers (`stock_transfers`) are not yet implemented as full foundational entities.
2. **Receiving & Stocktaking**:
   - Stock receiving workflow (with label print defaults) and barcode-based stocktaking sessions need end-to-end support.

---

## 4. Risk Register

| Risk | Severity | Mitigation |
|---|---|---|
| Modifying live production Supabase data during dev/test | Critical | Never run destructive tests against prod; create idempotent additive migrations with rollback notes |
| Stock ledger divergence if direct `stock` updates remain | High | Enforce append-only `stock_movements` for all imports, sales, returns, transfers, and adjustments |
| Breaking offline POS during UI/sync upgrades | High | Keep Dexie schema backward-compatible (`version()` upgrades) and test offline queue + sync |
| Cross-tenant data leakage | Critical | Enforce `tenant_id` + RLS at DB layer + Zod validation on all server actions |
