import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import ShippingManager from "./ShippingManager";

export default async function AdminShippingPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data: zones } = await supabase
    .from("shipping_zones")
    .select("*")
    .order("governorate_en");

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Shipping Rates & Zones</h1>
        <p className="text-xs text-muted mt-1">
          Adjust delivery fees, free-shipping thresholds, and expected delivery days per governorate without code changes
        </p>
      </div>

      <ShippingManager zones={zones || []} />
    </div>
  );
}

