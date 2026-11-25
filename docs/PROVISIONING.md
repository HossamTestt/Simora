# SIMORA POS — White-Label Provisioning Runbook (Under 1 Hour)

## 1. Create Brand Instance (Supabase)
1. Create a new Supabase project for the brand/shop.
2. Open **SQL Editor** and run migrations in exact order:
   1. `schema.sql`
   2. `phase1.sql`
   3. `phase2.sql`
   4. `phase3.sql`
   5. `phase4.sql`
   6. `phase5_ledger.sql` (append-only stock ledger, sales, shifts, devices)
   7. `phase6_pos_sync.sql` (idempotent `pos_sync` & `pos_catalog_snapshot` RPCs)
3. Create the Owner account in **Authentication -> Users**, copy the UUID, and run:
   ```sql
   INSERT INTO staff_profiles (user_id, full_name, role)
   VALUES ('<USER_UUID>', 'Owner Name', 'owner')
   ON CONFLICT (user_id) DO UPDATE SET role = 'owner';
   ```
4. Register the physical POS device:
   ```sql
   INSERT INTO devices (id, name, prefix)
   VALUES ('POS-01', 'Main Cashier', 'P1')
   ON CONFLICT (id) DO NOTHING;
   ```

## 2. Configure Brand & Build Windows Installer
1. Create `apps/pos/brands/<brand>.json` following `apps/pos/brand.json`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `apps/pos/.env.production` (NEVER include `SUPABASE_SERVICE_ROLE_KEY`).
3. Run:
   ```powershell
   Set-Location C:\Simora\apps\pos
   npm install
   node scripts/build-brand.mjs --brand=<brand>
   ```
4. The NSIS installer (`<Brand> POS-Setup-<version>.exe`) is generated in `apps/pos/release/`.

## 3. Windows SmartScreen Notice
- Unsigned `.exe` installers trigger Windows SmartScreen ("Windows protected your PC").
- For production distribution, sign the installer using an EV or standard Code Signing Certificate (`CSC_LINK` + `CSC_KEY_PASSWORD` environment variables before running `electron-builder`).

## 4. Security Checklist
- Verify `SUPABASE_SERVICE_ROLE_KEY` does not appear anywhere in `apps/pos/dist` or `apps/pos/release`.
- Every table has RLS enabled and restricted via `is_staff()` / `is_admin()`.
- Daily local JSON backups are automatically saved to `Documents/<Brand>POS-Backups/backup-YYYY-MM-DD.json`.
