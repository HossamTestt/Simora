import { describe, it, expect } from "vitest";
import { normalizePhone } from "../lib/validation";

type MockOrder = {
  order_number: string;
  customer_phone: string; // stored normalized: 010XXXXXXXX
  status: string;
};

function verifyOrderTrackingAccess(order: MockOrder, inputOrderNumber: string, inputPhone: string): {
  authorized: boolean;
  error?: string;
} {
  if (order.order_number.toUpperCase() !== inputOrderNumber.trim().toUpperCase()) {
    return { authorized: false, error: "not_found" };
  }

  const normalizedInput = normalizePhone(inputPhone);
  if (!normalizedInput) {
    return { authorized: false, error: "invalid_phone_format" };
  }

  if (order.customer_phone !== normalizedInput) {
    return { authorized: false, error: "phone_mismatch" };
  }

  return { authorized: true };
}

describe("Order Tracking Phone Security Verification", () => {
  const sampleOrder: MockOrder = {
    order_number: "SIM-2026-0042",
    customer_phone: "01012345678",
    status: "shipped",
  };

  it("authorizes tracking when order number and phone match exactly", () => {
    const res = verifyOrderTrackingAccess(sampleOrder, "SIM-2026-0042", "01012345678");
    expect(res.authorized).toBe(true);
  });

  it("authorizes tracking across different valid phone formats (+20, spaces, Arabic-Indic)", () => {
    // International prefix +20
    expect(verifyOrderTrackingAccess(sampleOrder, "SIM-2026-0042", "+201012345678").authorized).toBe(true);
    // Spaces and dashes
    expect(verifyOrderTrackingAccess(sampleOrder, "SIM-2026-0042", " 010-1234-5678 ").authorized).toBe(true);
    // Arabic-Indic digits
    expect(verifyOrderTrackingAccess(sampleOrder, "sim-2026-0042", "٠١٠١٢٣٤٥٦٧٨").authorized).toBe(true);
  });

  it("strictly rejects tracking attempt when wrong phone number is provided", () => {
    const res = verifyOrderTrackingAccess(sampleOrder, "SIM-2026-0042", "01099999999");
    expect(res.authorized).toBe(false);
    expect(res.error).toBe("phone_mismatch");
  });

  it("rejects invalid or malformed phone formats", () => {
    const res = verifyOrderTrackingAccess(sampleOrder, "SIM-2026-0042", "not-a-number");
    expect(res.authorized).toBe(false);
    expect(res.error).toBe("invalid_phone_format");
  });
});
