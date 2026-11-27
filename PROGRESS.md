# SIMORA POS — PROGRESS.md
> Last updated: 2026-11-27 16:28 (Cairo time)
> Branch: `pos` | Last commit: `d1eef5f` (feat: phase10 universal POS activation)

---

## Commands to run tests
```powershell
Set-Location C:\Simora\simora-phase1\simora
npx vitest run           # unit tests (30/30 ✅)
npx tsc --noEmit         # Next.js type checks (0 errors ✅)
npx next build           # production build

Set-Location C:\Simora\apps\pos
npx tsc --noEmit         # POS type checks (0 errors ✅)
npm run build:exe        # Rebuild Universal Windows POS Installer
```

---

## SQL Migrations Status (Supabase)

| File | Status |
|------|--------|
| `schema.sql` | ✅ Applied |
| `phase1.sql` → `phase4.sql` | ✅ Applied |
| `ALL_REMAINING_MIGRATIONS.sql` (phases 1–6 unified) | ✅ Applied |
| `phase7_pos_repair.sql` | ✅ Applied |
| `phase8_staff_permissions_shifts.sql` | ✅ Applied (2026-11-27) |
| `phase9_prereq.sql` | ✅ Applied (2026-11-27) |
| `phase9_multi_tenant_saas.sql` | ✅ Applied (2026-11-27) |

---

## Phase Status Table

| Phase | Feature | Status | Notes |
|-------|---------|--------|-------|
| Phase 0 | Route group separation | ✅ Done | `cae1270` |
| Phase 0 | enabled_modules toggles | ✅ Done | `lib/settings.ts` |
| Phase 0 | 28 baseline tests | ✅ Done | 28/28 |
| Phase 1 | Stock Ledger UI `/admin/inventory/ledger` | ✅ Done | |
| Phase 1 | Discrepancy screen | ✅ Done | |
| Phase 1 | Barcode labels + CSV import/export | ✅ Done | |
| Phase 2 | POS app scaffold `apps/pos` | ✅ Done | Vite + Dexie + Zustand |
| Phase 2 | LoginScreen (PIN keypad + SHA-256) | ✅ Done | Hardened (no demo PINs in prod) |
| Phase 2 | ShiftOpenScreen | ✅ Done | |
| Phase 2 | POSScreen (product grid + cart + payment) | ✅ Done | |
| Phase 2 | ShiftCloseScreen + Z-report | ✅ Done | |
| Phase 2 | HID barcode scanner listener | ✅ Done | |
| Phase 3 | Offline sync / Dexie outbox | ✅ Done | |
| Phase 3 | `pos_sync` + `pos_catalog_snapshot` RPCs | ✅ Done | Hardened in phase9 SQL (tenant isolation) |
| Phase 3 | 500-op offline test | ✅ Passed | 30/30 |
| Phase 4 | Receipt printing 80mm/58mm Arabic | ✅ Done | |
| Phase 5 | Electron NSIS installer | ✅ Done | Universal `.exe` built at `apps/pos/release/` |
| Phase 5 | Brand build system | ✅ Done | `build-brand.mjs` |
| Phase A | Return/Exchange modal | ✅ Done | `ReturnExchangeModal.tsx` |
| Phase A | Discount + Manager PIN override | ✅ Done | Enforced via POS permissions |
| Phase A | POS Devices admin UI `/admin/devices` | ✅ Done | Includes activation code generation |
| **Phase 8** | Device passwords (`device_pin_hash`) | ✅ Done | Applied in Supabase |
| **Phase 8** | POS Staff table (PIN-only, no email) | ✅ Done | Applied in Supabase |
| **Phase 8** | Granular permissions (8 keys + POS UI) | ✅ Done | `permissions.ts`, `POSScreen.tsx` |
| **Phase 8** | Shift handover audit log | ✅ Done | `ShiftCloseScreen` + `/admin/devices` |
| **Phase 8** | Owner-only server actions | ✅ Done | `requireOwner()` guard |
| **Phase 9** | Multi-tenant platform tables | ✅ Done | `tenants`, `tenant_members`, `licenses`, `subscription_plans` |
| **Phase 9** | Tenant #1 seeded (Simora flagship) | ✅ Done | UUID `e0000000-0000-4000-8000-000000000001` |
| **Phase 9** | `tenant_id` column on all 29 business tables | ✅ Done | Backfilled to Tenant #1 |
| **Phase 9** | Tenant-scoped security helpers | ✅ Done | `is_tenant_member()`, `is_tenant_admin()`, `is_tenant_owner()`, `is_platform_admin()` |
| **Phase 9** | Tenant-isolated RLS policies | ✅ Done | Replaced global `is_staff()` / `pub_*` policies |
| **Phase 9** | Hardened `pos_catalog_snapshot` | ✅ Done | Strict `tenant_id` filtering |
| **Phase 9** | Hardened `pos_sync` | ✅ Done | Strict `tenant_id` filtering |
| **Phase 9** | `activate_pos_device` RPC | ✅ Done | Activation code → device binding |
| **Phase 9** | `validate_pos_license` RPC | ✅ Done | Offline grace check |
| **Phase 9** | Platform Admin portal `/platform/tenants` | ✅ Done | Create/manage tenants + licenses |
| **Phase 9** | License management in `/admin/devices` | ✅ Done | Generate + revoke activation codes |
| **Phase 9** | `lib/auth/tenant.ts` + updated `staff.ts` | ✅ Done | Tenant context resolution |
| **Phase 10** | POS Universal Activation Screen | ✅ Done | `DeviceActivationScreen.tsx` with hardware fingerprinting |
| **Phase 10** | State machine integration in `App.tsx` | ✅ Done | `checking` → `activation` → `login` → `shift_open` → `pos` |
| **Phase 10** | POS catalog sync tenant isolation | ✅ Done | Passes `p_tenant_id` to `pos_catalog_snapshot` |
| **Phase 10** | POS outbox sync tenant isolation | ✅ Done | Passes `p_tenant_id` to `pos_sync` |
| **Phase 10** | Remove demo PINs `0000`/`9999` | ✅ Done | Clean production PIN security |
| **Phase 10** | Universal Installer `.exe` built | ✅ Done | `C:\Simora\apps\pos\release\SIMORA POS-Setup-0.1.0.exe` |

---

## Git Commits (branch: `pos`)

| Commit | Description |
|--------|-------------|
| `cae1270` | Phase 0: Route group separation |
| `999b567` | Phase 1+2: Stock Ledger UI + POS scaffold |
| `84b0075` | Phase 3: Offline sync + outbox |
| `ff0b3a7` | Phase 4: Thermal receipt printing |
| `241e54e` | Phase 5: Electron NSIS installer |
| `58cc10a` | Phase A: Return/Exchange, Discount Override, Devices Admin |
| `61ac435` | **feat(phase8): device passwords, pos_staff, permissions, shift handover** |
| `b8171ac` | fix(phase8): add is_staff() + is_owner() before RLS |
| `c522497` | fix(phase8): is_owner() use role='owner' only (enum fix) |
| `98cbf16` | feat(phase8): permissions enforcement in POS UI |
| `cd4379d` | **feat(phase9): multi-tenant SaaS - tenants, licenses, platform admin portal, hardened RPCs** |
| `c4f297e` | docs: update PROGRESS.md - phase9 complete, phase10 next steps |
| `d1eef5f` | **feat(phase10): universal POS activation, tenant-scoped sync & hardened login** |

---

## Universal POS Architecture & Activation Flow

```
1. Super Admin (/platform/tenants) or Tenant Admin (/admin/devices):
   Generates License Activation Code: SIMORA-XXXX-YYYY-ZZZZ

2. Client launches Universal SIMORA POS.exe:
   App.tsx checks Dexie metadata `activation_state`
   ├── Found (tenant_id, device_id) -> Moves directly to Login Screen
   └── Not Found -> Displays DeviceActivationScreen

3. DeviceActivationScreen:
   User enters:
   - Activation Code: SIMORA-XXXX-YYYY-ZZZZ
   - Device Name (e.g. كاشير 1)
   Hardware fingerprint generated automatically (Electron/persistent ID)
   Calls RPC: `activate_pos_device(p_activation_code, p_hardware_fingerprint, p_device_name)`
   On success:
   - Saves activation_state (tenant_id, device_id, tenant_slug, etc.) in Dexie
   - Moves to LoginScreen

4. Operating Cycle:
   - Catalog Sync: sends `p_tenant_id` to `pos_catalog_snapshot`
   - Sales/Shifts Sync: sends `p_tenant_id` to `pos_sync`
   - Complete multi-tenant isolation at Postgres RLS + RPC level
```
