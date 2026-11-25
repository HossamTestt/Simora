import type { PaymentProvider, PaymentOrderPayload, PaymentInitiationResult, PaymentVerificationResult } from "./types";

export class CodPaymentProvider implements PaymentProvider {
  id = "cod";
  name = "Cash on Delivery";
  isAutomated = false;

  async initiatePayment(payload: PaymentOrderPayload): Promise<PaymentInitiationResult> {
    return {
      success: true,
      paymentMethod: "cod",
      instructions: "Pay in cash upon arrival of courier shipment.",
      requiresManualVerification: false,
    };
  }

  async verifyPayment(proofOrPayload: unknown): Promise<PaymentVerificationResult> {
    return {
      paid: true,
      verifiedAt: new Date(),
      rawResponse: proofOrPayload,
    };
  }
}

