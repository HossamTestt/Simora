# SIMORA POS — PROGRESS.md
> Last updated: 2026-11-27 16:17 (Cairo time)
> Branch: `pos` | Last commit: `cd4379d` (feat: phase9 multi-tenant SaaS)

---

## Commands to run tests
```powershell
Set-Location C:\Simora\simora-phase1\simora
npx vitest run           # unit tests (30/30 ✅)
npx tsc --noEmit         # type checks (0 errors ✅)
npx next build           # production build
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
| Phase 2 | LoginScreen (PIN keypad + SHA-256) | ✅ Done | |
| Phase 2 | ShiftOpenScreen | ✅ Done | |
| Phase 2 | POSScreen (product grid + cart + payment) | ✅ Done | |
| Phase 2 | ShiftCloseScreen + Z-report | ✅ Done | |
| Phase 2 | HID barcode scanner listener | ✅ Done | |
| Phase 3 | Offline sync / Dexie outbox | ✅ Done | |
| Phase 3 | `pos_sync` + `pos_catalog_snapshot` RPCs | ✅ Done | Hardened in phase9 SQL |
| Phase 3 | 500-op offline test | ✅ Passed | 30/30 |
| Phase 4 | Receipt printing 80mm/58mm Arabic | ✅ Done | |
| Phase 5 | Electron NSIS installer | ✅ Done | `.exe` at `apps/pos/release/` |
| Phase 5 | Brand build system | ✅ Done | `build-brand.mjs` |
| Phase A | Return/Exchange modal | ✅ Done | `ReturnExchangeModal.tsx` |
| Phase A | Discount + Manager PIN override | ✅ Done | demo PIN 9999 |
| Phase A | POS Devices admin UI `/admin/devices` | ✅ Done | |
| **Phase 8** | Device passwords (`device_pin_hash`) | ✅ Done | Applied in Supabase |
| **Phase 8** | POS Staff table (PIN-only, no email) | ✅ Done | Applied in Supabase |
| **Phase 8** | Granular permissions (8 keys + POS UI) | ✅ Done | `permissions.ts`, `POSScreen.tsx` |
| **Phase 8** | Shift handover audit log | ✅ Done | `ShiftCloseScreen` + `/admin/devices` |
| **Phase 8** | Owner-only server actions | ✅ Done | `requireOwner()` guard |
| **Phase 9** | Multi-tenant platform tables | ✅ Done | `tenants`, `tenant_members`, `licenses`, `subscription_plans` |
| **Phase 9** | Tenant #1 seeded (Simora flagship) | ✅ Done | UUID `e0000000-0000-4000-8000-000000000001` |
| **Phase 9** | `tenant_id` column on all 29 business tables | ✅ Done | Backfilled to Tenant #1 |
| **Phase 9** | Tenant-scoped security helpers | ✅ Done | `is_tenant_member()`, `is_tenant_admin()`, `is_tenant_owner()`, `is_platform_admin()` |
| **Phase 9** | Tenant-isolated RLS policies | ✅ Done | Replaces global `is_staff()` / `pub_*` policies |
| **Phase 9** | Hardened `pos_catalog_snapshot` | ✅ Done | Strict `tenant_id` filtering |
| **Phase 9** | Hardened `pos_sync` | ✅ Done | Strict `tenant_id` filtering |
| **Phase 9** | `activate_pos_device` RPC | ✅ Done | Activation code → device binding |
| **Phase 9** | `validate_pos_license` RPC | ✅ Done | Offline grace check |
| **Phase 9** | Platform Admin portal `/platform/tenants` | ✅ Done | Create/manage tenants + licenses |
| **Phase 9** | License management in `/admin/devices` | ✅ Done | Generate + revoke activation codes |
| **Phase 9** | `lib/auth/tenant.ts` + updated `staff.ts` | ✅ Done | Tenant context resolution |
| **Phase 9** | TypeScript: 0 errors | ✅ Done | `npx tsc --noEmit` |
| **Phase 9** | Tests: 30/30 | ✅ Done | `npx vitest run` |
| **Phase 10** | POS Universal Activation Screen | ❌ Not started | `DeviceActivationScreen.tsx` |
| **Phase 10** | POS: pass `tenant_id` to `pos_catalog_snapshot` | ❌ Not started | `catalogSync.ts` |
| **Phase 10** | POS: pass `tenant_id` to `pos_sync` | ❌ Not started | `syncEngine.ts` |
| **Phase 10** | POS: remove demo PINs `0000`/`9999` | ❌ Not started | `LoginScreen.tsx` |
| **Phase 10** | Rebuild `.exe` with activation flow | ❌ Not started | |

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
| `e9a1df0` | Fix: createClient crash |
| `9b2f0d4` | Fix: sync flashing loop, DB connect modal |
| `7d96f90` | Fix: sync real catalog, manager PIN 9999 |
| `793a536` | Fix: staff auth before RPC calls |
| `4be9889` | Fix: products.status = 'active' |
| `a6665a2` | Build: electron-builder NSIS config |
| `61ac435` | **feat(phase8): device passwords, pos_staff, permissions, shift handover** |
| `b8171ac` | fix(phase8): add is_staff() + is_owner() before RLS |
| `c522497` | fix(phase8): is_owner() use role='owner' only (enum fix) |
| `98cbf16` | feat(phase8): permissions enforcement in POS UI |
| `cd4379d` | **feat(phase9): multi-tenant SaaS - tenants, licenses, platform admin portal, hardened RPCs** |

---

## Known Issues

| Issue | Status |
|-------|--------|
| `permission denied for pos_catalog_snapshot` | ✅ Fixed in phase8 SQL |
| `column pr.is_active does not exist` | ✅ Fixed in phase8 SQL |
| `function is_owner() does not exist` | ✅ Fixed in commit `b8171ac` + phase9_prereq.sql |
| `invalid input value for enum staff_role: "system_admin"` | ✅ Fixed in commit `c522497` |
| `column sp.is_active does not exist` in prereq | ✅ Fixed — staff_profiles has no is_active column |

---

## Architecture (Phase 9 — Multi-Tenant SaaS)

```
Platform (Super Admin)
  └── /platform/tenants  →  platform_admins only
        ├── Create tenant  →  tenants + tenant_members + tenant_subscriptions + settings seed
        ├── Generate license  →  licenses (activation_code SIMORA-XXXX-YYYY-ZZZZ)
        └── Revoke license

Tenant (Shop Owner)
  └── /admin/devices  →  Manage POS devices + activation codes
        └── License section: generate code → give to POS installer

POS Device (Universal)
  └── Activation screen (Phase 10)  →  activate_pos_device(code, fingerprint, name)
        └── On success: store tenant_id in Dexie → all RPCs use tenant_id
```

**Tenant #1 (Flagship):**
- ID: `e0000000-0000-4000-8000-000000000001`
- Slug: `simora`
- Plan: `business`

---

## Next Steps — Phase 10: Universal POS Activation

1. **`DeviceActivationScreen.tsx`** — input box for 16-char code, calls `activate_pos_device` RPC
2. **`App.tsx`** state machine — add `'activation'` state before `'login'`
3. **`catalogSync.ts`** — pass `p_tenant_id` to `pos_catalog_snapshot`
4. **`syncEngine.ts`** — pass `p_tenant_id` to `pos_sync`
5. **`LoginScreen.tsx`** — remove demo PINs `0000`/`9999`
6. **Dexie metadata** — store `activation_state` with `tenant_id`, `device_id`
7. **Rebuild `.exe`** — `npm run build:exe` in `C:\Simora\apps\pos`
8. **Verify** new tenant flow end-to-end: create tenant → generate license → activate POS
