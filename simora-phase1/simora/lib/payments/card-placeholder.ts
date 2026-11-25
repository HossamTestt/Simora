import type { PaymentProvider, PaymentOrderPayload, PaymentInitiationResult, PaymentVerificationResult } from "./types";

/**
 * Adapter interface placeholder for future automated gateways (Paymob, Kashier, ValU).
 * Real integration requires merchant API credentials configured in store settings.
 */
export class CardGatewayProvider implements PaymentProvider {
  id = "card";
  name = "Online Card Payment (Visa / Mastercard)";
  isAutomated = true;

  async initiatePayment(payload: PaymentOrderPayload): Promise<PaymentInitiationResult> {
    throw new Error(
      "Online card gateway is not yet integrated. Please enable Cash on Delivery, InstaPay, or Vodafone Cash in store settings."
    );
  }

  async verifyPayment(proofOrPayload: unknown): Promise<PaymentVerificationResult> {
    throw new Error("Online card verification not implemented.");
  }
}

