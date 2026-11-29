import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";

export default async function OwnerAnalyticsPage() {
  const session = await requireAdmin();
  const supabase = await createClient();
  const tenantId = session.tenantId;

  // 1. Fetch all products & variants for this tenant
  const { data: variants } = await supabase
    .from("product_variants")
    .select(`
      id, sku, barcode, size, color, stock,
      products (id, name_ar, name_en, price, cost_price, status)
    `)
    .eq("tenant_id", tenantId);

  // 2. Fetch all sales items from POS & Storefront for this tenant
  const { data: saleItems } = await supabase
    .from("sale_items")
    .select("variant_id, qty, unit_price, unit_cost")
    .eq("tenant_id", tenantId);

  // Velocity map: variant_id -> total units sold
  const soldQtyMap = new Map<string, number>();
  (saleItems || []).forEach((item) => {
    const vId = item.variant_id;
    if (vId) {
      soldQtyMap.set(vId, (soldQtyMap.get(vId) || 0) + Number(item.qty || 0));
    }
  });

  // 3. Process Dead Stock (items with stock > 0 but 0 sales)
  const deadStockItems: Array<{
    id: string;
    name: string;
    sku: string;
    size: string;
    color: string;
    stock: number;
    tiedCapital: number;
  }> = [];

  // Size distribution map
  const sizeMap = new Map<string, { inStock: number; sold: number }>();

  // High Velocity / Top sellers
  const activeItems: Array<{
    id: string;
    name: string;
    sku: string;
    size: string;
    color: string;
    stock: number;
    sold: number;
    revenue: number;
  }> = [];

  let totalStockUnits = 0;
  let totalTiedCapital = 0;

  (variants || []).forEach((v: any) => {
    const prod = v.products;
    const name = prod?.name_ar || prod?.name_en || "صنف";
    const stock = Number(v.stock || 0);
    const cost = Number(prod?.cost_price || 0);
    const price = Number(prod?.price || 0);
    const sold = soldQtyMap.get(v.id) || 0;
    const size = v.size || "Free";

    totalStockUnits += stock;
    totalTiedCapital += stock * cost;

    // Size curve aggregator
    const sizeEntry = sizeMap.get(size) || { inStock: 0, sold: 0 };
    sizeEntry.inStock += stock;
    sizeEntry.sold += sold;
    sizeMap.set(size, sizeEntry);

    // Dead Stock: in stock but 0 sales
    if (stock > 0 && sold === 0) {
      deadStockItems.push({
        id: v.id,
        name,
        sku: v.sku,
        size,
        color: v.color || "-",
        stock,
        tiedCapital: stock * cost,
      });
    }

    if (sold > 0) {
      activeItems.push({
        id: v.id,
        name,
        sku: v.sku,
        size,
        color: v.color || "-",
        stock,
        sold,
        revenue: sold * price,
      });
    }
  });

  // Sort Dead stock by tied capital descending
  deadStockItems.sort((a, b) => b.tiedCapital - a.tiedCapital);
  // Sort Active items by units sold descending
  activeItems.sort((a, b) => b.sold - a.sold);

  const deadStockCapital = deadStockItems.reduce((acc, item) => acc + item.tiedCapital, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display tracking-wider">تحليلات المالك والمخزون الذكي</h1>
          <p className="text-xs text-muted mt-1">
            مراقبة الرواكد (Dead Stock)، وتوزيع حركة المقاسات (Size-Curve)، ورأس المال المعطل
          </p>
        </div>
        <Link
          href="/admin/reports"
          className="text-xs uppercase tracking-wider font-semibold px-4 py-2 border border-line bg-white hover:bg-stone-50 transition-colors"
        >
          ← الرجوع للتقارير المالية
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-line p-5">
          <span className="text-xs uppercase tracking-wider text-muted font-medium block">
            إجمالي قطع المخزون
          </span>
          <span className="font-mono text-2xl font-bold mt-2 block text-black">
            {totalStockUnits.toLocaleString()} قطعة
          </span>
        </div>

        <div className="bg-white border border-line p-5">
          <span className="text-xs uppercase tracking-wider text-muted font-medium block">
            إجمالي رأس المال بالمخزن (التكلفة)
          </span>
          <span className="font-mono text-2xl font-bold mt-2 block text-black">
            {totalTiedCapital.toLocaleString()} ج.م
          </span>
        </div>

        <div className="bg-rose-50/50 border border-rose-200 p-5">
          <span className="text-xs uppercase tracking-wider text-rose-800 font-medium block">
            رأس المال المعطل في الرواكد (Dead Stock)
          </span>
          <span className="font-mono text-2xl font-bold mt-2 block text-rose-700">
            {deadStockCapital.toLocaleString()} ج.م
          </span>
          <span className="text-[11px] text-rose-600 block mt-1">
            {deadStockItems.length} صنف متوقف بدون أي مبيعات
          </span>
        </div>
      </div>

      {/* Grid: Dead Stock & Size Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Dead Stock Table */}
        <div className="bg-white border border-line p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs uppercase tracking-wider font-semibold text-rose-700">
              ⚠️ تقرير البضاعة الراكدة (لم يُباع منها أي قطعة)
            </h2>
            <span className="text-[11px] text-muted">{deadStockItems.length} صنف</span>
          </div>

          {deadStockItems.length === 0 ? (
            <div className="text-center py-10 text-xs text-muted">
              ✓ رائع! لا توجد بضاعة راكدة معطلة في هذا الفرع.
            </div>
          ) : (
            <div className="divide-y divide-line text-xs max-h-96 overflow-y-auto">
              {deadStockItems.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-black block">{item.name}</span>
                    <span className="text-[11px] text-muted font-mono">
                      {item.sku} | مقاس: {item.size} | لون: {item.color}
                    </span>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-bold text-black block">
                      {item.stock} قطع بالمخزن
                    </span>
                    <span className="text-[11px] text-rose-600 font-mono">
                      معطل: {item.tiedCapital.toLocaleString()} ج.م
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Size Distribution Curve */}
        <div className="bg-white border border-line p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs uppercase tracking-wider font-semibold text-black">
              📊 منحنى توزيع المقاسات (Size-Curve & Demand)
            </h2>
            <span className="text-[11px] text-muted">مقارنة المخزون vs المبيعات</span>
          </div>

          <div className="divide-y divide-line text-xs">
            {Array.from(sizeMap.entries()).map(([sz, stats]) => (
              <div key={sz} className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded bg-stone-100 flex items-center justify-center font-bold text-black border border-line">
                    {sz}
                  </span>
                  <div>
                    <span className="font-semibold text-black block">مقاس {sz}</span>
                    <span className="text-[11px] text-muted">
                      متبقي في المخزن: {stats.inStock} قطعة
                    </span>
                  </div>
                </div>
                <div className="text-end font-mono">
                  <span className="font-bold text-emerald-700 block">
                    مبيعات: {stats.sold} قطعة
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
