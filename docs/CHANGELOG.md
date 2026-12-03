# Changelog — 911 Systems | Simora POS & Dashboard

## [feat/911-systems-hardening] — 2026-12-04
### Added
- **911 Systems Brand Identity**: `Brand911Logo` SVG system (horizontal, compact, icon-only, dark/light/mono), `#0A0A0A` / `#151515` / `#D4AF37` / `#1677FF` theme tokens, and Electron/NSIS publisher metadata (`© 2026 911 Systems. All rights reserved.`).
- **Phase 1 Data Integrity & Product Pipeline**:
  - `phase10_911_systems_enterprise.sql`: atomic `next_style_code`, `next_ean13_barcode`, `import_batches`, `label_print_history`, `audit_logs`, `branches`, `branch_inventory`, `stock_transfers`, `stocktake_sessions`.
  - `lib/ean13.ts`, `lib/sku.ts`, `lib/import-parser.ts`, `lib/image-optimizer.ts`.
  - Upgraded `/admin/products/import` with XLSX/XLS/CSV, Arabic digit normalization, scientific-notation barcode rejection, dry-run preview, batching up to 10,000 rows, rejected CSV export, and compensating undo.
  - Upgraded `/admin/products/labels` with 50×30mm, 40×25mm, and A4 3×8 templates, EAN-13 SVG rendering, and single-label reprint.
- **Phase 2 Security & Audit**: `lib/audit.ts`, `/admin/audit` viewer, server-side `edit_inventory` guards, POS Quick PIN 5-attempt lockout.
- **Phase 3 POS UX**: Search debounce, 120-card grid slice, `F2`/`F4`/`F8` shortcuts, undo remove item toast, pending/failed outbox diagnostics modal, About 911 Systems modal.
- **Phase 5 Multi-Branch**: `/admin/branches` management and inter-branch stock transfers via append-only ledger.
- **Phase 8 QA**: Added `tests/product-pipeline.test.ts` (36/36 tests passing).
