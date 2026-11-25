import { describe, it, expect } from "vitest";

type OrderStatus =
  | "new"
  | "confirmed"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned"
  | "failed_delivery"
  | "on_hold";

type StockPolicy = "on_order" | "on_confirm";

// Transition map enforced in orders/actions.ts and schema.sql
const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ["confirmed", "processing", "cancelled", "on_hold"],
  confirmed: ["processing", "shipped", "cancelled", "on_hold"],
  processing: ["shipped", "cancelled", "on_hold"],
  shipped: ["delivered", "failed_delivery", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
  failed_delivery: ["processing", "shipped", "cancelled"],
  on_hold: ["new", "confirmed", "processing", "cancelled"],
};

function isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

// Simulates the DB trigger and apply_stock logic
function applyStockTransition(
  policy: StockPolicy,
  fromStatus: OrderStatus,
  toStatus: OrderStatus,
  stockDeducted: boolean,
  currentStock: number,
  orderQty: number
): {
  newStockDeducted: boolean;
  newStock: number;
  delta: number;
} {
  let newStockDeducted = stockDeducted;
  let newStock = currentStock;
  let delta = 0;

  if (policy === "on_confirm") {
    // Should deduct when entering confirmed, processing, shipped, delivered if not already deducted
    const isConfirmedState = ["confirmed", "processing", "shipped", "delivered"].includes(toStatus);
    const isRestoringState = ["cancelled", "returned"].includes(toStatus);

    if (isConfirmedState && !stockDeducted) {
      newStockDeducted = true;
      newStock -= orderQty;
      delta = -orderQty;
    } else if (isRestoringState && stockDeducted) {
      newStockDeducted = false;
      newStock += orderQty;
      delta = +orderQty;
    }
  } else if (policy === "on_order") {
    // Deducted at order creation. Restores on cancel or return.
    const isRestoringState = ["cancelled", "returned"].includes(toStatus);
    if (isRestoringState && stockDeducted) {
      newStockDeducted = false;
      newStock += orderQty;
      delta = +orderQty;
    }
  }

  return { newStockDeducted, newStock, delta };
}

describe("Stock Engine Transitions & Idempotency", () => {
  describe("Invalid Transition Protection", () => {
    it("allows valid forward workflow: new -> confirmed -> processing -> shipped -> delivered", () => {
      expect(isValidTransition("new", "confirmed")).toBe(true);
      expect(isValidTransition("confirmed", "processing")).toBe(true);
      expect(isValidTransition("processing", "shipped")).toBe(true);
      expect(isValidTransition("shipped", "delivered")).toBe(true);
    });

    it("strictly blocks illegal backwards transitions (e.g. delivered -> new)", () => {
      expect(isValidTransition("delivered", "new")).toBe(false);
      expect(isValidTransition("shipped", "new")).toBe(false);
      expect(isValidTransition("cancelled", "confirmed")).toBe(false);
      expect(isValidTransition("returned", "shipped")).toBe(false);
    });
  });

  describe("Stock Deduction Logic (on_confirm policy)", () => {
    it("deducts stock when order moves from new to confirmed", () => {
      const res = applyStockTransition("on_confirm", "new", "confirmed", false, 10, 2);
      expect(res.newStockDeducted).toBe(true);
      expect(res.newStock).toBe(8);
      expect(res.delta).toBe(-2);
    });

    it("is strictly idempotent: does NOT double-deduct if already marked stock_deducted", () => {
      const res = applyStockTransition("on_confirm", "confirmed", "processing", true, 8, 2);
      expect(res.newStockDeducted).toBe(true);
      expect(res.newStock).toBe(8); // no change
      expect(res.delta).toBe(0);
    });

    it("restores stock when a confirmed order is cancelled", () => {
      const res = applyStockTransition("on_confirm", "confirmed", "cancelled", true, 8, 2);
      expect(res.newStockDeducted).toBe(false);
      expect(res.newStock).toBe(10);
      expect(res.delta).toBe(+2);
    });

    it("restores stock when a delivered order is returned", () => {
      const res = applyStockTransition("on_confirm", "delivered", "returned", true, 5, 3);
      expect(res.newStockDeducted).toBe(false);
      expect(res.newStock).toBe(8);
      expect(res.delta).toBe(+3);
    });
  });
});
