import { dbPublic } from "@/lib/db";
import { getLang } from "@/lib/lang";
import { getDict } from "@/lib/i18n";
import { getPublicSettings } from "@/lib/settings";
import { SetupNotice } from "@/components/Chrome";
import CheckoutForm, { type Zone } from "@/components/CheckoutForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const t = getDict(await getLang());
  const db = dbPublic();
  if (!db) return <SetupNotice t={t} />;
  const [{ data }, s] = await Promise.all([
    db
      .from("shipping_zones")
      .select("id,governorate_ar,governorate_en,fee,free_shipping_threshold,estimated_days_min,estimated_days_max")
      .eq("is_active", true)
      .is("area", null)
      .order("governorate_en"),
    getPublicSettings(),
  ]);
  const zones = (data ?? []).map((z) => ({
    ...z,
    fee: Number(z.fee),
    free_shipping_threshold: z.free_shipping_threshold == null ? null : Number(z.free_shipping_threshold),
  })) as Zone[];
  return <CheckoutForm zones={zones} settings={{ payments: s.payments, instapay: s.instapay, vodafone: s.vodafone }} />;
}
