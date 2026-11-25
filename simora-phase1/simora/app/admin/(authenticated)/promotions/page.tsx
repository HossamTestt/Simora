import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import PromotionsManager from "./PromotionsManager";

export default async function AdminPromotionsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data: promos } = await supabase
    .from("promo_codes")
    .select("*")
    .order("created_at", { ascending: false });

  const { data: redemptions } = await supabase
    .from("promo_redemptions")
    .select("promo_code_id, amount");

  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("*")
    .order("starts_at", { ascending: false });

  // Calculate performance per promo code
  const discountByPromo = new Map<string, number>();
  (redemptions || []).forEach((r) => {
    if (r.promo_code_id) {
      discountByPromo.set(
        r.promo_code_id,
        (discountByPromo.get(r.promo_code_id) || 0) + Number(r.amount)
      );
    }
  });

  const formattedPromos = (promos || []).map((p) => ({
    ...p,
    performance: {
      totalDiscount: discountByPromo.get(p.id) || 0,
      totalRevenue: 0,
    },
  }));

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Promotions & Discount Campaigns</h1>
        <p className="text-xs text-muted mt-1">
          Create trackable coupon codes, set spending minimums and caps, and run automatic storewide sales
        </p>
      </div>

      <PromotionsManager promos={formattedPromos} campaigns={campaigns || []} />
    </div>
  );
}

