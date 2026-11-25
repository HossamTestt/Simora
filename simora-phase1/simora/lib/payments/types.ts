export interface PaymentOrderPayload {
  orderNumber: number;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  customerName: string;
  phone: string;
  currency: string;
}

export interface PaymentInitiationResult {
  success: boolean;
  paymentMethod: string;
  redirectUrl?: string;
  instructions?: string;
  transactionRef?: string;
  requiresManualVerification: boolean;
}

export interface PaymentVerificationResult {
  paid: boolean;
  transactionId?: string;
  verifiedAt: Date;
  rawResponse?: unknown;
}

export interface PaymentProvider {
  id: string;
  name: string;
  isAutomated: boolean;
  initiatePayment(payload: PaymentOrderPayload): Promise<PaymentInitiationResult>;
  verifyPayment(proofOrPayload: unknown): Promise<PaymentVerificationResult>;
}

