# Simora Ordered Database Migrations (`supabase/migrations/`)

Apply these migrations strictly in numerical timestamp order:

1. `20260101000001_schema.sql` — Core e-commerce tables (`categories`, `products`, `product_variants`, `orders`, `settings`).
2. `20260101000002_phase1.sql` – `20260101000005_phase4.sql` — Storefront, promos, reviews, and shipping zones.
3. `20260101000006_phase5_ledger.sql` — Append-only `stock_movements` ledger & trigger.
4. `20260101000007_phase6_pos_sync.sql` — Initial POS sales, shifts, returns, and sync tables.
5. `20260101000008_phase7_pos_repair.sql` — POS sync repair & anomalies.
6. `20260101000009_phase8_staff_permissions_shifts.sql` — Staff roles, permissions, shift handover. *(Current production baseline)*
7. `20260101000010_phase9_prereq.sql` — Pre-requisites for multi-tenant SaaS (`tenants`, `tenant_members`).
8. `20260101000011_phase9_multi_tenant_saas.sql` — Full tenant isolation, `licenses`, `platform_admins`, tenant-scoped `pos_sync(jsonb, uuid)`.
9. `20260101000012_fix_pos_activation_permissions.sql` — Activation RPC grants.
10. `20260101000013_phase10_911_systems_enterprise.sql` — Atomic SKU/EAN-13 counters, `import_batches`, `audit_logs`, `branches`, `stock_transfers`, `stocktake_sessions`.
11. `20260101000014_phase11_super_admin_portal.sql` — Extended tenant/subscription metadata & immutable `platform_audit_logs`.
12. `20260101000015_phase12_pos_sync_final.sql` — Drops legacy 1-arg `pos_sync`, rejects cross-tenant variants, keeps unknown variants with `NULL` + anomaly, validates return quantities.
13. `20260101000016_phase13_security_hardening.sql` — Per-role RLS policies, strips `unit_cost`/`pin_hash` for cashiers, server-side `verify_pos_pin` with lockout, storage `<tenant_id>/...` RLS, audit triggers.
14. `20260101000017_phase14_branch_network.sql` — Cross-tenant stock guards (stock_movements / stocktake / transfers), tenant-checked `adjust_variant_stock`, `has_tenant_permission()`, `tenant_members.job_title`, `businesses` + `tenants.business_id` (sibling branches), and inter-branch transfer requests (`branch_transfer_requests` + request/approve/reject/cancel/receive RPCs).
15. `20260101000018_phase15_pos_licensing_hardening.sql` — Server-side POS licensing: `pos_sync` only accepts items from devices with an ACTIVE license (hardware-bound) and refuses whole batches when the subscription is expired/suspended (POS keeps them queued); no device auto-creation; `activate_pos_device` enforces `device_limit` on active licenses + expiry; `validate_pos_license` requires a license. `licenses` writable only by platform admins (tenant admins use `create_pos_license` / `revoke_pos_license`). `pos_staff.pin_hash` no longer readable via the API; snapshot returns `revoked_staff_ids`. **Affects existing records:** grandfathers every existing device with an ACTIVE `LEGACY-…` license.

Run `DATABASE_URL=postgres://... npm run test:db` against a throwaway Postgres to apply every migration and run the RLS / transfer scenario tests in `scripts/db-tests/`.

> **Note:** Superseded `phase9_never_block_sale.sql` was folded into `20260101000015_phase12_pos_sync_final.sql` so it can never overwrite tenant-safe `pos_sync(jsonb, uuid)`.
