import type { PaymentProvider, PaymentOrderPayload, PaymentInitiationResult, PaymentVerificationResult } from "./types";

export class InstaPayPaymentProvider implements PaymentProvider {
  id = "instapay";
  name = "InstaPay Egypt (IPN)";
  isAutomated = false;

  async initiatePayment(payload: PaymentOrderPayload): Promise<PaymentInitiationResult> {
    return {
      success: true,
      paymentMethod: "instapay",
      instructions: "Transfer order total to store InstaPay address and upload transfer confirmation screenshot.",
      requiresManualVerification: true,
    };
  }

  async verifyPayment(proofOrPayload: unknown): Promise<PaymentVerificationResult> {
    // Verified manually by staff in /admin/orders/[id] via uploaded screenshot
    return {
      paid: true,
      verifiedAt: new Date(),
      rawResponse: proofOrPayload,
    };
  }
}

