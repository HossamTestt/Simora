import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import BarcodeLabels from "./BarcodeLabels";

export default async function LabelsPage() {
  const session = await requireStaff();
  const lang = await getLang();
  const supabase = await createClient();

  const { data: rawVariants } = await supabase
    .from("product_variants")
    .select(`
      id, sku, barcode, size, color, stock,
      products (name_en, name_ar, price, sale_price)
    `)
    .eq("tenant_id", session.tenantId)
    .not("barcode", "is", null)
    .neq("barcode", "");

  let logoUrl: string | null = null;
  try {
    const { data: logoSetting } = await supabase
      .from("settings")
      .select("value")
      .eq("tenant_id", session.tenantId)
      .eq("key", "store_logo_url")
      .maybeSingle();
    if (logoSetting?.value && typeof logoSetting.value === "string") {
      logoUrl = logoSetting.value;
    }
  } catch {
    logoUrl = null;
  }

  const shopName = session.tenantName || "SIMORA";
  if (!logoUrl && shopName.toLowerCase().includes("samaka")) {
    logoUrl = "/samaka-logo.svg";
  }

  const variants = (rawVariants || []).map((v) => {
    const p = Array.isArray(v.products) ? v.products[0] : v.products;
    return {
      id: v.id,
      sku: v.sku,
      barcode: v.barcode as string,
      size: v.size,
      color: v.color,
      stock: v.stock ?? 1,
      price: Number(p?.sale_price ?? p?.price ?? 0),
      product_name_en: p?.name_en || "Unknown",
      product_name_ar: p?.name_ar || "",
    };
  });

  return <BarcodeLabels variants={variants} shopName={shopName} logoUrl={logoUrl} lang={lang} />;
}
