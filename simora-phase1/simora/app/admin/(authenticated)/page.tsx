import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import DashboardCharts from "./DashboardCharts";

interface DashboardPageProps {
  searchParams: Promise<{
    range?: string;
    from?: string;
    to?: string;
  }>;
}

export default async function AdminDashboardPage({ searchParams }: DashboardPageProps) {
  const session = await requireStaff();
  const lang = await getLang();
  const isAr = lang === "ar";
  const params = await searchParams;
  const range = params.range || "30d";

  const now = new Date();
  let startDate = new Date();

  if (range === "today") {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  } else if (range === "7d") {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (range === "this_month") {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  } else if (range === "last_month") {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
  } else if (range === "custom" && params.from) {
    startDate = new Date(params.from);
  } else {
    // default 30d
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }

  const supabase = await createClient();

  // 1. Fetch Orders in period
  const { data: orders } = await supabase
    .from("orders")
    .select("id, order_number, created_at, status, payment_status, payment_method, subtotal, discount, shipping_fee, total, customer_name")
    .gte("created_at", startDate.toISOString())
    .order("created_at", { ascending: false });

  // 2. Fetch Order Items in period for products sold and COGS
  const orderIds = (orders || []).map((o) => o.id);
  let orderItems: any[] = [];
  if (orderIds.length > 0) {
    const { data: items } = await supabase
      .from("order_items")
      .select("order_id, product_id, name_snapshot, unit_price, unit_cost, quantity")
      .in("order_id", orderIds.slice(0, 500));
    if (items) orderItems = items;
  }

  // 3. Fetch Expenses in period
  const { data: expenses } = await supabase
    .from("expenses")
    .select("amount")
    .gte("spent_on", startDate.toISOString().slice(0, 10));

  const totalExpenses = (expenses || []).reduce((acc, e) => acc + Number(e.amount || 0), 0);

  // 3b. Fetch POS Sales in period (graceful fallback if phase5_ledger.sql not yet run)
  let posSales: Array<{
    id: string;
    receipt_no: string;
    subtotal: number;
    discount_total: number;
    total: number;
    status: string;
    created_at_client: string;
  }> = [];
  let posSaleItems: Array<{
    sale_id: string;
    variant_id: string;
    name_snapshot: string;
    unit_price: number;
    unit_cost: number;
    qty: number;
  }> = [];
  let posReturnsTotal = 0;
  try {
    const { data: sData } = await supabase
      .from("sales")
      .select("id, receipt_no, subtotal, discount_total, total, status, created_at_client")
      .gte("created_at_client", startDate.toISOString())
      .neq("status", "voided");
    if (sData) {
      posSales = sData;
      const saleIds = sData.map((s) => s.id);
      if (saleIds.length > 0) {
        const { data: siData } = await supabase
          .from("sale_items")
          .select("sale_id, variant_id, name_snapshot, unit_price, unit_cost, qty")
          .in("sale_id", saleIds.slice(0, 500));
        if (siData) posSaleItems = siData;
      }
    }
    const { data: retData } = await supabase
      .from("sales_returns")
      .select("refund_total")
      .gte("created_at_client", startDate.toISOString());
    if (retData) {
      posReturnsTotal = retData.reduce((acc, r) => acc + Number(r.refund_total || 0), 0);
    }
  } catch {
    // sales table pending phase5_ledger.sql
  }

  // 3c. Operational Alert Center (Low-stock + Device Health)
  let lowStockCount = 0;
  let activeDevicesCount = 0;
  try {
    const [lowRes, devRes] = await Promise.all([
      supabase.from("product_variants").select("id", { count: "exact", head: true }).lte("stock", 5),
      supabase.from("devices").select("id", { count: "exact", head: true }),
    ]);
    lowStockCount = lowRes.count ?? 0;
    activeDevicesCount = devRes.count ?? 0;
  } catch {
    // ignore
  }

  // 4. Calculate core metrics (Online Orders + POS Sales unified)
  const nonCancelledOrders = (orders || []).filter((o) => o.status !== "cancelled");
  const paidOrders = nonCancelledOrders.filter(
    (o) => o.payment_status === "paid" || o.status === "delivered"
  );
  const completedPosSales = posSales.filter((s) => s.status === "completed");

  const posRevenue = Math.max(0, completedPosSales.reduce((acc, s) => acc + Number(s.total || 0), 0) - posReturnsTotal);
  const posNetSales = Math.max(
    0,
    completedPosSales.reduce(
      (acc, s) => acc + (Number(s.subtotal || 0) - Number(s.discount_total || 0)),
      0
    ) - posReturnsTotal
  );
  const posUnits = posSaleItems.reduce((acc, it) => acc + (it.qty || 0), 0);
  const posCOGS = posSaleItems.reduce(
    (acc, it) => acc + Number(it.unit_cost || 0) * (it.qty || 0),
    0
  );

  const totalRevenue = paidOrders.reduce((acc, o) => acc + Number(o.total || 0), 0) + posRevenue;
  const totalNetSales =
    paidOrders.reduce((acc, o) => acc + (Number(o.subtotal) - Number(o.discount)), 0) + posNetSales;
  const totalShippingCollected = paidOrders.reduce((acc, o) => acc + Number(o.shipping_fee || 0), 0);
  const totalOrdersCount = (orders?.length || 0) + posSales.length;
  const completedOrdersCount =
    (orders || []).filter((o) => o.status === "delivered").length + completedPosSales.length;
  const pendingOrdersCount = (orders || []).filter((o) =>
    ["new", "pending_confirmation", "confirmed", "preparing", "ready_for_shipping", "shipped"].includes(o.status)
  ).length;
  const cancelledOrdersCount = (orders || []).filter((o) => o.status === "cancelled" || o.status === "returned").length;

  const totalProductsSold = orderItems.reduce((acc, it) => acc + (it.quantity || 0), 0) + posUnits;
  const totalCOGS =
    orderItems.reduce((acc, it) => acc + Number(it.unit_cost || 0) * it.quantity, 0) + posCOGS;

  // Profit = net sales - unit_cost - expenses
  const netProfit = totalNetSales - totalCOGS - totalExpenses;
  const paidCount = paidOrders.length + completedPosSales.length;
  const aov = paidCount > 0 ? Math.round(totalRevenue / paidCount) : 0;

  // 5. Build daily chart points
  const dailyMap = new Map<string, { revenue: number; orders: number }>();
  (orders || []).forEach((o) => {
    const day = new Date(o.created_at).toLocaleDateString("en-EG", { month: "short", day: "numeric" });
    const current = dailyMap.get(day) || { revenue: 0, orders: 0 };
    if (o.payment_status === "paid" || o.status === "delivered") {
      current.revenue += Number(o.total || 0);
    }
    current.orders += 1;
    dailyMap.set(day, current);
  });
  completedPosSales.forEach((s) => {
    const day = new Date(s.created_at_client).toLocaleDateString("en-EG", { month: "short", day: "numeric" });
    const current = dailyMap.get(day) || { revenue: 0, orders: 0 };
    current.revenue += Number(s.total || 0);
    current.orders += 1;
    dailyMap.set(day, current);
  });

  const dailyData = Array.from(dailyMap.entries()).map(([date, val]) => ({
    date,
    revenue: Math.round(val.revenue),
    orders: val.orders,
  }));

  // 6. Build status distribution
  const statusCounts = new Map<string, number>();
  (orders || []).forEach((o) => {
    statusCounts.set(o.status, (statusCounts.get(o.status) || 0) + 1);
  });
  const statusData = Array.from(statusCounts.entries()).map(([st, count]) => ({
    status: st.replace("_", " "),
    count,
  }));

  // 7. Best sellers in period
  const prodSalesMap = new Map<string, { name: string; units: number; revenue: number }>();
  orderItems.forEach((it) => {
    const key = it.product_id || it.name_snapshot;
    const cur = prodSalesMap.get(key) || { name: it.name_snapshot, units: 0, revenue: 0 };
    cur.units += it.quantity;
    cur.revenue += Number(it.unit_price) * it.quantity;
    prodSalesMap.set(key, cur);
  });
  posSaleItems.forEach((it) => {
    const key = it.variant_id || it.name_snapshot;
    const cur = prodSalesMap.get(key) || { name: it.name_snapshot, units: 0, revenue: 0 };
    cur.units += it.qty || 0;
    cur.revenue += Number(it.unit_price || 0) * (it.qty || 0);
    prodSalesMap.set(key, cur);
  });

  const bestSellers = Array.from(prodSalesMap.values())
    .sort((a, b) => b.units - a.units)
    .slice(0, 5);

  const rangeButtons = [
    { key: "today", label: isAr ? "اليوم" : "Today" },
    { key: "7d", label: isAr ? "آخر 7 أيام" : "Last 7 Days" },
    { key: "30d", label: isAr ? "آخر 30 يوم" : "Last 30 Days" },
    { key: "this_month", label: isAr ? "هذا الشهر" : "This Month" },
    { key: "last_month", label: isAr ? "الشهر الماضي" : "Last Month" },
  ];

  return (
    <div className="space-y-8">
      {/* Top Header & Range Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
        <div>
          <h1 className="text-2xl font-display tracking-wider">
            {isAr ? "لوحة التحكم التنفيذية" : "Executive Dashboard"}
          </h1>
          <p className="text-xs text-muted mt-1">
            {isAr
              ? "إيرادات فعلية موثقة، حجم المبيعات (أونلاين + POS)، وصافي الأرباح"
              : "Real-time verified revenue, pipeline volume, unit economics, and profit analysis"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-line p-1">
          {rangeButtons.map((rb) => {
            const isActive = range === rb.key;
            return (
              <Link
                key={rb.key}
                href={`/admin?range=${rb.key}`}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-black text-white shadow-sm"
                    : "text-stone-600 hover:text-black hover:bg-sand/30"
                }`}
              >
                {rb.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Operational Alert Center */}
      {lowStockCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900">
            <span className="font-bold">⚠️ {isAr ? "تنبيهات التشغيل:" : "Operational Alerts:"}</span>
            <span>
              {isAr
                ? `يوجد ${lowStockCount} صنف بمخزون منخفض (≤ 5 قطع) · أجهزة POS المسجلة: ${activeDevicesCount}`
                : `${lowStockCount} low-stock variants (≤ 5 units) · Registered POS devices: ${activeDevicesCount}`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/admin/inventory" className="font-semibold text-amber-900 underline">
              {isAr ? "مراجعة المخزون" : "Review Stock"}
            </Link>
            <Link href="/admin/inventory/stocktake" className="font-semibold text-black underline">
              {isAr ? "بدء جرد" : "Stocktake"}
            </Link>
          </div>
        </div>
      )}

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Revenue */}
        <div className="bg-white border border-line p-5">
          <span className="text-[10px] uppercase tracking-wider text-muted font-bold block mb-1">
            {isAr ? "إجمالي الإيرادات المحصّلة" : "Collected Revenue"}
          </span>
          <div className="text-2xl font-semibold font-mono text-black">
            {totalRevenue.toLocaleString()} <span className="text-xs font-normal">EGP</span>
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            {isAr ? "المبيعات المدفوعة والمكتملة (بعد خصم المرتجعات)" : "Paid & delivered orders (refunds subtracted)"}
          </span>
        </div>

        {/* Estimated Net Profit */}
        <div className="bg-white border border-line p-5">
          <span className="text-[10px] uppercase tracking-wider text-muted font-bold block mb-1">
            {isAr ? "صافي الربح التقديري" : "Net Profit (Est.)"}
          </span>
          <div
            className={`text-2xl font-semibold font-mono ${
              netProfit >= 0 ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {netProfit.toLocaleString()} <span className="text-xs font-normal">EGP</span>
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            {isAr
              ? `صافي المبيعات − التكلفة (${totalCOGS.toLocaleString()}) − المصروفات (${totalExpenses.toLocaleString()})`
              : `Net sales − COGS (${totalCOGS.toLocaleString()}) − Expenses (${totalExpenses.toLocaleString()})`}
          </span>
        </div>

        {/* Orders Pipeline */}
        <div className="bg-white border border-line p-5">
          <span className="text-[10px] uppercase tracking-wider text-muted font-bold block mb-1">
            {isAr ? "إجمالي الطلبات والفواتير" : "Total Orders"}
          </span>
          <div className="text-2xl font-semibold font-mono text-black">{totalOrdersCount}</div>
          <div className="text-[11px] text-stone-500 mt-1 flex flex-wrap items-center gap-2">
            <span className="text-amber-700 font-medium">{pendingOrdersCount} {isAr ? "معلق" : "pending"}</span>
            <span>•</span>
            <span className="text-emerald-700 font-medium">{completedOrdersCount} {isAr ? "مكتمل" : "done"}</span>
            <span>•</span>
            <span className="text-rose-700 font-medium">{cancelledOrdersCount} {isAr ? "ملغي" : "cancelled"}</span>
          </div>
        </div>

        {/* AOV & Products Sold */}
        <div className="bg-white border border-line p-5">
          <span className="text-[10px] uppercase tracking-wider text-muted font-bold block mb-1">
            {isAr ? "متوسط الفاتورة / القطع المباعة" : "AOV / Units Sold"}
          </span>
          <div className="text-2xl font-semibold font-mono text-black">
            {aov.toLocaleString()} <span className="text-xs font-normal">EGP</span>
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            {isAr ? `${totalProductsSold} قطعة مباعة في الفترة` : `${totalProductsSold} garments sold in period`}
          </span>
        </div>
      </div>

      {/* Visual Analytics Charts */}
      <DashboardCharts dailyData={dailyData} statusData={statusData} lang={lang} />

      {/* Bottom Grid: Best Sellers & Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Best Sellers */}
        <div className="bg-white border border-line p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line mb-3">
            <h3 className="text-xs uppercase tracking-wider font-semibold text-muted">
              {isAr ? "الأكثر مبيعاً" : "Top Selling Garments"}
            </h3>
            <Link href="/admin/products" className="text-xs text-muted hover:text-black">
              {isAr ? "عرض الكل ↗" : "View All ↗"}
            </Link>
          </div>

          {bestSellers.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">
              {isAr ? "لا توجد مبيعات منتجات مسجلة في هذه الفترة." : "No product sales recorded in this timeframe."}
            </div>
          ) : (
            <div className="divide-y divide-line text-xs">
              {bestSellers.map((item, idx) => (
                <div key={idx} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-5 h-5 bg-sand/30 font-mono text-xs flex items-center justify-center font-bold text-stone-600">
                      {idx + 1}
                    </span>
                    <span className="font-medium text-black">{item.name}</span>
                  </div>
                  <div className="text-end font-mono">
                    <span className="font-bold text-black">{item.units} {isAr ? "قطعة" : "pcs"}</span>
                    <span className="text-[11px] text-muted block">
                      {item.revenue.toLocaleString()} EGP
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Orders Feed */}
        <div className="bg-white border border-line p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line mb-3">
            <h3 className="text-xs uppercase tracking-wider font-semibold text-muted">
              {isAr ? "أحدث الطلبات" : "Recent Order Feed"}
            </h3>
            <Link href="/admin/orders" className="text-xs text-muted hover:text-black">
              {isAr ? "القائمة الكاملة ↗" : "Full List ↗"}
            </Link>
          </div>

          {!orders || orders.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">
              {isAr ? "لا توجد طلبات أونلاين في هذه الفترة." : "No orders in this period."}
            </div>
          ) : (
            <div className="divide-y divide-line text-xs">
              {orders.slice(0, 5).map((ord) => (
                <div key={ord.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/admin/orders/${ord.id}`}
                        className="font-mono font-bold text-black hover:text-gold"
                      >
                        #{ord.order_number}
                      </Link>
                      <span className="text-stone-700">{ord.customer_name}</span>
                    </div>
                    <div className="text-[11px] text-muted">
                      {new Date(ord.created_at).toLocaleTimeString("en-EG", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {" • "}
                      <span className="uppercase">{ord.payment_method}</span>
                    </div>
                  </div>
                  <div className="text-end">
                    <span className="font-mono font-semibold text-black">
                      {Number(ord.total).toLocaleString()} EGP
                    </span>
                    <span className="block text-[10px] uppercase font-bold text-stone-500">
                      {ord.status.replace("_", " ")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

