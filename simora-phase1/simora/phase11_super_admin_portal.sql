-- ==============================================================================
-- 911 SYSTEMS | SIMORA POS — SUPER ADMIN PORTAL
-- Phase 11 Migration (Idempotent & Additive)
--
-- Covers:
--   1. Extended Client/Tenant metadata (owner_name, owner_email, phone, business_type, last_activity_at)
--   2. Extended Subscription fields (branch_limit, starts_at, expires_at, updated_at, statuses)
--   3. Configurable Subscription Plans (Basic, Pro, Enterprise)
--   4. Immutable Platform Audit Logs (platform_audit_logs)
--
-- ROLLBACK / RECOVERY NOTE:
--   All changes are additive. To roll back:
--   1) DROP TABLE IF EXISTS platform_audit_logs;
--   2) Optionally drop added columns on tenants and tenant_subscriptions.
--   Existing tenant sales, inventory, orders, and licenses are untouched.
-- ==============================================================================

-- 1. Extend tenants with client profile fields
alter table tenants add column if not exists owner_name text;
alter table tenants add column if not exists owner_email text;
alter table tenants add column if not exists phone text;
alter table tenants add column if not exists business_type text default 'retail';
alter table tenants add column if not exists last_activity_at timestamptz;

-- 2. Extend tenant_subscriptions
alter table tenant_subscriptions add column if not exists branch_limit int not null default 1;
alter table tenant_subscriptions add column if not exists starts_at timestamptz default now();
alter table tenant_subscriptions add column if not exists expires_at timestamptz;
alter table tenant_subscriptions add column if not exists updated_at timestamptz default now();

-- Relax/update status check constraint if one exists
do $$ begin
  alter table tenant_subscriptions drop constraint if exists tenant_subscriptions_status_check;
  alter table tenant_subscriptions add constraint tenant_subscriptions_status_check
    check (status in ('trial', 'trialing', 'active', 'suspended', 'expired', 'cancelled'));
exception when others then null; end $$;

-- 3. Seed configurable plans (Basic, Pro, Enterprise) if subscription_plans exists
do $$ begin
  if exists (select 1 from information_schema.tables where table_name = 'subscription_plans') then
    insert into subscription_plans (id, name, max_devices, max_users, price_monthly_egp)
    values
      ('basic', 'Basic', 2, 5, 0),
      ('pro', 'Pro', 5, 15, 0),
      ('enterprise', 'Enterprise', 25, 100, 0)
    on conflict (id) do nothing;
  end if;
exception when others then null; end $$;

-- 4. Immutable Platform Audit Logs (Super Admin actions)
create table if not exists platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  actor_email text,
  action text not null,
  target_tenant_id uuid references tenants(id) on delete set null,
  target_tenant_name text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_audit_logs_time on platform_audit_logs(created_at desc);
create index if not exists idx_platform_audit_logs_tenant on platform_audit_logs(target_tenant_id, created_at desc);

alter table platform_audit_logs enable row level security;

-- Only platform_admins can read; no UPDATE/DELETE policies (immutable)
drop policy if exists platform_audit_logs_admin_read on platform_audit_logs;
create policy platform_audit_logs_admin_read on platform_audit_logs
  for select using (
    exists (select 1 from platform_admins pa where pa.user_id = auth.uid())
  );
