import { describe, it, expect } from "vitest";

interface SimVariant {
  id: string;
  sku: string;
  catalogPrice: number;
  stock: number;
}

interface SimMovement {
  id: string;
  variant_id: string;
  qty_delta: number;
  reason: "sale" | "return";
  ref_id: string;
}

interface SimSyncOp {
  id: string;
  type: "sale" | "return";
  payload: {
    id: string;
    receipt_no: string;
    device_id: string;
    items: Array<{
      id: string;
      movement_id: string;
      variant_id: string;
      qty: number;
      unit_price: number;
    }>;
  };
}

class InMemoryPosSyncServer {
  variants = new Map<string, SimVariant>();
  sales = new Map<string, { id: string; receipt_no: string; anomalies: string[] }>();
  returns = new Map<string, { id: string; return_no: string }>();
  movements = new Map<string, SimMovement>();

  seedVariants(list: SimVariant[]) {
    for (const v of list) {
      this.variants.set(v.id, { ...v });
    }
  }

  // Mirrors phase6_pos_sync.sql pos_sync(batch jsonb) idempotent semantics
  posSync(batch: SimSyncOp[]) {
    return batch.map((op) => {
      if (op.type === "sale") {
        if (this.sales.has(op.payload.id)) {
          return { id: op.id, status: "duplicate" as const };
        }

        const anomalies: string[] = [];
        for (const item of op.payload.items) {
          const variant = this.variants.get(item.variant_id);
          if (variant && item.unit_price !== variant.catalogPrice) {
            anomalies.push(`price_mismatch:${item.variant_id}`);
          }

          // Idempotent movement insert (on conflict do nothing)
          if (!this.movements.has(item.movement_id)) {
            this.movements.set(item.movement_id, {
              id: item.movement_id,
              variant_id: item.variant_id,
              qty_delta: -item.qty,
              reason: "sale",
              ref_id: op.payload.receipt_no,
            });
            // Trigger updates cached stock (negative stock allowed)
            if (variant) {
              variant.stock -= item.qty;
            }
          }
        }

        this.sales.set(op.payload.id, {
          id: op.payload.id,
          receipt_no: op.payload.receipt_no,
          anomalies,
        });

        return { id: op.id, status: "inserted" as const, anomalies };
      }

      if (op.type === "return") {
        if (this.returns.has(op.payload.id)) {
          return { id: op.id, status: "duplicate" as const };
        }

        for (const item of op.payload.items) {
          if (!this.movements.has(item.movement_id)) {
            this.movements.set(item.movement_id, {
              id: item.movement_id,
              variant_id: item.variant_id,
              qty_delta: item.qty,
              reason: "return",
              ref_id: op.payload.receipt_no,
            });
            const variant = this.variants.get(item.variant_id);
            if (variant) {
              variant.stock += item.qty;
            }
          }
        }

        this.returns.set(op.payload.id, {
          id: op.payload.id,
          return_no: op.payload.receipt_no,
        });

        return { id: op.id, status: "inserted" as const, anomalies: [] };
      }

      return { id: op.id, status: "error" as const };
    });
  }
}

describe("Phase 3: Offline Sync & Idempotency (500-op 2-Device Replay)", () => {
  it("handles 500 offline operations across 2 devices and remains 100% idempotent on double replay", () => {
    const server = new InMemoryPosSyncServer();
    const initialVariants: SimVariant[] = [
      { id: "var-1", sku: "SKU-1", catalogPrice: 300, stock: 50 },
      { id: "var-2", sku: "SKU-2", catalogPrice: 500, stock: 20 },
      { id: "var-3", sku: "SKU-3", catalogPrice: 250, stock: 5 }, // Will go negative
      { id: "var-4", sku: "SKU-4", catalogPrice: 700, stock: 100 },
    ];
    server.seedVariants(initialVariants);

    const expectedDelta = new Map<string, number>([
      ["var-1", 0],
      ["var-2", 0],
      ["var-3", 0],
      ["var-4", 0],
    ]);

    const device1Ops: SimSyncOp[] = [];
    const device2Ops: SimSyncOp[] = [];
    let expectedSalesCount = 0;
    let expectedReturnsCount = 0;

    // Deterministic pseudo-random generator
    let seed = 42;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 1; i <= 500; i++) {
      const isDevice1 = i % 2 === 1;
      const prefix = isDevice1 ? "P1" : "P2";
      const seq = String(Math.ceil(i / 2)).padStart(5, "0");
      const isReturn = nextRand() < 0.15;
      const variantIdx = Math.floor(nextRand() * initialVariants.length);
      const variant = initialVariants[variantIdx];
      const qty = Math.floor(nextRand() * 3) + 1;

      const op: SimSyncOp = {
        id: `op-${i}`,
        type: isReturn ? "return" : "sale",
        payload: {
          id: `entity-${i}`,
          receipt_no: `${isReturn ? "RET-" : ""}${prefix}-${seq}`,
          device_id: isDevice1 ? "DEV-1" : "DEV-2",
          items: [
            {
              id: `item-${i}`,
              movement_id: `mov-${i}`,
              variant_id: variant.id,
              qty,
              unit_price: variant.catalogPrice,
            },
          ],
        },
      };

      if (isReturn) {
        expectedReturnsCount++;
        expectedDelta.set(variant.id, (expectedDelta.get(variant.id) ?? 0) + qty);
      } else {
        expectedSalesCount++;
        expectedDelta.set(variant.id, (expectedDelta.get(variant.id) ?? 0) - qty);
      }

      if (isDevice1) device1Ops.push(op);
      else device2Ops.push(op);
    }

    // 1. Reconnect both devices and sync
    const res1 = server.posSync(device1Ops);
    const res2 = server.posSync(device2Ops);

    expect(res1.every((r) => r.status === "inserted")).toBe(true);
    expect(res2.every((r) => r.status === "inserted")).toBe(true);

    // 2. Replay exact same batches TWICE (network drop before ACK simulation)
    const replay1 = [...server.posSync(device1Ops), ...server.posSync(device2Ops)];
    const replay2 = [...server.posSync(device1Ops), ...server.posSync(device2Ops)];

    expect(replay1.every((r) => r.status === "duplicate")).toBe(true);
    expect(replay2.every((r) => r.status === "duplicate")).toBe(true);

    // 3. Assert exact counts & stock match analytical ground truth
    expect(server.sales.size).toBe(expectedSalesCount);
    expect(server.returns.size).toBe(expectedReturnsCount);
    expect(server.movements.size).toBe(500);

    for (const initial of initialVariants) {
      const actual = server.variants.get(initial.id)!.stock;
      const expected = initial.stock + (expectedDelta.get(initial.id) ?? 0);
      expect(actual).toBe(expected);
    }
  });

  it("never rejects a physical sale for negative stock and flags price anomalies", () => {
    const server = new InMemoryPosSyncServer();
    server.seedVariants([{ id: "v-low", sku: "LOW-1", catalogPrice: 400, stock: 1 }]);

    const res = server.posSync([
      {
        id: "op-neg",
        type: "sale",
        payload: {
          id: "sale-neg",
          receipt_no: "P1-00001",
          device_id: "DEV-1",
          items: [
            {
              id: "item-neg",
              movement_id: "mov-neg",
              variant_id: "v-low",
              qty: 3, // Exceeds stock of 1 -> becomes -2
              unit_price: 350, // Differs from catalogPrice 400
            },
          ],
        },
      },
    ]);

    expect(res[0].status).toBe("inserted");
    expect(res[0].anomalies).toContain("price_mismatch:v-low");
    expect(server.variants.get("v-low")!.stock).toBe(-2);
  });
});
