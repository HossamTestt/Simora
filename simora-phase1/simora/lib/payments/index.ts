import { CodPaymentProvider } from "./cod";
import { InstaPayPaymentProvider } from "./instapay";
import { VodafoneCashPaymentProvider } from "./vodafone";
import { CardGatewayProvider } from "./card-placeholder";
import type { PaymentProvider } from "./types";

export * from "./types";

const registry = new Map<string, PaymentProvider>([
  ["cod", new CodPaymentProvider()],
  ["instapay", new InstaPayPaymentProvider()],
  ["vodafone_cash", new VodafoneCashPaymentProvider()],
  ["card", new CardGatewayProvider()],
]);

export function getPaymentProvider(method: string): PaymentProvider {
  const provider = registry.get(method);
  if (!provider) {
    throw new Error(`Unsupported payment method: ${method}`);
  }
  return provider;
}

