import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import SettingsManager from "./SettingsManager";
import { resolveBrandTheme } from "@/lib/brand-theme";

export default async function AdminSettingsPage() {
  const session = await requireAdmin();
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("settings")
    .select("key, value")
    .eq("tenant_id", session.tenantId);

  const map = new Map<string, any>();
  (rows || []).forEach((r) => {
    let val = r.value;
    if (typeof val === "string" && (val.startsWith('"') || val.startsWith("{") || val.startsWith("["))) {
      try {
        val = JSON.parse(val);
      } catch {
        // keep string
      }
    }
    map.set(r.key, val);
  });

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Store & System Configuration</h1>
        <p className="text-xs text-muted mt-1">
          Manage brand identity, thermal receipts, enabled modules (Storefront, POS, Shipping, Promotions), payment gateways, and stock policies
        </p>
      </div>

      <SettingsManager
        brand={map.get("brand_name") || session.tenantName || "SIMORA"}
        receiptHeader={map.get("receipt_header") || ""}
        receiptFooter={map.get("receipt_footer") || "شكراً لتسوقكم معنا"}
        returnPolicy={map.get("return_policy") || "الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة"}
        paperWidth={Number(map.get("paper_width") || 80)}
        whatsapp={map.get("whatsapp_number") || ""}
        stockPolicy={map.get("stock_policy") || "on_confirm"}
        lowStockThreshold={Number(map.get("low_stock_threshold") || 5)}
        social={map.get("social_links") || {}}
        payments={map.get("payment_methods_enabled") || { cod: true, instapay: true, vodafone_cash: true }}
        instapay={map.get("instapay_details") || {}}
        vodafone={map.get("vodafone_cash_details") || {}}
        brandTheme={resolveBrandTheme(map.get("brand_theme"))}
        modules={map.get("enabled_modules") || { storefront: true, pos: true, shipping: true, promotions: true, reviews: true }}
      />
    </div>
  );
}
