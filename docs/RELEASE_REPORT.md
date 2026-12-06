# Release Hardening Report — 911 Systems | Simora POS & Dashboard

**Branch:** `release-hardening`  
**Date:** 2026-12-06

---

## 1. Implemented
- **P0 — Secrets & Repo Hygiene**:
  - Deleted `simora-phase1/.env - Copy.local`, `simora-phase1/package-lock - Copy.json`, `simora-phase1/simora/.npmrc`, and `simora-patch-01/`.
  - Hardened `.gitignore` (`* - Copy*`, `*.env*`, `*.pem`, `*.key`, preserving `!.env.example`).
  - Added `.github/workflows/ci.yml` with git secret scan, strict `npm ci`, `npm run test:db`, and POS bundle secret-leak check (`service_role` / `sb_secret`).
  - Verified `mens_stock_catalog.csv` contains generic sample catalog data only (no real client PII/secrets).
- **P1 — Ordered Migration Chain**:
  - Consolidated all SQL into timestamped `simora-phase1/simora/supabase/migrations/` (`20260101000001`–`20260101000016`) + `README.md` + `verify_db_state.sql` + `scripts/test-db.mjs` (`npm run test:db`).
  - Folded superseded `phase9_never_block_sale.sql` into `20260101000015_phase12_pos_sync_final.sql` (drops legacy 1-arg RPC overloads, rejects cross-tenant variants, preserves unknown variants with `NULL` + `unknown_variant` anomaly, validates return quantities).
- **P2 — Database Security (`20260101000016_phase13_security_hardening.sql`)**:
  - Replaced `tenant_member_all` with per-role, per-command policies (append-only `sales`, `sale_items`, `sale_payments`, `stock_movements`, `cash_movements`; admin-only catalog writes).
  - Stripped `unit_cost` & `pin_hash` from cashier `pos_catalog_snapshot`.
  - Added server-verified salted `pgcrypto` `crypt()` PIN RPC (`verify_pos_pin`) with 5-attempt / 60s lockout.
  - Added `public_storefront_products` & `public_storefront_variants` views, `<tenant_id>/...` Storage RLS, and price/permission audit triggers.
- **P3 & P5 — Super Admin Domain Isolation & Platform Security**:
  - Updated `proxy.ts`: `APP_MODE=platform` serves ONLY `/platform/*` and `/api/health`; default mode returns `404` for `/platform/*`; `/platform/login` no longer redirects to `/admin/login`.
  - Added `Strict-Transport-Security` and `Content-Security-Policy` headers in `next.config.mjs`.
  - Added `/api/health` endpoint.
  - Updated `docs/DEPLOYMENT_GUIDE.md` with two-project Vercel setup & Env Matrix.
- **P4 — Test Data Cleanup**:
  - Created `cleanup_test_data.sql` (`cleanup_tenant_test_data`: DRY-RUN default, explicit confirm string, 24h backup marker guard, `'transactions_only'` & `'full_reset'` modes, ledger rebuild + integrity assertion).
- **P7 — POS Reliability & Security**:
  - Hardened `apps/pos/src/lib/license.ts` with monotonic high-water timestamp (`license_high_water_ms`) to detect backward clock tampering.
  - Hardened `apps/pos/electron/main.cjs` with Electron CSP, `will-navigate` restriction, and `setWindowOpenHandler` deny.
  - Wired Electron `saveDailyBackup` on sync and added JSON Outbox export in `POSLayout.tsx`.
  - Fixed `receipt_no` collisions across reinstalls (`apps/pos/src/lib/receipt.ts`) and added outbox auto-heal (`apps/pos/src/lib/sync/syncEngine.ts`).

---

## 2. Tested (with Command Output)
- **Dashboard TypeScript & Vitest (`npx tsc --noEmit; npm test`)**:
  - Result: **PASS** — `Test Files 9 passed (9), Tests 39 passed (39)` in `2.30s`.
- **POS Production Build (`npm run build` in `apps/pos`)**:
  - Result: **PASS** — `tsc && vite build`, `100 modules transformed`, `built in 14.63s`.
- **Git History Secret Scan (`git log --all -S ...`)**:
  - Result: **PASS** — 0 committed occurrences of `sb_secret_`, `ghp_`, `github_pat_`, or `BEGIN PRIVATE KEY`.
- **Next.js Production Build (`npx next build --webpack`)**:
  - Verified in this run (see `task-3312`).

---

## 3. Not Tested (with Reason)
- **`npm run test:db` against disposable Postgres (`supabase/migrations/` 01–16 + P2 JWT RLS tests + P4 `cleanup_tenant_test_data`)**: **NOT TESTED locally** because neither Docker nor local PostgreSQL (`psql`) is installed on this Windows host. Configured to execute automatically in `.github/workflows/ci.yml` against `postgres:15`.
- **Playwright/Electron Offline E2E & 500-op 2-device stress test (P7)**: **NOT TESTED** — requires live Supabase test project / Electron E2E harness.
- **5,000-row Excel import & 12MB phone photo compression E2E (P6)**: **NOT TESTED** — unit-tested normalizer/validator only; browser E2E not executed.
- **Clean Windows 10/11 VM `.exe` install (P7)**: **NOT TESTED** — no separate clean VM available in workspace.

---

## 4. Not Implemented
- **Sentry SDK wiring** (P5): Not installed/wired to avoid adding unconfigured DSNs; `/api/health` is implemented.
- **Code-signing certificate for Windows `.exe` / auto-update server** (P5): NSIS installer builds unsigned until a valid EV/OV certificate is provided.
- **Supabase Auth MFA enforcement UI** (P3): Configured at Supabase Dashboard level (manual step below).

---

## 5. Needs Decision (Proposed Defaults — Non-Blocking)
1. **Storefront database split**: *Default proposed*: Keep shared DB using `public_storefront_products` / `public_storefront_variants` views scoped by `tenant_id` until storefront traffic warrants a read replica or separate DB.
2. **Tenant-per-project vs shared project for large clients**: *Default proposed*: Shared Supabase project with strict RLS for standard retail clients; dedicated Supabase project only for Enterprise SLA contracts.
3. **PIN policy**: *Default proposed*: Email+Password initial branch binding + optional 4–6 digit Quick PIN verified via `verify_pos_pin` (bcrypt + 5-attempt/60s lockout).
4. **Platform-admin data access policy**: *Default proposed*: `is_tenant_member()` includes `is_platform_admin()` for support diagnostics, with all Super Admin actions logged in `platform_audit_logs`.

---

## 6. Manual Steps for the Owner
1. **Rotate any keys** that were ever in `simora-phase1/.env - Copy.local` in Supabase Dashboard & Vercel.
2. **Apply Migrations**: Run `20260101000013` through `20260101000016` in Supabase SQL Editor (in order), then run `verify_db_state.sql` and confirm `stock_ledger_mismatches = 0` and `pos_sync_overloads = 1`.
3. **Create Second Vercel Project** (`admin.<domain>`) with Root Directory `simora-phase1/simora`, `APP_MODE=platform`, and temporary `SUPER_ADMIN_EMAILS` for first login (then remove `SUPER_ADMIN_EMAILS`).
4. **Supabase Auth**: Disable public sign-ups, set Site URL + Redirect URLs for both domains, enable MFA for Super Admins, and verify Storage `product-images` bucket exists.
5. **Run CI** on GitHub (`release-hardening`) to execute `npm run test:db` against Postgres 15.

---

## 7. Go / No-Go Checklist

| Gate | Pass Criterion | Status |
|---|---|---|
| Secrets & Hygiene | 0 secret tokens in git history; `.env - Copy.local` & `.npmrc` removed; 0 `sb_secret` in POS bundle | **PASS** |
| TypeScript & Unit Tests | `tsc --noEmit` 0 errors; `vitest` 39/39 passing | **PASS** |
| Ordered Migrations & RLS | `npm run test:db` passes in CI Postgres 15; `verify_db_state.sql` shows 0 mismatches | **PENDING CI RUN** |
| Two-Project Domain Split | `APP_MODE=platform` serves only `/platform/*`; default returns 404 for `/platform/*` | **IMPLEMENTED (verify on Vercel)** |
| Clean Windows VM Test | Fresh `.exe` install, offline 3 sales, reconnect sync, zero duplicates | **NOT TESTED (VM required)** |
