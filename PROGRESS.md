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
| Phase 1 | Stock Ledger UI (/admin/inventory/ledger) | ✅ Done | ledger/page.tsx |
| Phase 1 | Discrepancy screen (/admin/inventory/discrepancies) | ✅ Done | discrepancies/page.tsx |
| Phase 1 | AdminNav links for new pages | ✅ Done | Ledger + Discrepancies + Labels links added |
| Phase 2 | POS app scaffold (apps/pos) | ✅ Written | types, Dexie schema, Zustand stores, UI components |
| Phase 2 | App.tsx + main.tsx | ✅ Done | state machine: Login→ShiftOpen→POS |
| Phase 2 | LoginScreen (PIN keypad) | ✅ Done | PIN keypad, SHA-256 hash, online/offline auth stub |
| Phase 2 | ShiftOpenScreen | ✅ Done | Opening cash form |
| Phase 2 | POSScreen (product grid + cart) | ✅ Done | Search, variant grid, cart, payment modal, change calc |
| Phase 2 | ShiftCloseScreen + Z-report | ✅ Done | Cash count, variance display |
| Phase 2 | HID barcode scanner listener | ✅ Done | Global keydown buffer with 80ms inter-key timing |
| Phase 3 | Offline sync / Dexie persistence / outbox | ✅ Done | outbox.ts, catalogSync.ts, syncEngine.ts, receipt.ts, crash-safe cartStore |
| Phase 3 | pos_sync RPC & pos_catalog_snapshot in Supabase | ✅ Written | phase6_pos_sync.sql (needs Supabase run) |
| Phase 3 | 500-op 2-device offline + double-replay test | ✅ Passed | tests/offline-sync.test.ts (30/30 tests pass) |
| Phase 4 | Receipt printing (80mm/58mm, Arabic OS driver, Code128, COPY) | ✅ Done | ReceiptView.tsx, barcode.ts, wired into POSScreen |
| Phase 5 | Electron/NSIS installer & daily JSON backup IPC | ✅ Done | electron/main.cjs, preload.cjs, electron-builder.yml |
| Phase A (Demo-Ready) | Return/Exchange modal in POS (`ReturnExchangeModal.tsx`) | ✅ Done | Built + POS `tsc && vite build` clean |
| Phase A (Demo-Ready) | Discount & Manager PIN Override (`DiscountOverrideModal.tsx`) | ✅ Done | 10% cashier limit + PIN override (9999 demo) + audit |
| Phase A (Demo-Ready) | POS Devices & Staff Admin UI (`/admin/devices`) | ✅ Done | Register/toggle POS devices + staff list |
| Phase 5 | Brand build system (`--brand=<name>`) | ✅ Done | brand.json, scripts/build-brand.mjs |
| Phase 5 | Provisioning runbook (<1 hr) | ✅ Done | docs/PROVISIONING.md |
| Phase 5 | Licensing & Vendor console | ❌ Not started | Pending central license server & vendor app |
| Phase 6 | Owner "wow" layer & inventory intelligence | ❌ Not started | Pending |
| Phase 7 | Physical thermal printer & USB scanner VM tests | ⏳ Manual / Hardware | Requires physical 80mm/58mm printer, USB HID scanner, & Windows 10/11 VM |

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
