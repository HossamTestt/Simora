# SIMORA POS — PROGRESS.md
> Last updated: 2026-11-27 13:33 (Cairo time)
> Branch: `pos` | Last commit: `c522497` (fix: is_owner() enum)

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
| Phase 3 | `pos_sync` + `pos_catalog_snapshot` RPCs | ✅ Written | In phase8 SQL |
| Phase 3 | 500-op offline test | ✅ Passed | 30/30 |
| Phase 4 | Receipt printing 80mm/58mm Arabic | ✅ Done | |
| Phase 5 | Electron NSIS installer | ✅ Done | `.exe` at `apps/pos/release/` |
| Phase 5 | Brand build system | ✅ Done | `build-brand.mjs` |
| Phase A | Return/Exchange modal | ✅ Done | `ReturnExchangeModal.tsx` |
| Phase A | Discount + Manager PIN override | ✅ Done | demo PIN 9999 |
| Phase A | POS Devices admin UI `/admin/devices` | ✅ Done | |
| **Phase 8** | Device passwords (`device_pin_hash`) | ✅ Code done | SQL pending apply |
| **Phase 8** | POS Staff table (PIN-only, no email) | ✅ Code done | SQL pending apply |
| **Phase 8** | Granular permissions (8 keys) | ✅ Code done | `lib/auth/permissions.ts` |
| **Phase 8** | Shift handover audit log | ✅ Code done | `ShiftCloseScreen` updated |
| **Phase 8** | Owner-only server actions | ✅ Code done | `requireOwner()` guard |
| Phase B | Licensing system | ❌ Not started | |
| Phase B | RLS security audit | ❌ Not started | |
| Phase C | Owner analytics (dead stock, size-curve) | ❌ Not started | |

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

---

## Known Issues

| Issue | Status |
|-------|--------|
| `permission denied for pos_catalog_snapshot` | 🔧 Fixed in phase8 SQL — apply to resolve |
| `column pr.is_active does not exist` | 🔧 Fixed in phase8 SQL — apply to resolve |
| `function is_owner() does not exist` | ✅ Fixed in commit `b8171ac` |
| `invalid input value for enum staff_role: "system_admin"` | ✅ Fixed in commit `c522497` |

---

## Next Steps (in order)

1. ⚠️ **USER**: Re-run `phase8_staff_permissions_shifts.sql` in Supabase SQL Editor (after last 2 fixes)
2. ✅ Confirm POS syncs without errors
3. Rebuild `.exe`: `Set-Location C:\Simora\apps\pos; npm run build:exe`
4. Enforce permissions in POS UI:
   - `DiscountOverrideModal.tsx` → check `pos_discount_unlimited`
   - `POSScreen.tsx` → hide return btn if `pos_return = false`
5. Phase B — Licensing system
6. Phase B — RLS audit (grep Electron bundle for service-role key)
7. Phase C — Owner analytics
