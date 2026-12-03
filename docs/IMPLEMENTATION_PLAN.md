# SIMORA POS & Dashboard — Implementation Plan (Phases 0–9)

**Parent Company:** 911 Systems  
**Product:** Simora POS & Dashboard  
**Working Branch:** `feat/911-systems-hardening`

---

## Phase Schedule & Deliverables

| Phase | Scope | Key Deliverables |
|---|---|---|
| **Phase 0** | Full Audit & Baseline | `PROJECT_AUDIT.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `BASELINE_TEST_REPORT.md` |
| **Phase 1** | Data Integrity & Product Pipeline | XLSX/XLS/CSV import engine (Arabic digits, dry-run, batching, undo, rejected CSV), append-only ledger enforcement, WebP image compression/reorder/bulk, atomic `CATEGORY2-STYLE4-COLOR3-SIZE` SKU & EAN-13 barcode generator, 50x30 / 40x25 / A4 3x8 label printing |
| **Phase 2** | Security, RBAC & Audit Log | Zod validation on server actions, permission guards (`hasPermission`), PIN lockout protection, hide cost/pin_hash from cashiers, `audit_logs` table & UI, disabled device enforcement |
| **Phase 3** | POS UI/UX Redesign | 911 Systems Black+Gold theme, bundled fonts/icons, scan-always-focused, undo remove, per-line discount, quick cash keypad, shortcuts guide, pending/failed sales viewer, search debounce & grid performance |
| **Phase 4** | Dashboard UI/UX Redesign | 911 Systems design tokens & logo system, alert center (low stock, discrepancies, pending sync, device health), quick inline stock/price edit, variant matrix editor, 768px/mobile polish |
| **Phase 5** | Multi-Branch & Tenant Readiness | `branches`, `branch_inventory`, `stock_transfers` workflow, branch-scoped shifts/reports, strict tenant isolation tests |
| **Phase 6** | Additional Business Features | Demo reset/seed helper, Receiving workflow, Barcode Stocktaking, Z-Report enhancements, Health & Sync monitoring, QR digital receipt |
| **Phase 7** | Branding & Metadata | `911 Systems` SVG logo system, Electron `package.json` & `electron-builder.yml` metadata, About modal, copyright footer |
| **Phase 8** | Automated QA & Testing | Unit + integration + RLS + SKU/barcode concurrency + import/ledger tests |
| **Phase 9** | Delivery & Docs | `TEST_REPORT.md`, `IMPORT_GUIDE_AR.md`, `USER_GUIDE_AR.md`, `SECURITY_REPORT.md`, `DEPLOYMENT_GUIDE.md`, `ROLLBACK_GUIDE.md`, `CHANGELOG.md` |
