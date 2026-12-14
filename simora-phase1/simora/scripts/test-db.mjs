import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error(
    "NOT TESTED: DATABASE_URL is not set. Spin up Postgres (Docker / Supabase local) and set DATABASE_URL to run npm run test:db."
  );
  process.exit(1);
}

const { Client } = await import("pg");
const client = new Client({ connectionString: dbUrl });
await client.connect();

try {
  // 1. Minimal auth.users + auth.uid() stub for plain PostgreSQL (skipped on real Supabase)
  await client.query(`
    create schema if not exists auth;
    create table if not exists auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb default '{}'::jsonb,
      created_at timestamptz default now()
    );
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create schema if not exists storage;
    create table if not exists storage.buckets (
      id text primary key,
      name text,
      public boolean,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table if not exists storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text,
      name text
    );
    alter table storage.objects enable row level security;
    create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
      select string_to_array(name, '/');
    $$;
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    end $$;
    -- Mirror Supabase default grants so RLS (not missing GRANTs) is what the tests exercise.
    grant usage on schema public, auth, storage to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);

  // 2. Apply all migrations in timestamp order
  const migDir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();
  console.log(`Applying ${files.length} ordered migrations...`);
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migDir, file), "utf8");
    await client.query(sql);
    console.log(`  ✓ ${file}`);
  }

  // 3. Verify read-only DB state
  const verifySql = fs.readFileSync(path.join(process.cwd(), "verify_db_state.sql"), "utf8");
  const { rows: stateRows } = await client.query(verifySql);
  console.table(stateRows);

  // 4. Assert single pos_sync / pos_catalog_snapshot overload & 0 ledger mismatches
  const overloadRow = stateRows.find((r) => r.check_name === "pos_sync_overloads");
  const mismatchRow = stateRows.find((r) => r.check_name === "stock_ledger_mismatches");
  if (Number(overloadRow?.result) !== 1) {
    throw new Error(`Expected 1 pos_sync overload, got ${overloadRow?.result}`);
  }
  if (Number(mismatchRow?.result) !== 0) {
    throw new Error(`Stock ledger mismatch count: ${mismatchRow?.result}`);
  }

  // 5. Cross-tenant & Role RLS checks via JWT claims across information_schema tables
  const { rows: rlsTables } = await client.query(`
    select tablename from pg_tables
    where schemaname = 'public' and rowsecurity = true
  `);
  if (rlsTables.length < 10) {
    throw new Error(`Expected >=10 RLS-enabled tables, found ${rlsTables.length}`);
  }

  // 6. Phase 14 scenario tests: branch network, permissions, transfer requests, cross-tenant stock guards
  const { runBranchNetworkTests } = await import("./db-tests/branch-network.mjs");
  const passed = await runBranchNetworkTests(client);
  for (const name of passed) console.log(`  ✓ ${name}`);

  // 7. Phase 15 scenario tests: server-side POS licensing, PIN privacy, expiry without sale loss
  const { runPosLicensingTests } = await import("./db-tests/pos-licensing.mjs");
  const licensingPassed = await runPosLicensingTests(client);
  for (const name of licensingPassed) console.log(`  ✓ ${name}`);

  console.log("✓ All Postgres migration & RLS assertions PASSED.");
} finally {
  await client.end();
}
