# SIMORA — DATABASE MIGRATION & DATA PRESERVATION PLAN

> **Document Status**: Complete Baseline Migration Architecture  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Principles of Zero-Data-Loss Migration

To preserve the existing live Simora store as the primary flagship tenant, the following rules are non-negotiable:
1. **Never drop existing tables or columns** during initial migration phases.
2. **Deterministic Primary Tenant UUID**: Allocate a stable UUID for the existing Simora shop (e.g. `00000000-0000-0000-0000-000000000001` or generated constant UUID `e0000000-0000-4000-8000-000000000001`).
3. **Additive-First Schema Migration**: Add nullable `tenant_id` columns first, backfill existing records, verify 100% population, and only then apply `NOT NULL` constraints and composite foreign keys.
4. **Zero Downtime Dual-Write Windows**: RPCs must maintain backward compatibility while supporting tenant arguments during the transition.
5. **Full Reversible Rollback Scripts**: Every migration step must have a corresponding tested rollback script.

---

## 2. Step-by-Step Migration Sequence

```mermaid
graph TD
  Step1[Step 1: Database Snapshot & Cold Backup] --> Step2[Step 2: Provision Platform Tables]
  Step2 --> Step3[Step 3: Seed Tenant #1 'Simora Baseline']
  Step3 --> Step4[Step 4: Add Nullable tenant_id to All Tables]
  Step4 --> Step5[Step 5: Backfill tenant_id = Tenant #1]
  Step5 --> Step6[Step 6: Apply NOT NULL & Constraints]
  Step6 --> Step7[Step 7: Upgrade RPCs & Functions]
  Step7 --> Step8[Step 8: Deploy Tenant-Scoped RLS Policies]
  Step8 --> Step9[Step 9: Run Comprehensive Validation Suite]
```

### Phase 1: Snapshot & Cold Backup
1. Generate an explicit PostgreSQL dump using `pg_dump` via Supabase CLI or direct connection:
   ```bash
   pg_dump -h <host> -U postgres -d postgres --format=custom -f simora_pre_saas_backup.dump
   ```
2. Verify row counts on critical tables: `products`, `product_variants`, `sales`, `stock_movements`, `devices`, `staff_profiles`.

### Phase 2: Create Platform Infrastructure Tables
Execute schema additions:
```sql
-- 1. Tenants Registry
create table if not exists tenants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  status text not null default 'active' check (status in ('trial', 'active', 'suspended', 'cancelled')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. Tenant Memberships
create table if not exists tenant_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'cashier')) default 'cashier',
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  unique(tenant_id, user_id)
);

-- 3. Licensing & Device Activation
create table if not exists licenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  activation_code text unique not null,
  device_id text,
  device_name text,
  status text not null default 'unpaired' check (status in ('unpaired', 'active', 'revoked', 'expired')),
  last_validated_at timestamptz,
  created_at timestamptz default now()
);
```

### Phase 3: Seed Primary Tenant & Migrate Users
1. Insert primary tenant:
   ```sql
   insert into tenants (id, slug, name, status)
   values ('e0000000-0000-4000-8000-000000000001', 'simora-flagship', 'Simora Store', 'active')
   on conflict do nothing;
   ```
2. Migrate existing `staff_profiles` records into `tenant_members`:
   ```sql
   insert into tenant_members (tenant_id, user_id, role, permissions, is_active)
   select 
     'e0000000-0000-4000-8000-000000000001'::uuid,
     sp.user_id,
     sp.role,
     coalesce(sp.permissions, '{}'::jsonb),
     true
   from staff_profiles sp
   on conflict (tenant_id, user_id) do nothing;
   ```

### Phase 4: Add `tenant_id` Columns (Nullable Phase)
Add `tenant_id` to all business tables:
- `categories`, `products`, `product_variants`, `product_images`
- `stock_movements`, `devices`, `shifts`, `cash_movements`
- `sales`, `sale_items`, `sale_payments`, `sales_returns`, `sales_return_items`
- `inventory_logs`, `pos_staff`, `customers`, `expenses`

### Phase 5: Backfill Existing Data
```sql
do $$
declare
  v_tenant_id uuid := 'e0000000-0000-4000-8000-000000000001'::uuid;
begin
  update categories set tenant_id = v_tenant_id where tenant_id is null;
  update products set tenant_id = v_tenant_id where tenant_id is null;
  update product_variants set tenant_id = v_tenant_id where tenant_id is null;
  update product_images set tenant_id = v_tenant_id where tenant_id is null;
  update stock_movements set tenant_id = v_tenant_id where tenant_id is null;
  update devices set tenant_id = v_tenant_id where tenant_id is null;
  update shifts set tenant_id = v_tenant_id where tenant_id is null;
  update cash_movements set tenant_id = v_tenant_id where tenant_id is null;
  update sales set tenant_id = v_tenant_id where tenant_id is null;
  update sale_items set tenant_id = v_tenant_id where tenant_id is null;
  update sale_payments set tenant_id = v_tenant_id where tenant_id is null;
  update sales_returns set tenant_id = v_tenant_id where tenant_id is null;
  update sales_return_items set tenant_id = v_tenant_id where tenant_id is null;
  update inventory_logs set tenant_id = v_tenant_id where tenant_id is null;
  update pos_staff set tenant_id = v_tenant_id where tenant_id is null;
  update customers set tenant_id = v_tenant_id where tenant_id is null;
  update expenses set tenant_id = v_tenant_id where tenant_id is null;
end $$;
```

### Phase 6: Apply Foreign Keys & NOT NULL Constraints
1. Alter tables to enforce non-nullability:
   ```sql
   alter table products alter column tenant_id set not null;
   alter table stock_movements alter column tenant_id set not null;
   alter table sales alter column tenant_id set not null;
   alter table devices alter column tenant_id set not null;
   ```
2. Add foreign key references:
   ```sql
   alter table products add constraint fk_products_tenant foreign key (tenant_id) references tenants(id) on delete cascade;
   alter table stock_movements add constraint fk_stock_movements_tenant foreign key (tenant_id) references tenants(id) on delete cascade;
   alter table sales add constraint fk_sales_tenant foreign key (tenant_id) references tenants(id) on delete cascade;
   ```
3. Update `devices` primary key:
   - Drop old single-column PK: `alter table devices drop constraint devices_pkey cascade;`
   - Create composite PK or add unique constraint: `alter table devices add constraint devices_pkey primary key (tenant_id, id);`

### Phase 7: Function & RPC Upgrades
1. Replace `pos_catalog_snapshot` with tenant-aware implementation.
2. Replace `pos_sync` with tenant-aware implementation validating that `device_id` and all `variant_id` entries belong strictly to the caller's tenant.

---

## 3. Data Integrity & Verification Queries

Run these queries after backfill to confirm integrity:
```sql
-- 1. Check for orphaned records with missing tenant_id
select count(*) as unmapped_products from products where tenant_id is null;
select count(*) as unmapped_variants from product_variants where tenant_id is null;
select count(*) as unmapped_sales from sales where tenant_id is null;
select count(*) as unmapped_movements from stock_movements where tenant_id is null;

-- 2. Verify stock ledger integrity for Tenant #1
select * from verify_stock_ledger_integrity();
```

---

## 4. Rollback Strategy

If anomalies occur during migration:
1. Re-apply previous RPC definitions from [`phase8_staff_permissions_shifts.sql`](file:///C:/Simora/simora-phase1/simora/phase8_staff_permissions_shifts.sql).
2. Drop foreign key constraints on `tenant_id`.
3. Drop `NOT NULL` constraints on `tenant_id`.
4. Restore `devices_pkey` to `(id)`.
5. Keep the `tenant_id` columns (dormant) or restore from the cold pg_dump backup if structural corruption occurred.
