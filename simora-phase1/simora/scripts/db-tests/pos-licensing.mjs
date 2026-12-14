// Real-Postgres scenario tests for phase 15 (server-side POS licensing, PIN privacy, offline
// sale safety). Executed by scripts/test-db.mjs after all migrations are applied. Every scenario
// runs as the `authenticated` (or `anon`) role with a JWT `sub` claim, exactly like PostgREST.

import assert from "node:assert/strict";

const ID = {
  tL: "d0000000-0000-4000-8000-00000000000a", // licensed tenant, device_limit 1
  tX: "d0000000-0000-4000-8000-00000000000b", // tenant whose subscription expires during the test
  ownerL: "e1000000-0000-4000-8000-0000000000a1",
  cashierL: "e1000000-0000-4000-8000-0000000000a2",
  ownerX: "e1000000-0000-4000-8000-0000000000b1",
  firedL: "e1000000-0000-4000-8000-0000000000a3",
};
const FP = "fp-terminal-1";

async function seed(client) {
  for (const [name, id] of Object.entries(ID).filter(([k]) => !k.startsWith("t"))) {
    await client.query("insert into auth.users (id, email) values ($1, $2) on conflict do nothing", [id, `${name}@lic.test`]);
  }
  await client.query(
    `insert into tenants (id, slug, name, status) values ($1, 'lic-l', 'Lic L', 'active'), ($2, 'lic-x', 'Lic X', 'active')
     on conflict do nothing`,
    [ID.tL, ID.tX]
  );
  await client.query(
    `insert into tenant_subscriptions (tenant_id, plan_id, status, device_limit, expires_at) values
       ($1, 'starter', 'active', 1, now() + interval '30 days'),
       ($2, 'starter', 'active', 2, now() + interval '30 days')
     on conflict (tenant_id) do nothing`,
    [ID.tL, ID.tX]
  );
  const members = [
    [ID.tL, ID.ownerL, "owner", "{}", true],
    [ID.tL, ID.cashierL, "staff", '{"pos_sell":true}', true],
    [ID.tL, ID.firedL, "staff", '{"pos_sell":true}', false],
    [ID.tX, ID.ownerX, "owner", "{}", true],
  ];
  for (const [t, u, role, perms, active] of members) {
    await client.query(
      `insert into tenant_members (tenant_id, user_id, role, permissions, is_active) values ($1, $2, $3, $4::jsonb, $5)
       on conflict (tenant_id, user_id) do nothing`,
      [t, u, role, perms, active]
    );
  }
  // Dashboard-style PIN hash (sha256('simora-pos-v1' || pin)) for an active and a deactivated cashier.
  await client.query(
    `insert into pos_staff (tenant_id, auth_user_id, full_name, role, pin_hash, is_active) values
       ($1, $2, 'Cashier L', 'staff', encode(digest('simora-pos-v1' || '4321', 'sha256'), 'hex'), true),
       ($1, $3, 'Fired L', 'staff', encode(digest('simora-pos-v1' || '9999', 'sha256'), 'hex'), false)`,
    [ID.tL, ID.cashierL, ID.firedL]
  );
  const { rows: [p] } = await client.query(
    `insert into products (tenant_id, slug, name_ar, name_en, price) values ($1, 'lic-shirt', 'قميص', 'Shirt', 300) returning id`,
    [ID.tL]
  );
  const { rows: [v] } = await client.query(
    `insert into product_variants (tenant_id, product_id, size, color, stock) values ($1, $2, 'L', 'Gold', 0) returning id`,
    [ID.tL, p.id]
  );
  await client.query(
    `insert into stock_movements (tenant_id, variant_id, qty_delta, reason, ref_id) values ($1, $2, 10, 'opening_stock', 'lic')`,
    [ID.tL, v.id]
  );
  return { variant: v.id };
}

async function as(client, userId, fn, role = "authenticated") {
  await client.query("begin");
  try {
    await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    const out = await fn();
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}

const one = async (client, userId, sql, params = [], role) =>
  (await as(client, userId, () => client.query(sql, params), role)).rows[0];

function saleOp(opId, variantId, deviceId, extra = {}) {
  const saleId = crypto.randomUUID();
  return {
    id: opId,
    type: "sale",
    payload: {
      id: saleId,
      receipt_no: `R-${opId}`,
      device_id: deviceId,
      subtotal: 300,
      discount_total: 0,
      total: 300,
      status: "completed",
      items: [{ id: crypto.randomUUID(), movement_id: crypto.randomUUID(), variant_id: variantId, qty: 1, unit_price: 300 }],
      payments: [{ id: crypto.randomUUID(), method: "cash", amount: 300 }],
      ...extra,
    },
  };
}

async function sync(client, userId, tenantId, batch, fp = FP) {
  const r = await one(client, userId, "select pos_sync($1::jsonb, $2, $3) as r", [JSON.stringify(batch), tenantId, fp]);
  return r.r;
}

export async function runPosLicensingTests(client) {
  const { variant } = await seed(client);
  const results = [];
  const check = async (name, fn) => {
    await fn();
    results.push(name);
  };
  let codeA;
  let deviceA;

  // ── Licenses table: Super Admin only ──────────────────────────────────────
  await check("tenant owner cannot insert a license row directly", () =>
    assert.rejects(
      () => as(client, ID.ownerL, () =>
        client.query(`insert into licenses (tenant_id, activation_code, device_name, status) values ($1, 'SIMORA-HACK-0000-0001', 'x', 'active')`, [ID.tL])),
      /row-level security/
    ));
  await check("tenant owner cannot flip a license to active by UPDATE", async () => {
    await client.query(`insert into licenses (tenant_id, activation_code, device_name, status) values ($1, 'SIMORA-SEED-0000-0001', 'seed', 'revoked')`, [ID.tL]);
    const r = await as(client, ID.ownerL, () =>
      client.query(`update licenses set status = 'active' where activation_code = 'SIMORA-SEED-0000-0001'`));
    assert.equal(r.rowCount, 0);
  });
  await check("cashier cannot read activation codes", async () => {
    const r = await as(client, ID.cashierL, () => client.query(`select activation_code from licenses where tenant_id = $1`, [ID.tL]));
    assert.equal(r.rowCount, 0);
  });
  await check("cashier cannot issue license codes", () =>
    assert.rejects(() => as(client, ID.cashierL, () => client.query(`select create_pos_license($1, 'x', 'P1')`, [ID.tL])), /forbidden/));
  await check("owner of another tenant cannot issue codes for this tenant", () =>
    assert.rejects(() => as(client, ID.ownerX, () => client.query(`select create_pos_license($1, 'x', 'P1')`, [ID.tL])), /forbidden/));
  await check("owner issues a code within the device limit", async () => {
    const r = await one(client, ID.ownerL, `select create_pos_license($1, 'Front desk', 'P1') as r`, [ID.tL]);
    codeA = r.r.activation_code;
    assert.match(codeA, /^SIMORA-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
  await check("second code is refused once the device limit (1) is used", () =>
    assert.rejects(() => as(client, ID.ownerL, () => client.query(`select create_pos_license($1, 'x', 'P2')`, [ID.tL])), /device_limit_reached/));

  // ── Activation ────────────────────────────────────────────────────────────
  await check("activation without a hardware fingerprint is refused", () =>
    assert.rejects(() => as(client, null, () => client.query(`select activate_pos_device($1, '', 'T1')`, [codeA]), "anon"), /hardware_fingerprint_required/));
  await check("fresh install activates with the code (anon) and gets a license-bound device", async () => {
    const r = await one(client, null, `select activate_pos_device($1, $2, 'Terminal 1') as r`, [codeA, FP], "anon");
    assert.equal(r.r.success, true);
    assert.equal(r.r.tenant_id, ID.tL);
    assert.ok(r.r.license_id);
    deviceA = r.r.device_id;
  });
  await check("the same code cannot be activated on another machine", () =>
    assert.rejects(() => as(client, null, () => client.query(`select activate_pos_device($1, 'other-fp', 'T2')`, [codeA]), "anon"), /license_bound_to_another_device/));
  await check("a code inserted by Super Admin beyond the limit cannot be activated", async () => {
    await client.query(`insert into licenses (tenant_id, activation_code, device_name, status) values ($1, 'SIMORA-OVER-0000-0001', 'over', 'unpaired')`, [ID.tL]);
    await assert.rejects(
      () => as(client, null, () => client.query(`select activate_pos_device('SIMORA-OVER-0000-0001', 'fp-2', 'T2')`), "anon"),
      /device_limit_reached/
    );
  });

  // ── Heartbeat ─────────────────────────────────────────────────────────────
  await check("licensed device validates", async () => {
    const r = await one(client, ID.cashierL, `select validate_pos_license($1, $2, $3) as r`, [ID.tL, deviceA, FP]);
    assert.equal(r.r.valid, true);
    assert.ok(r.r.expires_at);
  });
  await check("unknown device id is NOT valid any more", async () => {
    const r = await one(client, ID.cashierL, `select validate_pos_license($1, 'POS-01', $2) as r`, [ID.tL, FP]);
    assert.deepEqual([r.r.valid, r.r.reason], [false, "device_not_licensed"]);
  });
  await check("licensed device id from another machine is a hardware mismatch", async () => {
    const r = await one(client, ID.cashierL, `select validate_pos_license($1, $2, 'cloned-fp') as r`, [ID.tL, deviceA]);
    assert.deepEqual([r.r.valid, r.r.reason], [false, "hardware_mismatch"]);
  });

  // ── pos_sync gate ─────────────────────────────────────────────────────────
  await check("licensed device sale syncs", async () => {
    const r = await sync(client, ID.cashierL, ID.tL, [saleOp("op-1", variant, deviceA)]);
    assert.equal(r[0].status, "inserted", JSON.stringify(r[0]));
  });
  await check("unlicensed device sale is rejected and NO device row is auto-created", async () => {
    const r = await sync(client, ID.cashierL, ID.tL, [saleOp("op-2", variant, "POS-ROGUE")]);
    assert.equal(r[0].status, "error");
    assert.match(r[0].error, /license_blocked: device_not_licensed/);
    const { rows } = await client.query(`select 1 from devices where tenant_id = $1 and id = 'POS-ROGUE'`, [ID.tL]);
    assert.equal(rows.length, 0);
  });
  await check("cloned install (wrong fingerprint) cannot sync as the licensed device", async () => {
    const r = await sync(client, ID.cashierL, ID.tL, [saleOp("op-3", variant, deviceA)], "cloned-fp");
    assert.match(r[0].error, /license_blocked: hardware_mismatch/);
  });
  await check("item without device_id is rejected as permanent bad data", async () => {
    const r = await sync(client, ID.cashierL, ID.tL, [saleOp("op-4", variant, null)]);
    assert.match(r[0].error, /device_id_required/);
  });
  await check("shift_close resolves the device from the synced shift", async () => {
    const shiftId = crypto.randomUUID();
    const open = await sync(client, ID.cashierL, ID.tL, [
      { id: "op-s1", type: "shift_open", payload: { id: shiftId, device_id: deviceA, opening_cash: 0, opened_at: new Date().toISOString() } },
    ]);
    assert.equal(open[0].status, "inserted");
    const close = await sync(client, ID.cashierL, ID.tL, [
      { id: "op-s2", type: "shift_close", payload: { id: shiftId, counted_cash: 300, expected_cash: 300 } },
    ]);
    assert.equal(close[0].status, "inserted");
    const missing = await sync(client, ID.cashierL, ID.tL, [
      { id: "op-s3", type: "shift_close", payload: { id: crypto.randomUUID(), counted_cash: 0, expected_cash: 0 } },
    ]);
    assert.match(missing[0].error, /shift_not_synced_yet/);
  });
  await check("revoked license blocks sync; owner revokes through the RPC", async () => {
    await client.query(`update licenses set status = 'active', hardware_fingerprint = 'fp-x', device_id = 'POS-REV' where activation_code = 'SIMORA-SEED-0000-0001'`);
    await client.query(`insert into devices (tenant_id, id, name, prefix, is_active) values ($1, 'POS-REV', 'Rev', 'P8', true)`, [ID.tL]);
    const { rows: [lic] } = await client.query(`select id from licenses where activation_code = 'SIMORA-SEED-0000-0001'`);
    let r = await sync(client, ID.cashierL, ID.tL, [saleOp("op-5", variant, "POS-REV")], "fp-x");
    assert.equal(r[0].status, "inserted", JSON.stringify(r[0]));
    await assert.rejects(() => as(client, ID.cashierL, () => client.query(`select revoke_pos_license($1)`, [lic.id])), /forbidden/);
    await as(client, ID.ownerL, () => client.query(`select revoke_pos_license($1)`, [lic.id]));
    r = await sync(client, ID.cashierL, ID.tL, [saleOp("op-6", variant, "POS-REV")], "fp-x");
    assert.match(r[0].error, /license_blocked: license_revoked/);
  });

  // ── Expiry: refuse gracefully, never half-write ───────────────────────────
  await check("expired subscription refuses the whole batch without writing anything", async () => {
    await client.query(`update tenant_subscriptions set expires_at = now() - interval '1 minute' where tenant_id = $1`, [ID.tL]);
    const op = saleOp("op-7", variant, deviceA);
    await assert.rejects(() => sync(client, ID.cashierL, ID.tL, [op]), /subscription_expired/);
    const { rows } = await client.query(`select 1 from sales where id = $1`, [op.payload.id]);
    assert.equal(rows.length, 0);
    const v = await one(client, ID.cashierL, `select validate_pos_license($1, $2, $3) as r`, [ID.tL, deviceA, FP]);
    assert.deepEqual([v.r.valid, v.r.reason], [false, "subscription_expired"]);
    await assert.rejects(() => as(client, ID.ownerL, () => client.query(`select create_pos_license($1, 'x', 'P3')`, [ID.tL])), /subscription_expired/);
  });
  await check("after renewal the same queued sale syncs exactly once", async () => {
    await client.query(`update tenant_subscriptions set expires_at = now() + interval '1 year' where tenant_id = $1`, [ID.tL]);
    const op = saleOp("op-8", variant, deviceA);
    const first = await sync(client, ID.cashierL, ID.tL, [op]);
    const again = await sync(client, ID.cashierL, ID.tL, [op]);
    assert.deepEqual([first[0].status, again[0].status], ["inserted", "duplicate"]);
  });
  await check("suspended subscription also blocks activation", async () => {
    await client.query(`update tenant_subscriptions set status = 'suspended' where tenant_id = $1`, [ID.tX]);
    await client.query(`insert into licenses (tenant_id, activation_code, device_name, status) values ($1, 'SIMORA-SUSP-0000-0001', 's', 'unpaired')`, [ID.tX]);
    await assert.rejects(
      () => as(client, null, () => client.query(`select activate_pos_device('SIMORA-SUSP-0000-0001', 'fp-s', 'S')`), "anon"),
      /subscription_suspended/
    );
  });

  // ── Legacy grandfathering ─────────────────────────────────────────────────
  await check("legacy devices get an ACTIVE unbound license and bind on first heartbeat", async () => {
    await client.query(`insert into devices (tenant_id, id, name, prefix, is_active) values ($1, 'POS-OLD', 'Old', 'P9', true)`, [ID.tX]);
    await client.query(`update tenant_subscriptions set status = 'active' where tenant_id = $1`, [ID.tX]);
    const { rows: [b] } = await client.query(`select backfill_legacy_pos_licenses() as n`);
    assert.ok(b.n >= 1);
    const { rows: [lic] } = await client.query(`select status, hardware_fingerprint, activation_code from licenses where tenant_id = $1 and device_id = 'POS-OLD'`, [ID.tX]);
    assert.equal(lic.status, "active");
    assert.equal(lic.hardware_fingerprint, null);
    assert.match(lic.activation_code, /^LEGACY-/);
    // Old POS build (no fingerprint) keeps syncing.
    const r = await sync(client, ID.ownerX, ID.tX, [{ id: "op-old", type: "shift_open", payload: { id: crypto.randomUUID(), device_id: "POS-OLD", opening_cash: 0 } }], null);
    assert.equal(r[0].status, "inserted");
    // New build reports a fingerprint: bound from now on.
    await one(client, ID.ownerX, `select validate_pos_license($1, 'POS-OLD', 'fp-old') as r`, [ID.tX]);
    const v = await one(client, ID.ownerX, `select validate_pos_license($1, 'POS-OLD', 'fp-thief') as r`, [ID.tX]);
    assert.equal(v.r.reason, "hardware_mismatch");
    const { rows: [again] } = await client.query(`select backfill_legacy_pos_licenses() as n`);
    assert.equal(again.n, 0);
  });
  await check("authenticated users cannot run the backfill or internal helpers", async () => {
    await assert.rejects(() => as(client, ID.ownerL, () => client.query(`select backfill_legacy_pos_licenses()`)), /permission denied/);
    await assert.rejects(() => as(client, ID.ownerL, () => client.query(`select pos_device_license_reason($1, 'x', null)`, [ID.tL])), /permission denied/);
  });

  // ── PIN privacy + offline PIN support ─────────────────────────────────────
  await check("pin_hash is not readable through the API, other staff columns are", async () => {
    await assert.rejects(() => as(client, ID.ownerL, () => client.query(`select pin_hash from pos_staff`)), /permission denied/);
    await assert.rejects(() => as(client, ID.ownerL, () => client.query(`select * from pos_staff`)), /permission denied/);
    const r = await as(client, ID.ownerL, () => client.query(`select id, full_name, role, is_active from pos_staff where tenant_id = $1`, [ID.tL]));
    assert.equal(r.rowCount, 2);
  });
  await check("owner can still create and re-PIN staff from the dashboard", async () => {
    await as(client, ID.ownerL, () =>
      client.query(`insert into pos_staff (tenant_id, full_name, role, pin_hash) values ($1, 'New', 'staff', 'h')`, [ID.tL]));
    const r = await as(client, ID.ownerL, () =>
      client.query(`update pos_staff set pin_hash = 'h2' where tenant_id = $1 and full_name = 'New'`, [ID.tL]));
    assert.equal(r.rowCount, 1);
  });
  await check("verify_pos_pin accepts a dashboard PIN and rejects a deactivated cashier", async () => {
    const ok = await one(client, ID.ownerL, `select verify_pos_pin($1, $2, '4321') as r`, [ID.tL, deviceA]);
    assert.equal(ok.r.ok, true);
    assert.equal(ok.r.staff.full_name, "Cashier L");
    assert.equal(ok.r.staff.pin_hash, undefined);
    const fired = await one(client, ID.ownerL, `select verify_pos_pin($1, $2, '9999') as r`, [ID.tL, deviceA]);
    assert.equal(fired.r.ok, false);
  });
  await check("catalog snapshot works, ships no hashes and lists revoked staff", async () => {
    const r = await one(client, ID.cashierL, `select pos_catalog_snapshot(null, $1) as r`, [ID.tL]);
    const snap = r.r;
    assert.ok(snap.staff.length >= 1);
    assert.ok(snap.staff.every((s) => !("pin_hash" in s)));
    assert.equal(snap.staff.find((s) => s.auth_user_id === ID.cashierL).full_name, "Cashier L");
    assert.ok(snap.revoked_staff_ids.includes(ID.firedL));
    assert.ok(!snap.revoked_staff_ids.includes(ID.cashierL));
  });

  return results;
}
