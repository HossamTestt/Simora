import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import StocktakeManager from "./StocktakeManager";

export const metadata = {
  title: "الجرد بالباركود | 911 Systems · Simora",
};

export default async function StocktakePage() {
  const session = await requireStaff();
  const supabase = await createClient();

  const { data: rawVariants } = await supabase
    .from("product_variants")
    .select("id, sku, barcode, size, color, stock, products(name_ar, name_en)")
    .eq("tenant_id", session.tenantId)
    .order("sku")
    .limit(2000);

  const variants = (rawVariants || []).map((v) => {
    const p = Array.isArray(v.products) ? v.products[0] : v.products;
    return {
      id: v.id,
      sku: v.sku,
      barcode: v.barcode,
      size: v.size,
      color: v.color,
      stock: v.stock ?? 0,
      product_name_ar: p?.name_ar || "",
      product_name_en: p?.name_en || "",
    };
  });

  return <StocktakeManager variants={variants} />;
}
