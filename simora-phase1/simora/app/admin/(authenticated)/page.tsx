import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import DashboardView from "./DashboardView";
import { orderStatusLabel, percentChange } from "@/components/admin/ui";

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
  // Exclusive upper bound. Only "last_month" and a custom "to" date end before now.
  let endDate: Date = now;

  if (range === "today") {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  } else if (range === "7d") {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (range === "this_month") {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  } else if (range === "last_month") {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  } else if (range === "custom" && params.from) {
    startDate = new Date(params.from);
    if (params.to) {
      const to = new Date(params.to);
      if (!Number.isNaN(to.getTime())) endDate = new Date(to.getTime() + 24 * 60 * 60 * 1000);
    }
  } else {
    // default 30d
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  if (Number.isNaN(startDate.getTime())) {
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }
  // When the window ends "now" we do not add an upper bound: POS device clocks can run
  // slightly ahead, and those sales must still count.
  const isBounded = endDate.getTime() < now.getTime();
  const endIso = isBounded ? endDate.toISOString() : "9999-12-31T00:00:00.000Z";
  const lastDay = new Date(endDate.getTime() - 1).toISOString().slice(0, 10);
  // Same-length window immediately before the selected one, for trend deltas.
  const prevStart = new Date(startDate.getTime() - (endDate.getTime() - startDate.getTime()));

  const supabase = await createClient();

  // 1. Fetch Orders in period
  const { data: orders } = await supabase
    .from("orders")
    .select("id, order_number, created_at, status, payment_status, payment_method, subtotal, discount, shipping_fee, total, customer_name")
    .gte("created_at", startDate.toISOString())
    .lt("created_at", endIso)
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
    .gte("spent_on", startDate.toISOString().slice(0, 10))
    .lte("spent_on", isBounded ? lastDay : "9999-12-31");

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
      .lt("created_at_client", endIso)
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
      .gte("created_at_client", startDate.toISOString())
      .lt("created_at_client", endIso);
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
    status: orderStatusLabel(st, isAr),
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

  // 8. Previous period (same length) for trend deltas — revenue and order count only.
  let prevRevenue = 0;
  let prevOrdersCount = 0;
  try {
    const [prevOrdersRes, prevSalesRes, prevReturnsRes] = await Promise.all([
      supabase
        .from("orders")
        .select("status, payment_status, total")
        .gte("created_at", prevStart.toISOString())
        .lt("created_at", startDate.toISOString()),
      supabase
        .from("sales")
        .select("status, total")
        .gte("created_at_client", prevStart.toISOString())
        .lt("created_at_client", startDate.toISOString())
        .neq("status", "voided"),
      supabase
        .from("sales_returns")
        .select("refund_total")
        .gte("created_at_client", prevStart.toISOString())
        .lt("created_at_client", startDate.toISOString()),
    ]);
    const pOrders = prevOrdersRes.data || [];
    const pSales = prevSalesRes.data || [];
    const pReturns = (prevReturnsRes.data || []).reduce((acc, r) => acc + Number(r.refund_total || 0), 0);
    const pOnline = pOrders
      .filter((o) => o.status !== "cancelled" && (o.payment_status === "paid" || o.status === "delivered"))
      .reduce((acc, o) => acc + Number(o.total || 0), 0);
    const pPos = Math.max(
      0,
      pSales.filter((x) => x.status === "completed").reduce((acc, x) => acc + Number(x.total || 0), 0) - pReturns
    );
    prevRevenue = pOnline + pPos;
    prevOrdersCount = pOrders.length + pSales.length;
  } catch {
    // trend deltas are optional
  }
  const revenueDelta = percentChange(totalRevenue, prevRevenue);
  const ordersDelta = percentChange(totalOrdersCount, prevOrdersCount);
  return (
    <DashboardView
      data={{
        lang,
        range,
        nowIso: now.toISOString(),
        fullName: session.profile.full_name,
        isPrivileged: session.profile.role === "owner" || session.profile.role === "admin",
        lowStockCount,
        activeDevicesCount,
        totalRevenue,
        revenueDelta,
        netProfit,
        totalCOGS,
        totalExpenses,
        totalOrdersCount,
        ordersDelta,
        pendingOrdersCount,
        cancelledOrdersCount,
        completedOrdersCount,
        aov,
        totalProductsSold,
        dailyData,
        statusData,
        bestSellers,
        recentOrders: (orders || []).slice(0, 6).map((o) => ({
          id: o.id,
          order_number: String(o.order_number),
          created_at: o.created_at,
          status: o.status,
          payment_method: o.payment_method,
          total: Number(o.total),
          customer_name: o.customer_name,
        })),
      }}
    />
  );
}
