import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import BarcodeLabels from "./BarcodeLabels";

export default async function LabelsPage() {
  await requireStaff();
  const supabase = await createClient();

  const { data: rawVariants } = await supabase
    .from("product_variants")
    .select(`
      id, sku, barcode, size, color,
      products (name_en, name_ar)
    `)
    .not("barcode", "is", null)
    .neq("barcode", "");

  const variants = (rawVariants || []).map((v) => {
    const p = Array.isArray(v.products) ? v.products[0] : v.products;
    return {
      id: v.id,
      sku: v.sku,
      barcode: v.barcode as string,
      size: v.size,
      color: v.color,
      product_name_en: p?.name_en || "Unknown",
      product_name_ar: p?.name_ar || "",
    };
  });

  return <BarcodeLabels variants={variants} />;
}
