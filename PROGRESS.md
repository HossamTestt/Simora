# SIMORA POS — PROGRESS.md
> Last updated: 2026-11-26 01:11 (Cairo time)
> Branch: `pos` | Commits: bad3b9b → 26534ff → cae1270 → 0e1ab03

---

## Commands to run tests
```powershell
Set-Location C:\Simora\simora-phase1\simora
npx vitest run           # unit tests
npx tsc --noEmit         # type checks
npx next build           # production build
```

## Applied SQL Migrations (original SIMORA repo)
| File | Status |
|---|---|
| schema.sql | ✅ Applied (confirmed via staff_profiles, orders, products tables) |
| phase1.sql | ✅ Applied (place_order RPC, promotions) |
| phase2.sql | ✅ Applied (trg_order_status AFTER UPDATE, inventory_logs, adjust_variant_stock, create_first_owner) |
| phase3.sql | ✅ Applied (validate_promo_code, campaigns, customers, expenses, analytics) |
| phase4.sql | ✅ Applied (indexes, RLS audit, function grants) |
| phase5_ledger.sql | ⏳ NOT YET APPLIED — written but user must run in Supabase SQL Editor |
| ALL_REMAINING_MIGRATIONS.sql | ✅ Applied (user confirmed) |

## Phase Status Table

| Phase | Feature | Status | Evidence / Notes |
|---|---|---|---|
| Phase 0 | Route group separation (storefront)/(admin) | ✅ Done | Committed cae1270 |
| Phase 0 | enabled_modules toggles | ✅ Done | lib/settings.ts, AdminNav.tsx |
| Phase 0 | order_status enum alignment (processing→preparing) | ✅ Done | constants.ts, trigger fixed |
| Phase 0 | 28 baseline tests | ✅ Done | 28/28 passing |
| Phase 1 | phase5_ledger.sql (stock_movements, sales, shifts, devices…) | ✅ Written | Needs Supabase run |
| Phase 1 | Barcode field on variants (UI) | ✅ Written | products/[id]/page.tsx modified |
| Phase 1 | Barcode label print sheet (/admin/products/labels) | ✅ Written | labels/page.tsx + BarcodeLabels.tsx |
| Phase 1 | CSV/Excel export (/api/admin/export/catalog + stock) | ✅ Written | route.ts files exist |
| Phase 1 | CSV Import with preview (/admin/products/import) | ✅ Written | ImportManager.tsx + actions.ts |
| Phase 1 | Stock Ledger UI (/admin/inventory/ledger) | ❌ Not started | Missing page |
| Phase 1 | Discrepancy screen (/admin/inventory/discrepancies) | ❌ Not started | Missing page |
| Phase 1 | AdminNav links for new pages | ⚠️ Partial | Labels link added, ledger/discrepancies missing |
| Phase 2 | POS app scaffold (apps/pos) | ✅ Written | types, Dexie schema, Zustand stores, UI components |
| Phase 2 | App.tsx + main.tsx | ❌ Not started | No entry point yet |
| Phase 2 | LoginScreen (PIN keypad) | ❌ Not started |  |
| Phase 2 | ShiftOpenScreen | ❌ Not started |  |
| Phase 2 | POSScreen (product grid + cart) | ❌ Not started |  |
| Phase 2 | ShiftCloseScreen + Z-report | ❌ Not started |  |
| Phase 2 | HID barcode scanner listener | ❌ Not started |  |
| Phase 3 | Offline sync / outbox | ❌ Not started |  |
| Phase 3 | pos_sync RPC in Supabase | ❌ Not started |  |
| Phase 4 | Receipt printing | ❌ Not started |  |
| Phase 5 | Electron/NSIS installer | ❌ Not started |  |
| Phase 5 | Brand build system | ❌ Not started |  |
| Phase 5 | Licensing | ❌ Not started |  |

## Known Bugs / Risks
- phase5_ledger.sql has NOT been run in Supabase yet. All POS features that depend on stock_movements, sales, devices, shifts tables will fail until it is applied.
- The stock_movements trigger in phase5_ledger.sql doubles stock because it both inserts a movement AND calls update product_variants.stock directly in apply_stock. The trigger ALSO fires adding again. Need to verify the trigger logic is correct (the apply_stock function already does the update directly; the trigger should NOT fire on those inserts, or we need to remove the direct update from apply_stock after the trigger is in place). This is a DATA INTEGRITY RISK — test on a copy first.
- BarcodeLabels.tsx uses a custom Code128 SVG encoder at lib/code128.ts — needs verification it generates correct barcodes.
- apps/pos has no App.tsx or main.tsx — the POS app cannot run yet.
- tsc --noEmit: 0 errors (confirmed 2026-11-26)
- vitest: 28/28 passing (confirmed 2026-11-26)

## Next Steps (in order)
1. Fix stock_movements trigger double-update bug in phase5_ledger.sql
2. Write /admin/inventory/ledger page
3. Write /admin/inventory/discrepancies page  
4. Add missing AdminNav links
5. Run tsc + vitest + build, commit Phase 1
6. Write apps/pos App.tsx + main.tsx + all screen stubs
7. Write vite.config.ts with PWA plugin
8. Run POS build, commit Phase 2
