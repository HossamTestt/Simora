import { describe, it, expect } from "vitest";

type PromoRule = {
  code: string;
  type: "percent" | "fixed";
  value: number;
  min_order_amount: number;
  max_discount_cap: number | null;
  starts_at: string | null;
  expires_at: string | null;
  total_uses_limit: number | null;
  used_count: number;
  is_active: boolean;
};

// Pure JavaScript replica of the SQL validate_promo_code logic to test unit calculation accuracy
function calculatePromoDiscount(promo: PromoRule, subtotal: number, now: Date = new Date()): {
  valid: boolean;
  error?: string;
  discount: number;
} {
  if (!promo.is_active) {
    return { valid: false, error: "inactive", discount: 0 };
  }

  if (promo.starts_at && now < new Date(promo.starts_at)) {
    return { valid: false, error: "not_started", discount: 0 };
  }

  if (promo.expires_at && now > new Date(promo.expires_at)) {
    return { valid: false, error: "expired", discount: 0 };
  }

  if (promo.total_uses_limit !== null && promo.used_count >= promo.total_uses_limit) {
    return { valid: false, error: "usage_limit_reached", discount: 0 };
  }

  if (subtotal < promo.min_order_amount) {
    return { valid: false, error: "min_order_not_met", discount: 0 };
  }

  let discount = 0;
  if (promo.type === "percent") {
    discount = Math.round((subtotal * (promo.value / 100)) * 100) / 100;
  } else {
    discount = Math.min(promo.value, subtotal);
  }

  if (promo.max_discount_cap !== null && promo.max_discount_cap > 0) {
    discount = Math.min(discount, promo.max_discount_cap);
  }

  return { valid: true, discount };
}

describe("Promo Code Validation & Calculation Engine", () => {
  const basePromo: PromoRule = {
    code: "SAVE20",
    type: "percent",
    value: 20, // 20%
    min_order_amount: 500,
    max_discount_cap: 300,
    starts_at: "2026-01-01T00:00:00Z",
    expires_at: "2026-12-31T23:59:59Z",
    total_uses_limit: 100,
    used_count: 5,
    is_active: true,
  };

  it("calculates percentage discount accurately within limits", () => {
    // 20% of 1000 = 200 (less than 300 cap)
    const res = calculatePromoDiscount(basePromo, 1000, new Date("2026-06-01"));
    expect(res.valid).toBe(true);
    expect(res.discount).toBe(200);
  });

  it("enforces max discount cap strictly", () => {
    // 20% of 2500 = 500, but cap is 300
    const res = calculatePromoDiscount(basePromo, 2500, new Date("2026-06-01"));
    expect(res.valid).toBe(true);
    expect(res.discount).toBe(300);
  });

  it("rejects promo when order subtotal is below minimum order amount", () => {
    // Subtotal 400 < min 500
    const res = calculatePromoDiscount(basePromo, 400, new Date("2026-06-01"));
    expect(res.valid).toBe(false);
    expect(res.error).toBe("min_order_not_met");
    expect(res.discount).toBe(0);
  });

  it("rejects expired promo code", () => {
    const expiredPromo: PromoRule = {
      ...basePromo,
      expires_at: "2026-05-01T00:00:00Z",
    };
    const res = calculatePromoDiscount(expiredPromo, 1000, new Date("2026-06-01"));
    expect(res.valid).toBe(false);
    expect(res.error).toBe("expired");
  });

  it("rejects promo when total uses limit is exhausted", () => {
    const maxedPromo: PromoRule = {
      ...basePromo,
      total_uses_limit: 50,
      used_count: 50,
    };
    const res = calculatePromoDiscount(maxedPromo, 1000, new Date("2026-06-01"));
    expect(res.valid).toBe(false);
    expect(res.error).toBe("usage_limit_reached");
  });

  it("supports fixed amount discounts accurately without exceeding order total", () => {
    const fixedPromo: PromoRule = {
      ...basePromo,
      type: "fixed",
      value: 150,
      min_order_amount: 100,
      max_discount_cap: null,
    };
    const res = calculatePromoDiscount(fixedPromo, 500, new Date("2026-06-01"));
    expect(res.valid).toBe(true);
    expect(res.discount).toBe(150);
  });
});
