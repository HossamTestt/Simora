# SIMORA — TENANT TABLE MAPPING & SCHEMA CLASSIFICATION

> **Document Status**: Complete Baseline Database Audit & Mapping  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Schema Classification Methodology

To convert Simora from single-shop to multi-tenant SaaS, every database table must belong to one of seven classifications:
1. **Platform-Level Tables**: Global tables owned by the platform operator (tenant registries, subscription plans, platform admins).
2. **Tenant-Owned Tables**: Core business entities belonging exclusively to a single shop/tenant. **Requires `tenant_id`**.
3. **User & Authentication Tables**: Tables bridging Supabase Auth users to platform roles or tenant memberships.
4. **POS & Inventory Tables**: Tables storing physical devices, operational shifts, and stock ledger movements. **Requires `tenant_id`**.
5. **Financial & Transaction Tables**: Tables holding revenue, checkout payments, sales, and returns. **Requires `tenant_id`**.
6. **Configuration Tables**: Key-value settings or configurations. Must be partitioned per tenant.
7. **Storefront / Deprecated Tables**: Tables belonging to the e-commerce storefront. Out of current POS+Dashboard scope.

---

## 2. Complete Inventory of Existing Database Tables

| Table Name | Classification | Current Primary Key | Foreign Keys | Contains Shop-Specific Data? | Requires `tenant_id`? | Migration Risk |
|---|---|---|---|---|---|---|
| `staff_profiles` | User & Auth | `user_id` (uuid) | `auth.users(id)` | YES | YES | High: Currently 1:1 with user_id. Must allow users to belong to specific tenants or global platform. |
| `pos_staff` | User & Auth | `id` (uuid) | `auth.users(id)` (optional) | YES | YES | Medium: POS-only employees with PIN hash. Needs `tenant_id` to prevent cross-shop login collisions. |
| `settings` | Configuration | `key` (text) | None | YES | YES | High: Primary key is currently `key text`. Must become composite `(tenant_id, key)` or separate JSON column. |
| `categories` | Tenant-Owned | `id` (uuid) | None | YES | YES | Low: Add `tenant_id`, backfill with Default Tenant UUID. |
| `products` | Tenant-Owned | `id` (uuid) | `category_id -> categories(id)` | YES | YES | Medium: Foreign key relations and indexing must include `tenant_id`. |
| `product_variants` | Tenant-Owned | `id` (uuid) | `product_id -> products(id)` | YES | YES | Low: Can inherit `tenant_id` or join through `products`, but denormalizing `tenant_id` is recommended for high-speed POS sync and barcode indexing. |
| `product_images` | Tenant-Owned | `id` (uuid) | `product_id -> products(id)` | YES | Optional | Low: Cascades from `products`. Storage paths must be tenant-scoped. |
| `stock_movements` | POS & Inventory | `id` (uuid) | `variant_id`, `created_by` | YES | YES | Critical: Immutable append-only ledger. Missing `tenant_id` would compromise ledger partition isolation. |
| `devices` | POS & Inventory | `id` (text) | None | YES | YES | High: PK is currently text device ID (e.g. `POS-01`). Different shops will use duplicate IDs (`POS-01`). Must change PK to `(tenant_id, id)` or UUID with `(tenant_id, device_code)` unique constraint. |
| `shifts` | POS & Inventory | `id` (uuid) | `device_id -> devices(id)`, `opened_by`, `closed_by` | YES | YES | Medium: FK to `devices` must be tenant-aware. |
| `cash_movements` | POS & Inventory | `id` (uuid) | `shift_id -> shifts(id)`, `created_by` | YES | YES | Low: Tied to shifts. |
| `sales` | Financial & Trans | `id` (uuid) | `shift_id`, `cashier_id`, `customer_id` | YES | YES | Critical: Financial records must be strictly isolated per tenant. Receipt numbers (`receipt_no`) must be unique per `(tenant_id, device_prefix)`. |
| `sale_items` | Financial & Trans | `id` (uuid) | `sale_id -> sales(id)`, `variant_id` | YES | YES | Low: Can inherit from `sales` or denormalize `tenant_id` for reporting performance. |
| `sale_payments` | Financial & Trans | `id` (uuid) | `sale_id -> sales(id)` | YES | YES | Low: Cascades from `sales`. |
| `sales_returns` | Financial & Trans | `id` (uuid) | `sale_id -> sales(id)`, `cashier_id` | YES | YES | Critical: Tied to returns and refund totals. Needs `tenant_id`. |
| `sales_return_items`| Financial & Trans | `id` (uuid) | `return_id -> sales_returns(id)`, `variant_id` | YES | YES | Low: Cascades from `sales_returns`. |
| `inventory_logs` | POS & Inventory | `id` (uuid) | `variant_id`, `actor` | YES | YES | Low: Inventory audit log. |
| `customers` | Tenant-Owned | `id` (uuid) | `auth_user_id -> auth.users(id)` | YES | YES | Medium: Customer lists, phone numbers, and balances must not leak across shops. |
| `expenses` | Financial & Trans | `id` (uuid) | `created_by` | YES | YES | Low: Shop overhead expenses. |
| `orders` | Storefront (Frozen) | `id` (uuid) | `customer_id`, `shipping_zone_id` | YES | YES | Out of current scope, but must have `tenant_id` for backward compatibility. |
| `order_items` | Storefront (Frozen) | `id` (uuid) | `order_id`, `variant_id` | YES | YES | Out of current scope. |
| `order_events` | Storefront (Frozen) | `id` (uuid) | `order_id`, `actor` | YES | YES | Out of current scope. |
| `shipping_zones` | Storefront (Frozen) | `id` (uuid) | None | YES | YES | Out of current scope. |
| `promo_codes` | Storefront (Frozen) | `id` (uuid) | None | YES | YES | Out of current scope. |
| `promo_redemptions` | Storefront (Frozen) | `id` (uuid) | `promo_id`, `order_id` | YES | YES | Out of current scope. |
| `campaigns` | Storefront (Frozen) | `id` (uuid) | None | YES | YES | Out of current scope. |
| `abandoned_carts` | Storefront (Frozen) | `id` (uuid) | None | YES | YES | Out of current scope. |
| `reviews` | Storefront (Frozen) | `id` (uuid) | `product_id`, `customer_id` | YES | YES | Out of current scope. |
| `wishlists` | Storefront (Frozen) | `id` (uuid) | `customer_id`, `variant_id` | YES | YES | Out of current scope. |
| `newsletter_subscribers`| Storefront (Frozen)| `id` (uuid) | None | YES | YES | Out of current scope. |

---

## 3. Proposed New Platform-Level Tables

To support multiple commercial tenants on a single shared Supabase database, the following tables must be introduced:

### 1. `tenants` (Platform Core)
- `id` (uuid, PK, default `gen_random_uuid()`)
- `slug` (text, UNIQUE) — e.g. `simora`, `al-basha`, `zara-cairo`
- `name` (text) — Commercial display name
- `status` (text) — `trial`, `active`, `suspended`, `cancelled`
- `created_at` (timestamptz)
- `updated_at` (timestamptz)

### 2. `tenant_members` (Tenant User Membership & RBAC)
Replaces the flat assumption in `staff_profiles` where a user only belongs to one global system:
- `id` (uuid, PK)
- `tenant_id` (uuid, FK `tenants.id` ON DELETE CASCADE)
- `user_id` (uuid, FK `auth.users.id` ON DELETE CASCADE)
- `role` (text) — `owner`, `admin`, `cashier`
- `permissions` (jsonb) — Granular permissions map
- `is_active` (boolean)
- `created_at` (timestamptz)
- **Constraint**: `UNIQUE(tenant_id, user_id)`

### 3. `subscription_plans` (Platform Billing Definitions)
- `id` (text, PK) — e.g. `starter`, `pro`, `enterprise`
- `name` (text)
- `max_devices` (integer)
- `max_branches` (integer)
- `features` (jsonb)
- `price_monthly` (numeric)

### 4. `tenant_subscriptions` (Tenant Subscription State)
- `id` (uuid, PK)
- `tenant_id` (uuid, FK `tenants.id` ON DELETE CASCADE)
- `plan_id` (text, FK `subscription_plans.id`)
- `status` (text) — `trialing`, `active`, `past_due`, `cancelled`
- `current_period_start` (timestamptz)
- `current_period_end` (timestamptz)
- `device_limit` (integer)

### 5. `licenses` (Device Activation & Entitlement Keys)
- `id` (uuid, PK)
- `tenant_id` (uuid, FK `tenants.id` ON DELETE CASCADE)
- `activation_code` (text, UNIQUE) — Formatted e.g. `SIMORA-XXXX-YYYY-ZZZZ`
- `device_id` (text, nullable) — Populated when activated
- `device_name` (text)
- `status` (text) — `unpaired`, `active`, `revoked`, `expired`
- `last_validated_at` (timestamptz)
- `created_at` (timestamptz)

---

## 4. Required Structural Changes to Existing Tables

1. **`devices`**:
   - Current schema: `id text primary key`.
   - Issue: Different shops will naturally name their registers `POS-01`, `POS-02`.
   - Target schema: Add `tenant_id uuid references tenants(id)`. Change primary key or add `UNIQUE(tenant_id, id)`.
2. **`settings`**:
   - Current schema: `key text primary key, value jsonb`.
   - Issue: Global key-value store cannot hold brand settings or receipt headers for multiple shops.
   - Target schema: Change primary key to `(tenant_id, key)` with `tenant_id references tenants(id)`.
3. **`sales` & `sales_returns`**:
   - Add `tenant_id uuid references tenants(id)` NOT NULL.
   - Index: `create index idx_sales_tenant_created on sales(tenant_id, created_at desc)`.
4. **`stock_movements`**:
   - Add `tenant_id uuid references tenants(id)` NOT NULL.
   - Composite Index: `(tenant_id, variant_id, created_at)`.
