import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import InventoryManager from "./InventoryManager";

export default async function AdminInventoryPage() {
  await requireStaff();
  const supabase = await createClient();

  // Fetch settings low_stock_threshold
  const { data: setRow } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "low_stock_threshold")
    .single();

  const threshold = setRow?.value ? Number(setRow.value) : 5;

  // Fetch variants with product info
  const { data: variants } = await supabase
    .from("product_variants")
    .select(`
      id, sku, size, color, stock,
      products (id, name_en, name_ar, slug)
    `)
    .order("stock", { ascending: true });

  // Fetch recent inventory logs if table exists
  let logs: any[] = [];
  try {
    const { data: logData } = await supabase
      .from("inventory_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10);
    if (logData) logs = logData;
  } catch {
    // Table might be pending SQL run
  }

  const formattedVariants = (variants || []).map((v) => {
    const p = Array.isArray(v.products) ? v.products[0] : v.products;
    return {
      id: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      stock: v.stock,
      product: {
        id: p?.id || "",
        name_en: p?.name_en || "Unknown",
        name_ar: p?.name_ar || "",
        slug: p?.slug || "",
      },
    };
  });

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Inventory & Warehouse</h1>
        <p className="text-xs text-muted mt-1">
          Monitor SKU units, low-stock thresholds, and record manual stock adjustments with audit logs
        </p>
      </div>

      <InventoryManager
        variants={formattedVariants}
        lowStockThreshold={threshold}
        recentLogs={logs}
      />
    </div>
  );
}

