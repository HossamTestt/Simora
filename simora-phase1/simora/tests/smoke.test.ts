import { describe, it, expect } from "vitest";
import { orderSchema, normalizePhone } from "../lib/validation";
import { VALID_STATUS_TRANSITIONS } from "../lib/orders/constants";
import { getPublicSettings } from "../lib/settings";

describe("Storefront & Admin Baseline Smoke Tests", () => {
  it("Storefront: orderSchema accepts valid COD order", () => {
    const validOrder = {
      full_name: "Baseline Tester",
      phone: "01012345678",
      zone_id: "123e4567-e89b-42d3-a456-426614174000",
      city: "Cairo",
      address: "123 Nile Street",
      payment_method: "cod" as const,
      items: [
        {
          variant_id: "987e6543-e21b-42d3-a456-426614174999",
          qty: 1,
        },
      ],
    };
    const res = orderSchema.safeParse(validOrder);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.payment_method).toBe("cod");
    }
  });

  it("Storefront: phone normalization works across Egyptian formats", () => {
    expect(normalizePhone("+201012345678")).toBe("01012345678");
    expect(normalizePhone("01123456789")).toBe("01123456789");
    expect(normalizePhone("٠١٢٣٤٥٦٧٨٩٠")).toBe("01234567890");
    expect(normalizePhone("01555555555")).toBe("01555555555");
  });

  it("Admin: status transitions map exists and preserves workflow", () => {
    expect(VALID_STATUS_TRANSITIONS.new).toContain("pending_confirmation");
    expect(VALID_STATUS_TRANSITIONS.confirmed).toContain("preparing");
    expect(VALID_STATUS_TRANSITIONS.preparing).toContain("ready_for_shipping");
    expect(VALID_STATUS_TRANSITIONS.ready_for_shipping).toContain("shipped");
    expect(VALID_STATUS_TRANSITIONS.shipped).toContain("delivered");
  });

  it("Settings: defaults provide required storefront fields", async () => {
    const s = await getPublicSettings();
    expect(s.brand).toBeDefined();
    expect(s.payments).toBeDefined();
    expect(s.lowStock).toBeGreaterThan(0);
  });
});
