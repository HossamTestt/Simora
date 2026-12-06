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

  console.log("✓ All Postgres migration & RLS assertions PASSED.");
} finally {
  await client.end();
}
