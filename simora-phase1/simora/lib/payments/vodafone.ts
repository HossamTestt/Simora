import type { PaymentProvider, PaymentOrderPayload, PaymentInitiationResult, PaymentVerificationResult } from "./types";

export class VodafoneCashPaymentProvider implements PaymentProvider {
  id = "vodafone_cash";
  name = "Vodafone Cash Wallet";
  isAutomated = false;

  async initiatePayment(payload: PaymentOrderPayload): Promise<PaymentInitiationResult> {
    return {
      success: true,
      paymentMethod: "vodafone_cash",
      instructions: "Transfer to store wallet number and submit confirmation SMS or screenshot.",
      requiresManualVerification: true,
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

