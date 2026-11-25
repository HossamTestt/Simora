import { dbAdmin } from "./db";

export type EnabledModules = {
  storefront: boolean;
  pos: boolean;
  shipping: boolean;
  promotions: boolean;
  reviews: boolean;
};

export type PublicSettings = {
  brand: string;
  whatsapp: string;
  social: { instagram?: string; facebook?: string; tiktok?: string };
  payments: Record<string, boolean>;
  instapay: { handle?: string; account_name?: string; instructions_ar?: string; instructions_en?: string };
  vodafone: { number?: string; account_name?: string; instructions_ar?: string; instructions_en?: string };
  lowStock: number;
  modules: EnabledModules;
};

const defaultModules: EnabledModules = {
  storefront: true,
  pos: true,
  shipping: true,
  promotions: true,
  reviews: true,
};

const defaults: PublicSettings = {
  brand: "SIMORA",
  whatsapp: "",
  social: {},
  payments: { cod: true, instapay: false, vodafone_cash: false },
  instapay: {},
  vodafone: {},
  lowStock: 5,
  modules: defaultModules,
};

/** Only whitelisted, non-sensitive settings are exposed to pages. */
export async function getPublicSettings(): Promise<PublicSettings> {
  const db = dbAdmin();
  if (!db) return defaults;
  const { data } = await db
    .from("settings")
    .select("key,value")
    .in("key", [
      "brand_name",
      "whatsapp_number",
      "social_links",
      "payment_methods_enabled",
      "instapay_details",
      "vodafone_cash_details",
      "low_stock_threshold",
      "enabled_modules",
    ]);
  const m: Record<string, unknown> = {};
  for (const r of data ?? []) m[r.key] = r.value;

  let parsedModules = defaultModules;
  if (m.enabled_modules) {
    let raw = m.enabled_modules;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {}
    }
    if (typeof raw === "object" && raw !== null) {
      parsedModules = { ...defaultModules, ...(raw as Partial<EnabledModules>) };
    }
  }

  return {
    brand: (m.brand_name as string) || defaults.brand,
    whatsapp: ((m.whatsapp_number as string) || "").replace(/\D/g, ""),
    social: (m.social_links as PublicSettings["social"]) || {},
    payments: (m.payment_methods_enabled as Record<string, boolean>) || defaults.payments,
    instapay: (m.instapay_details as PublicSettings["instapay"]) || {},
    vodafone: (m.vodafone_cash_details as PublicSettings["vodafone"]) || {},
    lowStock: Number(m.low_stock_threshold ?? 5),
    modules: parsedModules,
  };
}
