import { describe, it, expect } from "vitest";
import { orderSchema, normalizePhone } from "../lib/validation";

describe("Checkout & Order Validation (COD)", () => {
  it("normalizes standard Egyptian phone formats correctly", () => {
    expect(normalizePhone("01012345678")).toBe("01012345678");
    expect(normalizePhone("+201123456789")).toBe("01123456789");
    expect(normalizePhone("201234567890")).toBe("01234567890");
    expect(normalizePhone(" 015 1234 5678 ")).toBe("01512345678");
  });

  it("rejects invalid Egyptian phone numbers", () => {
    expect(normalizePhone("01312345678")).toBeNull(); // 013 is landline (Qalyubia), not mobile
    expect(normalizePhone("0223456789")).toBeNull();  // Cairo landline
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("abcdefghijk")).toBeNull();
  });

  it("successfully validates a valid COD order payload", () => {
    const validOrder = {
      full_name: "Youssef Ahmed",
      phone: "01098765432",
      alt_phone: "01123456789",
      zone_id: "123e4567-e89b-42d3-a456-426614174000",
      city: "New Cairo",
      address: "Building 42, Street 90 South, Apt 4",
      notes: "Please call before arrival",
      payment_method: "cod" as const,
      promo_code: "WELCOME10",
      items: [
        {
          variant_id: "987e6543-e21b-42d3-a456-426614174999",
          qty: 2,
        },
      ],
    };

    const res = orderSchema.safeParse(validOrder);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.payment_method).toBe("cod");
      expect(res.data.phone).toBe("01098765432");
      expect(res.data.items).toHaveLength(1);
    }
  });

  it("fails validation when required fields are missing or invalid", () => {
    // Missing items
    const noItems = {
      full_name: "Farida Omar",
      phone: "01234567890",
      zone_id: "123e4567-e89b-42d3-a456-426614174000",
      city: "Giza",
      address: "Dokki St",
      payment_method: "cod",
      items: [],
    };
    expect(orderSchema.safeParse(noItems).success).toBe(false);

    // Invalid payment method
    const badPayment = {
      ...noItems,
      items: [{ variant_id: "987e6543-e21b-42d3-a456-426614174999", qty: 1 }],
      payment_method: "paypal", // unsupported
    };
    expect(orderSchema.safeParse(badPayment).success).toBe(false);
  });
});
