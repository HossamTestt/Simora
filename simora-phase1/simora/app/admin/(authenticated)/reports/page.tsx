import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";

interface ReportsPageProps {
  searchParams: Promise<{
    from?: string;
    to?: string;
  }>;
}

export default async function AdminReportsPage({ searchParams }: ReportsPageProps) {
  await requireAdmin();
  const params = await searchParams;

  const toDate = params.to ? new Date(params.to) : new Date();
  const fromDate = params.from
    ? new Date(params.from)
    : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const supabase = await createClient();

  // 1. Fetch Orders in range
  const { data: orders } = await supabase
    .from("orders")
    .select(`
      id, order_number, created_at, status, payment_status, payment_method,
      subtotal, discount, shipping_fee, total
    `)
    .gte("created_at", fromDate.toISOString())
    .lte("created_at", toDate.toISOString())
    .order("created_at", { ascending: false });

  const nonCancelled = (orders || []).filter((o) => o.status !== "cancelled");
  const paidOrders = nonCancelled.filter(
    (o) => o.payment_status === "paid" || o.status === "delivered"
  );

  // 2. Fetch Order Items in range
  const orderIds = (orders || []).map((o) => o.id);
  let items: any[] = [];
  if (orderIds.length > 0) {
    const { data: itemRows } = await supabase
      .from("order_items")
      .select(`
        order_id, product_id, name_snapshot, unit_price, unit_cost, quantity,
        products (category_id, categories (name_en, name_ar))
      `)
      .in("order_id", orderIds.slice(0, 500));
    if (itemRows) items = itemRows;
  }

  // 3. Fetch Expenses in range
  const { data: expenses } = await supabase
    .from("expenses")
    .select("*")
    .gte("spent_on", fromDate.toISOString().slice(0, 10))
    .lte("spent_on", toDate.toISOString().slice(0, 10));

  // Core Financial calculations
  const grossSales = paidOrders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);
  const discountsGiven = paidOrders.reduce((acc, o) => acc + Number(o.discount || 0), 0);
  const netSales = grossSales - discountsGiven;
  const shippingCollected = paidOrders.reduce((acc, o) => acc + Number(o.shipping_fee || 0), 0);
  const totalRevenue = netSales + shippingCollected;

  const totalCOGS = items.reduce((acc, it) => acc + Number(it.unit_cost || 0) * it.quantity, 0);
  const totalExpenses = (expenses || []).reduce((acc, e) => acc + Number(e.amount || 0), 0);

  // Net Profit formula
  const netProfit = netSales - totalCOGS - totalExpenses;
  const grossMargin = netSales > 0 ? Math.round(((netSales - totalCOGS) / netSales) * 100) : 0;
  const netMargin = netSales > 0 ? Math.round((netProfit / netSales) * 100) : 0;

  // Payment Method Breakdown
  const pmMap = new Map<string, { count: number; volume: number }>();
  (orders || []).forEach((o) => {
    const pm = o.payment_method;
    const cur = pmMap.get(pm) || { count: 0, volume: 0 };
    cur.count += 1;
    cur.volume += Number(o.total || 0);
    pmMap.set(pm, cur);
  });

  // Category Breakdown
  const catMap = new Map<string, { units: number; revenue: number }>();
  items.forEach((it) => {
    const catName = it.products?.categories?.name_en || "General";
    const cur = catMap.get(catName) || { units: 0, revenue: 0 };
    cur.units += it.quantity;
    cur.revenue += Number(it.unit_price) * it.quantity;
    catMap.set(catName, cur);
  });

  return (
    <div className="space-y-8">
      {/* Header & Date Range Filter */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-4 border-b border-line">
        <div>
          <h1 className="text-2xl font-display tracking-wider">Financial & Sales Reports</h1>
          <p className="text-xs text-muted mt-1">
            Detailed Profit & Loss statement, gross-to-net waterfall, and channel performance
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/reports/analytics"
            className="h-9 px-4 bg-stone-900 text-gold border border-gold/40 hover:bg-black text-xs uppercase tracking-wider font-semibold flex items-center transition-colors shadow-sm"
          >
            📊 تحليلات الرواكد والمقاسات (Owner Analytics)
          </Link>
          <form method="GET" className="flex items-center gap-2 text-xs">
          <div>
            <input
              type="date"
              name="from"
              defaultValue={fromDate.toISOString().slice(0, 10)}
              className="h-9 px-2 border border-line bg-white text-xs font-mono"
            />
          </div>
          <span>to</span>
          <div>
            <input
              type="date"
              name="to"
              defaultValue={toDate.toISOString().slice(0, 10)}
              className="h-9 px-2 border border-line bg-white text-xs font-mono"
            />
          </div>
          <button
            type="submit"
            className="h-9 px-4 bg-black text-white hover:bg-gold text-xs uppercase tracking-wider font-medium"
          >
            Update
          </button>
        </form>
        </div>
      </div>

      {/* Financial Statement P&L Waterfall Card */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-bold text-muted border-b border-line pb-2">
          Profit & Loss Statement (P&L Waterfall)
        </h2>

        <div className="space-y-3 text-sm">
          <div className="flex justify-between items-center py-2 border-b border-line">
            <div>
              <span className="font-semibold text-black">Gross Merchandise Value (GMV)</span>
              <span className="text-xs text-muted block">Catalog price of items sold</span>
            </div>
            <span className="font-mono font-semibold text-black">
              {grossSales.toLocaleString()} EGP
            </span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-line text-rose-700">
            <div>
              <span className="font-medium">Promotional Discounts Given</span>
              <span className="text-xs text-stone-500 block">Coupons and active campaigns</span>
            </div>
            <span className="font-mono font-semibold">- {discountsGiven.toLocaleString()} EGP</span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-line bg-sand/15 px-3">
            <div>
              <span className="font-bold text-black">Net Sales</span>
              <span className="text-xs text-muted block">Actual customer spending on merchandise</span>
            </div>
            <span className="font-mono font-bold text-black text-base">
              {netSales.toLocaleString()} EGP
            </span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-line text-stone-700">
            <div>
              <span className="font-medium">Cost of Goods Sold (COGS)</span>
              <span className="text-xs text-muted block">Fabric, production & unit acquisition cost</span>
            </div>
            <span className="font-mono font-semibold text-stone-900">
              - {totalCOGS.toLocaleString()} EGP
            </span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-line bg-sand/10 px-3">
            <div>
              <span className="font-semibold text-black">Gross Margin</span>
              <span className="text-xs text-muted block">Gross profit after garment cost</span>
            </div>
            <div className="text-end font-mono">
              <span className="font-bold text-black">
                {(netSales - totalCOGS).toLocaleString()} EGP
              </span>
              <span className="text-xs text-muted block">({grossMargin}% margin)</span>
            </div>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-line text-stone-700">
            <div>
              <span className="font-medium">Operating Expenses</span>
              <span className="text-xs text-muted block">
                Marketing, packaging, showroom rent, salaries, utilities
              </span>
            </div>
            <span className="font-mono font-semibold text-rose-700">
              - {totalExpenses.toLocaleString()} EGP
            </span>
          </div>

          <div className="flex justify-between items-center py-3 bg-black text-white px-4">
            <div>
              <span className="font-bold text-base">Net Operating Profit</span>
              <span className="text-xs text-stone-300 block">
                Pure bottom line after all costs and expenses
              </span>
            </div>
            <div className="text-end font-mono">
              <span
                className={`text-lg font-bold ${
                  netProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {netProfit.toLocaleString()} EGP
              </span>
              <span className="text-xs text-stone-300 block">({netMargin}% net margin)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Grid: Payment Method Distribution & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Payment Methods */}
        <div className="bg-white border border-line p-5">
          <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-4">
            Payment Method Share
          </h3>
          <div className="divide-y divide-line text-xs">
            {Array.from(pmMap.entries()).map(([pm, val]) => (
              <div key={pm} className="py-3 flex items-center justify-between">
                <div>
                  <span className="font-semibold uppercase text-black">{pm.replace("_", " ")}</span>
                  <span className="text-[11px] text-muted block">{val.count} orders placed</span>
                </div>
                <div className="text-end font-mono">
                  <span className="font-bold text-black">{val.volume.toLocaleString()} EGP</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="bg-white border border-line p-5">
          <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-4">
            Sales by Garment Category
          </h3>
          <div className="divide-y divide-line text-xs">
            {Array.from(catMap.entries()).map(([cat, val]) => (
              <div key={cat} className="py-3 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-black">{cat}</span>
                  <span className="text-[11px] text-muted block">{val.units} units shipped</span>
                </div>
                <div className="text-end font-mono">
                  <span className="font-bold text-black">{val.revenue.toLocaleString()} EGP</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

