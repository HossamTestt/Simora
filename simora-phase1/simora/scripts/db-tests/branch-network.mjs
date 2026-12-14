// Real-Postgres scenario tests for phase 14 (branch network, permissions, transfer requests,
// cross-tenant stock guards). Executed by scripts/test-db.mjs after all migrations are applied.
// Every scenario runs as the `authenticated` role with a JWT `sub` claim, exactly like PostgREST.

import assert from "node:assert/strict";

const ID = {
  bizMain: "b0000000-0000-4000-8000-000000000001",
  bizOther: "b0000000-0000-4000-8000-000000000002",
  tA: "a0000000-0000-4000-8000-00000000000a",
  tB: "a0000000-0000-4000-8000-00000000000b",
  tC: "a0000000-0000-4000-8000-00000000000c",
  ownerA: "c0000000-0000-4000-8000-0000000000a1",
  cashierA: "c0000000-0000-4000-8000-0000000000a2",
  salesRepA: "c0000000-0000-4000-8000-0000000000a3",
  ownerB: "c0000000-0000-4000-8000-0000000000b1",
  cashierB: "c0000000-0000-4000-8000-0000000000b2",
  ownerC: "c0000000-0000-4000-8000-0000000000c1",
  outsider: "c0000000-0000-4000-8000-0000000000f1",
};

async function seed(client) {
  const users = Object.entries(ID).filter(([k]) => /^(owner|cashier|salesRep|outsider)/.test(k));
  for (const [name, id] of users) {
    await client.query("insert into auth.users (id, email) values ($1, $2) on conflict do nothing", [id, `${name}@test.local`]);
  }
  await client.query(
    `insert into businesses (id, name) values ($1, 'Giza Fashion'), ($2, 'Other Client') on conflict do nothing`,
    [ID.bizMain, ID.bizOther]
  );
  await client.query(
    `insert into tenants (id, slug, name, status, business_id) values
       ($1, 'giza-a', 'Giza A', 'active', $4),
       ($2, 'giza-b', 'Giza B', 'active', $4),
       ($3, 'other-c', 'Other C', 'active', $5)
     on conflict do nothing`,
    [ID.tA, ID.tB, ID.tC, ID.bizMain, ID.bizOther]
  );
  const members = [
    [ID.tA, ID.ownerA, "owner", "{}", null],
    [ID.tA, ID.cashierA, "staff", '{"pos_sell":true,"pos_shift_handover":true}', "cashier"],
    [ID.tA, ID.salesRepA, "staff", '{"pos_sell":true,"request_transfers":true}', "sales_rep"],
    [ID.tB, ID.ownerB, "owner", "{}", null],
    [ID.tB, ID.cashierB, "staff", '{"pos_sell":true}', "cashier"],
    [ID.tC, ID.ownerC, "owner", "{}", null],
  ];
  for (const [t, u, role, perms, job] of members) {
    await client.query(
      `insert into tenant_members (tenant_id, user_id, role, permissions, job_title) values ($1, $2, $3, $4::jsonb, $5)
       on conflict (tenant_id, user_id) do nothing`,
      [t, u, role, perms, job]
    );
  }

  const variants = {};
  const mk = async (key, tenant, slug, nameAr, size, color, opening) => {
    const { rows: [p] } = await client.query(
      `insert into products (tenant_id, slug, name_ar, name_en, price) values ($1, $2, $3, $3, 500) returning id`,
      [tenant, slug, nameAr]
    );
    const { rows: [v] } = await client.query(
      `insert into product_variants (tenant_id, product_id, size, color, stock) values ($1, $2, $3, $4, 0) returning id`,
      [tenant, p.id, size, color]
    );
    if (opening > 0) {
      await client.query(
        `insert into stock_movements (tenant_id, variant_id, qty_delta, reason, ref_id) values ($1, $2, $3, 'opening_stock', 'test')`,
        [tenant, v.id, opening]
      );
    }
    variants[key] = v.id;
  };
  await mk("aShirt", ID.tA, "shirt-a", "قميص", "M", "Black", 5);
  await mk("bShirt", ID.tB, "shirt-b", "قميص", "M", "Black", 10);
  await mk("bJeans", ID.tB, "jeans-b", "جينز", "32", "Blue", 4);
  await mk("cShirt", ID.tC, "shirt-c", "قميص", "M", "Black", 10);
  return variants;
}

async function as(client, userId, fn) {
  await client.query("begin");
  try {
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await client.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    const out = await fn();
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}

async function expectError(client, userId, sql, params, pattern) {
  await assert.rejects(() => as(client, userId, () => client.query(sql, params)), pattern, `${sql} should fail with ${pattern}`);
}

async function stockOf(client, variantId) {
  const { rows } = await client.query("select stock from product_variants where id = $1", [variantId]);
  return rows[0]?.stock;
}

export async function runBranchNetworkTests(client) {
  const v = await seed(client);
  const results = [];
  const check = async (name, fn) => {
    await fn();
    results.push(name);
  };

  // ── A. Cross-tenant stock P0 ────────────────────────────────────────────
  await check("owner A cannot insert a stock movement on branch B's variant", () =>
    expectError(
      client, ID.ownerA,
      `insert into stock_movements (tenant_id, variant_id, qty_delta, reason) values ($1, $2, 50, 'adjustment')`,
      [ID.tA, v.bShirt], /cross_tenant_stock_movement/
    ));
  await check("owner A cannot adjust_variant_stock on branch B's variant", () =>
    expectError(client, ID.ownerA, `select adjust_variant_stock($1, 99, 'x')`, [v.bShirt], /forbidden/));
  await check("cashier A cannot adjust stock in own branch", () =>
    expectError(client, ID.cashierA, `select adjust_variant_stock($1, 99, 'x')`, [v.aShirt], /forbidden/));
  await check("owner A can adjust stock in own branch and ledger stays consistent", async () => {
    await as(client, ID.ownerA, () => client.query(`select adjust_variant_stock($1, 6, 'recount')`, [v.aShirt]));
    assert.equal(await stockOf(client, v.aShirt), 6);
  });
  await check("stocktake cannot touch another tenant's variant", () =>
    expectError(
      client, ID.ownerA, `select reconcile_stocktake($1, 'x', $2::jsonb)`,
      [ID.tA, JSON.stringify([{ variant_id: v.bShirt, counted_qty: 0 }])], /cross_tenant_variant/
    ));
  await check("stocktake cannot be reconciled for a tenant the caller does not manage", () =>
    expectError(
      client, ID.ownerA, `select reconcile_stocktake($1, 'x', $2::jsonb)`,
      [ID.tB, JSON.stringify([{ variant_id: v.bShirt, counted_qty: 0 }])], /forbidden/
    ));
  await check("stocktake uses live stock for the delta", async () => {
    const { rows: [r] } = await as(client, ID.ownerA, () =>
      client.query(`select reconcile_stocktake($1, 'count', $2::jsonb) as r`, [
        ID.tA, JSON.stringify([{ variant_id: v.aShirt, counted_qty: 5, expected_qty: 999 }]),
      ])
    );
    assert.equal(r.r.adjusted, 1);
    assert.equal(await stockOf(client, v.aShirt), 5);
  });
  await check("cashier cannot create branches (edit_inventory required)", () =>
    expectError(
      client, ID.cashierA, `insert into branches (tenant_id, name, code) values ($1, 'X', 'X1')`, [ID.tA],
      /row-level security/
    ));

  // ── D. Sibling discovery ───────────────────────────────────────────────
  await check("list_sibling_branches returns only same-business branches", async () => {
    const { rows } = await as(client, ID.ownerA, () => client.query(`select * from list_sibling_branches($1)`, [ID.tA]));
    assert.deepEqual(rows.map((r) => r.id), [ID.tB]);
  });
  await check("outsider cannot list another tenant's siblings", () =>
    expectError(client, ID.ownerC, `select * from list_sibling_branches($1)`, [ID.tA], /forbidden/));
  await check("non-sibling catalog search is blocked", () =>
    expectError(client, ID.ownerA, `select * from search_sibling_variants($1, $2)`, [ID.tA, ID.tC], /not_sibling_branch/));
  await check("cashier without request_transfers cannot search siblings", () =>
    expectError(client, ID.cashierA, `select * from search_sibling_variants($1, $2)`, [ID.tA, ID.tB], /forbidden/));
  await check("sales rep with request_transfers can search sibling catalog", async () => {
    const { rows } = await as(client, ID.salesRepA, () =>
      client.query(`select * from search_sibling_variants($1, $2, 'جينز')`, [ID.tA, ID.tB])
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].variant_id, v.bJeans);
  });
  await check("tenant owner cannot re-link their tenant to another business", async () => {
    const { rowCount } = await as(client, ID.ownerA, () =>
      client.query(`update tenants set business_id = $1 where id = $2`, [ID.bizOther, ID.tA])
    );
    assert.equal(rowCount, 0);
  });

  // ── E. Transfer requests ───────────────────────────────────────────────
  const create = (user, tenant, source, items) =>
    as(client, user, () =>
      client.query(`select create_branch_transfer_request($1, $2, $3::jsonb, 'need for customer') as r`, [
        tenant, source, JSON.stringify(items),
      ])
    ).then((res) => res.rows[0].r);

  await check("request to a non-sibling branch is blocked", () =>
    assert.rejects(() => create(ID.ownerA, ID.tA, ID.tC, [{ source_variant_id: v.cShirt, qty: 1 }]), /not_sibling_branch/));
  await check("request cannot reference a variant of a third tenant", () =>
    assert.rejects(() => create(ID.ownerA, ID.tA, ID.tB, [{ source_variant_id: v.cShirt, qty: 1 }]), /cross_tenant_variant/));
  await check("request on behalf of another tenant is blocked", () =>
    assert.rejects(() => create(ID.ownerC, ID.tA, ID.tB, [{ source_variant_id: v.bShirt, qty: 1 }]), /forbidden/));
  await check("direct REST insert into transfer requests is denied", () =>
    expectError(
      client, ID.ownerA,
      `insert into branch_transfer_requests (request_no, business_id, requesting_tenant_id, source_tenant_id) values ('X', $1, $2, $3)`,
      [ID.bizMain, ID.tA, ID.tB], /permission denied/
    ));

  const req1 = await create(ID.ownerA, ID.tA, ID.tB, [
    { source_variant_id: v.bShirt, qty: 3 },
    { source_variant_id: v.bJeans, qty: 2 },
  ]);
  results.push("owner A created a request to sibling branch B");

  await check("third-party tenant cannot see the request", async () => {
    const { rows } = await as(client, ID.ownerC, () => client.query(`select id from branch_transfer_requests`));
    assert.equal(rows.length, 0);
  });
  await check("both branches can see the request", async () => {
    const a = await as(client, ID.ownerA, () => client.query(`select id from branch_transfer_requests where id = $1`, [req1.id]));
    const b = await as(client, ID.ownerB, () => client.query(`select id from branch_transfer_requests where id = $1`, [req1.id]));
    assert.equal(a.rows.length, 1);
    assert.equal(b.rows.length, 1);
  });
  await check("requester cannot approve its own request", () =>
    expectError(client, ID.ownerA, `select decide_branch_transfer_request($1, true)`, [req1.id], /forbidden/));
  await check("cashier of source branch cannot approve", () =>
    expectError(client, ID.cashierB, `select decide_branch_transfer_request($1, true)`, [req1.id], /forbidden/));
  await check("receiving before approval is blocked", () =>
    expectError(client, ID.ownerA, `select receive_branch_transfer_request($1)`, [req1.id], /invalid_status/));

  await check("source owner approval deducts source stock", async () => {
    await as(client, ID.ownerB, () => client.query(`select decide_branch_transfer_request($1, true, 'ok')`, [req1.id]));
    assert.equal(await stockOf(client, v.bShirt), 7);
    assert.equal(await stockOf(client, v.bJeans), 2);
  });
  await check("double approval is rejected", () =>
    expectError(client, ID.ownerB, `select decide_branch_transfer_request($1, true)`, [req1.id], /invalid_status/));
  await check("source owner cannot mark the request received", () =>
    expectError(client, ID.ownerB, `select receive_branch_transfer_request($1)`, [req1.id], /forbidden/));
  await check("receipt adds stock to matched variant and creates missing ones", async () => {
    const { rows: [r] } = await as(client, ID.ownerA, () =>
      client.query(`select receive_branch_transfer_request($1) as r`, [req1.id])
    );
    assert.equal(r.r.created_variants, 1);
    assert.equal(await stockOf(client, v.aShirt), 8);
    const { rows } = await client.query(
      `select pv.stock, pv.barcode from product_variants pv join products p on p.id = pv.product_id
       where pv.tenant_id = $1 and p.name_ar = 'جينز'`,
      [ID.tA]
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].stock, 2);
    assert.match(rows[0].barcode, /^200\d{10}$/);
  });
  await check("double receipt is rejected", () =>
    expectError(client, ID.ownerA, `select receive_branch_transfer_request($1)`, [req1.id], /invalid_status/));

  const req2 = await create(ID.salesRepA, ID.tA, ID.tB, [{ source_variant_id: v.bShirt, qty: 100 }]);
  await check("approval fails atomically on insufficient stock", async () => {
    await expectError(client, ID.ownerB, `select decide_branch_transfer_request($1, true)`, [req2.id], /insufficient_stock/);
    const { rows } = await client.query(`select status from branch_transfer_requests where id = $1`, [req2.id]);
    assert.equal(rows[0].status, "pending");
    assert.equal(await stockOf(client, v.bShirt), 7);
  });
  await check("source owner can reject", async () => {
    await as(client, ID.ownerB, () => client.query(`select decide_branch_transfer_request($1, false, 'no stock')`, [req2.id]));
    const { rows } = await client.query(`select status, decision_note from branch_transfer_requests where id = $1`, [req2.id]);
    assert.equal(rows[0].status, "rejected");
    assert.equal(rows[0].decision_note, "no stock");
  });

  const req3 = await create(ID.ownerA, ID.tA, ID.tB, [{ source_variant_id: v.bShirt, qty: 1 }]);
  await check("source branch cannot cancel a request", () =>
    expectError(client, ID.ownerB, `select cancel_branch_transfer_request($1)`, [req3.id], /forbidden/));
  await check("requester can cancel a pending request", async () => {
    await as(client, ID.ownerA, () => client.query(`select cancel_branch_transfer_request($1)`, [req3.id]));
    const { rows } = await client.query(`select status from branch_transfer_requests where id = $1`, [req3.id]);
    assert.equal(rows[0].status, "cancelled");
  });

  await check("suspended sibling cannot receive new requests", async () => {
    await client.query(`update tenants set status = 'suspended' where id = $1`, [ID.tB]);
    try {
      await assert.rejects(() => create(ID.ownerA, ID.tA, ID.tB, [{ source_variant_id: v.bShirt, qty: 1 }]), /not_sibling_branch/);
    } finally {
      await client.query(`update tenants set status = 'active' where id = $1`, [ID.tB]);
    }
  });

  await check("ledger stays consistent after all transfers", async () => {
    const { rows } = await client.query(`select count(*)::int as n from verify_stock_ledger_integrity()`);
    assert.equal(rows[0].n, 0);
  });

  return results;
}
