# Security & Isolation Report (Phase 2 & 5)

**Parent Company:** 911 Systems  
**Product:** Simora POS & Dashboard

---

## Controls Implemented & Verified
1. **Multi-Tenant RLS Isolation**: Tenant-scoped tables enforce `tenant_id` membership via PostgreSQL Row Level Security (`tenant_members`).
2. **RBAC Server Enforcement**: `products/actions.ts`, `products/import/actions.ts`, and `branches/actions.ts` enforce `resolvePermissions(role).edit_inventory` server-side. `manage_staff` is strictly locked to `owner`.
3. **PIN Brute-Force Lockout**: `apps/pos/src/screens/LoginScreen.tsx` enforces max 5 failed Quick PIN attempts followed by a persisted 60-second lockout.
4. **Immutable Audit Trail**: `audit_logs` table (in `phase10_911_systems_enterprise.sql`) + `/admin/audit` viewer records price edits, stock adjustments, branch creation, and stock transfers.
5. **Secrets Hygiene**: `SUPABASE_SERVICE_ROLE_KEY` is strictly confined to server-side `lib/supabase/admin.ts` and never exposed to `apps/pos` or client bundles.
6. **AppData Clean Uninstall**: `electron-builder.yml` sets `deleteAppDataOnUninstall: true` and `sessionStore.signOutAccount()` wipes local Dexie/Supabase auth tokens on account switch.
