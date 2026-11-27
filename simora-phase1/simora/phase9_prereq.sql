-- ==============================================================================
-- SIMORA — Phase 9 Prerequisites
-- Run this ONCE before phase9_multi_tenant_saas.sql if Phase 8 was never applied.
-- Creates stub is_staff() / is_owner() / is_admin() so that existing RLS policies
-- referencing them remain valid long enough for Phase 9 to drop & replace them.
-- ==============================================================================

-- ─── 1. Ensure staff_role enum exists ───────────────────────────────────────
do $$ begin
  if not exists (select 1 from pg_type where typname = 'staff_role') then
    create type staff_role as enum ('owner', 'admin', 'staff');
  end if;
  if not exists (
    select 1 from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    where t.typname = 'staff_role' and e.enumlabel = 'admin'
  ) then
    alter type staff_role add value 'admin';
  end if;
end $$;

-- ─── 2. Ensure staff_profiles table exists (original schema: no is_active) ──
create table if not exists staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role staff_role not null default 'staff',
  full_name text,
  created_at timestamptz default now()
);
alter table staff_profiles enable row level security;

-- Add optional columns from phase 8 if missing (safe to run multiple times)
alter table staff_profiles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table staff_profiles add column if not exists display_name text;

-- ─── 3. Ensure pos_staff table exists ───────────────────────────────────────
create table if not exists pos_staff (
  id uuid primary key default gen_random_uuid(),
  display_name text not null default '',
  pin_hash text not null default '',
  role text not null default 'staff' check (role in ('owner', 'admin', 'staff')),
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table pos_staff enable row level security;

-- ─── 4. Security helper stubs ────────────────────────────────────────────────
-- Uses the ORIGINAL schema.sql definition (no is_active column in staff_profiles)
-- Phase 9 will replace these with tenant-scoped versions.

create or replace function is_staff()
returns boolean
language sql security definer set search_path = public
stable
as $$
  select exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid()
  );
$$;

create or replace function is_owner()
returns boolean
language sql security definer set search_path = public
stable
as $$
  select exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.role = 'owner'
  );
$$;

create or replace function is_admin()
returns boolean
language sql security definer set search_path = public
stable
as $$
  select exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.role in ('owner', 'admin')
  );
$$;

-- ─── 5. Grant execute ────────────────────────────────────────────────────────
grant execute on function is_staff() to authenticated, service_role;
grant execute on function is_owner() to authenticated, service_role;
grant execute on function is_admin() to authenticated, service_role;

-- ─── 6. Stub RLS on pos_staff (so drop policy if exists works in phase9) ────
drop policy if exists staff_read_pos_staff on pos_staff;
drop policy if exists owner_manage_pos_staff on pos_staff;
create policy staff_read_pos_staff on pos_staff
  for select using (is_staff());
create policy owner_manage_pos_staff on pos_staff
  for all using (is_owner()) with check (is_owner());

-- Done. Now run phase9_multi_tenant_saas.sql
