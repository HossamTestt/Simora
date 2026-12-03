# Deployment & Rollback Guide — 911 Systems | Simora

## 1. Database Migration Order
1. Ensure `phase1.sql` through `phase9_multi_tenant_saas.sql` are applied.
2. Apply `simora-phase1/simora/phase10_911_systems_enterprise.sql` in Supabase SQL Editor.

## 2. Dashboard Deployment (Vercel)
- Repository: `HossamTestt/Simora`
- Root Directory: `simora-phase1/simora`
- Required Environment Variables:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`

## 3. POS Windows Installer Build
```powershell
Set-Location C:\Simora\apps\pos
npm run build:exe
```
Output: `C:\Simora\apps\pos\release\SIMORA POS-Setup-0.1.0.exe`

---

## 4. Rollback Guide (`ROLLBACK_GUIDE.md` summary)
- **Application Rollback**: Redeploy previous commit from Vercel Deployments or `git checkout main`.
- **Database Rollback**: `phase10_911_systems_enterprise.sql` is purely additive. Drop the new Phase 10 tables (`stocktake_items`, `stocktake_sessions`, `stock_transfer_items`, `stock_transfers`, `branch_inventory`, `branches`, `audit_logs`, `label_print_history`, `import_batches`, `tenant_counters`) and helper functions without affecting existing orders, sales, or stock movements.
- **Import Rollback**: Use the built-in **تراجع آمن (Safe Undo)** button in `/admin/products/import` to emit compensating `import_undo` stock movements.
