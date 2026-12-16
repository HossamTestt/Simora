import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import DashboardCharts from "./DashboardCharts";
import { Card, Chip, Delta, EmptyState, KpiCard, ORDER_STATUS, PageHeader, formatMoney, orderStatusLabel } from "@/components/admin/ui";

export interface DashboardData {
  lang: Lang;
  range: string;
  nowIso: string;
  fullName: string | null;
  isPrivileged: boolean;
  lowStockCount: number;
  activeDevicesCount: number;
  totalRevenue: number;
  revenueDelta: number | null;
  netProfit: number;
  totalCOGS: number;
  totalExpenses: number;
  totalOrdersCount: number;
  ordersDelta: number | null;
  pendingOrdersCount: number;
  cancelledOrdersCount: number;
  completedOrdersCount: number;
  aov: number;
  totalProductsSold: number;
  dailyData: { date: string; revenue: number; orders: number }[];
  statusData: { status: string; count: number }[];
  bestSellers: { name: string; units: number; revenue: number }[];
  recentOrders: {
    id: string;
    order_number: string;
    created_at: string;
    status: string;
    payment_method: string | null;
    total: number;
    customer_name: string | null;
  }[];
}

/** Presentational executive dashboard. All figures are computed by the page loader. */
export default function DashboardView({ data }: { data: DashboardData }) {
  const {
    lang,
    range,
    nowIso,
    fullName,
    isPrivileged,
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
    recentOrders,
  } = data;
  const isAr = lang === "ar";
  const maxUnits = bestSellers.reduce((m, b) => Math.max(m, b.units), 0) || 1;

  const rangeButtons = [
    { key: "today", label: isAr ? "اليوم" : "Today", prev: isAr ? "عن أمس" : "vs yesterday" },
    { key: "7d", label: isAr ? "7 أيام" : "7 days", prev: isAr ? "عن الأسبوع السابق" : "vs prior 7 days" },
    { key: "30d", label: isAr ? "30 يوم" : "30 days", prev: isAr ? "عن الـ 30 يوم السابقة" : "vs prior 30 days" },
    { key: "this_month", label: isAr ? "هذا الشهر" : "This month", prev: isAr ? "عن الفترة السابقة" : "vs prior period" },
    { key: "last_month", label: isAr ? "الشهر الماضي" : "Last month", prev: isAr ? "عن الشهر قبله" : "vs month before" },
  ];
  const prevLabel =
    rangeButtons.find((r) => r.key === range)?.prev || (isAr ? "عن الفترة السابقة" : "vs prior period");

  const now = new Date(nowIso);
  // Server may run in UTC; greet in the store's local time (Egypt).
  const TZ = "Africa/Cairo";
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: TZ }).format(now)) % 24;
  const firstName = (fullName || "").trim().split(/\s+/)[0];
  const greeting = isAr
    ? `${hour < 12 ? "صباح الخير" : "مساء الخير"}${firstName ? `، ${firstName}` : ""}`
    : `${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}${firstName ? `, ${firstName}` : ""}`;
  const today = now.toLocaleDateString(isAr ? "ar-EG-u-nu-latn" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TZ,
  });
  const egp = isAr ? "ج.م" : "EGP";

  return (
    <div className="space-y-6 adm-stagger">
      <PageHeader
        title={greeting}
        subtitle={
          <>
            {today} ·{" "}
            {isAr ? "الأرقام تشمل الأونلاين + الكاشير (POS)" : "Figures include online + POS sales"}
          </>
        }
        actions={
          <>
            <Link href="/admin/products/new" className="adm-btn adm-btn-primary">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              {isAr ? "منتج جديد" : "New product"}
            </Link>
            {isPrivileged && (
              <Link href="/admin/reports" className="adm-btn adm-btn-ghost">
                {isAr ? "التقارير" : "Reports"}
              </Link>
            )}
          </>
        }
      />

      {/* Range segmented control */}
      <div
        role="tablist"
        aria-label={isAr ? "الفترة" : "Period"}
        className="adm-card inline-flex flex-wrap gap-1 p-1.5 !rounded-2xl sm:!rounded-full"
      >
        {rangeButtons.map((rb) => {
          const isActive = range === rb.key;
          return (
            <Link
              key={rb.key}
              role="tab"
              aria-selected={isActive}
              href={`/admin?range=${rb.key}`}
              className={`h-9 px-4 inline-flex items-center rounded-full text-[13px] font-semibold transition-colors ${
                isActive ? "bg-ink text-white shadow-sm" : "text-muted hover:text-ink hover:bg-white"
              }`}
            >
              {rb.label}
            </Link>
          );
        })}
      </div>

      {/* Operational alerts */}
      {lowStockCount > 0 && (
        <div className="adm-card border-amber-200 bg-amber-50/60 px-5 py-4 flex flex-wrap items-center gap-4">
          <span className="w-10 h-10 shrink-0 rounded-[10px] bg-amber-100 text-amber-800 flex items-center justify-center">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </span>
          <div className="flex-1 min-w-[200px]">
            <p className="text-[14px] font-bold text-amber-900">
              {isAr ? `${lowStockCount} صنف قرب يخلص` : `${lowStockCount} variants running low`}
            </p>
            <p className="text-[12px] text-amber-800/80">
              {isAr
                ? `5 قطع أو أقل · أجهزة الكاشير المسجلة: ${activeDevicesCount}`
                : `5 units or fewer · Registered POS devices: ${activeDevicesCount}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/admin/inventory" className="adm-btn adm-btn-primary h-9">
              {isAr ? "مراجعة المخزون" : "Review stock"}
            </Link>
            <Link href="/admin/inventory/stocktake" className="adm-btn adm-btn-ghost h-9">
              {isAr ? "بدء جرد" : "Start stocktake"}
            </Link>
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 adm-stagger">
        <KpiCard
          tint="gold"
          label={isAr ? "الإيرادات المحصّلة" : "Collected revenue"}
          value={formatMoney(totalRevenue)}
          unit={egp}
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          }
          footer={<Delta value={revenueDelta} isAr={isAr} suffix={prevLabel} />}
        />
        <KpiCard
          tint="mint"
          label={isAr ? "صافي الربح (تقديري)" : "Net profit (est.)"}
          value={<span className={netProfit < 0 ? "text-rose-700" : undefined}>{formatMoney(netProfit)}</span>}
          unit={egp}
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 17l6-6 4 4 8-8" />
              <path d="M14 7h7v7" />
            </svg>
          }
          footer={
            <span className="text-[12px] text-muted">
              {isAr
                ? `تكلفة ${formatMoney(totalCOGS)} · مصروفات ${formatMoney(totalExpenses)}`
                : `COGS ${formatMoney(totalCOGS)} · Expenses ${formatMoney(totalExpenses)}`}
            </span>
          }
        />
        <KpiCard
          tint="blue"
          label={isAr ? "الطلبات والفواتير" : "Orders & receipts"}
          value={totalOrdersCount.toLocaleString("en-US")}
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .67V2l-1 .67L16 2l-3 2-3-2-3 2z" />
              <path d="M8 8h8M8 12h8M8 16h5" />
            </svg>
          }
          footer={
            <div className="flex flex-wrap items-center gap-1.5">
              <Delta value={ordersDelta} isAr={isAr} />
              {pendingOrdersCount > 0 && (
                <Chip tone="warning">
                  {pendingOrdersCount} {isAr ? "معلق" : "open"}
                </Chip>
              )}
              {cancelledOrdersCount > 0 && (
                <Chip tone="danger">
                  {cancelledOrdersCount} {isAr ? "ملغي/مرتجع" : "cancelled"}
                </Chip>
              )}
            </div>
          }
        />
        <KpiCard
          tint="peach"
          label={isAr ? "متوسط الفاتورة" : "Avg. order value"}
          value={formatMoney(aov)}
          unit={egp}
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" />
            </svg>
          }
          footer={
            <span className="text-[12px] text-muted">
              {isAr ? `${totalProductsSold} قطعة مباعة` : `${totalProductsSold} pieces sold`} ·{" "}
              {isAr ? `${completedOrdersCount} مكتمل` : `${completedOrdersCount} completed`}
            </span>
          }
        />
      </div>

      <DashboardCharts dailyData={dailyData} statusData={statusData} lang={lang} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card
          title={isAr ? "الأكثر مبيعاً" : "Best sellers"}
          subtitle={isAr ? "حسب عدد القطع في الفترة" : "By pieces sold in this period"}
          action={
            <Link href="/admin/products" className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline">
              {isAr ? "كل المنتجات" : "All products"}
            </Link>
          }
          bodyClassName="px-5 pb-4 pt-3"
        >
          {bestSellers.length === 0 ? (
            <EmptyState
              title={isAr ? "مفيش مبيعات في الفترة دي" : "No sales in this period"}
              hint={isAr ? "جرّب فترة أطول من فوق." : "Try a longer period above."}
            />
          ) : (
            <ol className="space-y-3">
              {bestSellers.map((item, idx) => (
                <li key={`${item.name}-${idx}`} className="flex items-center gap-3">
                  <span
                    className={`w-7 h-7 shrink-0 rounded-lg text-[12px] font-bold flex items-center justify-center ${
                      idx === 0 ? "" : "bg-ivory text-muted"
                    }`}
                    style={idx === 0 ? { background: "var(--brand)", color: "var(--brand-ink)" } : undefined}
                  >
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] font-semibold text-ink truncate">{item.name}</span>
                      <span className="text-[13px] font-bold text-ink tabular-nums shrink-0">
                        {item.units} <span className="text-[11px] font-medium text-muted">{isAr ? "قطعة" : "pcs"}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      <div className="flex-1 h-1.5 rounded-full bg-ivory overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(6, (item.units / maxUnits) * 100)}%`,
                            background: idx === 0 ? "var(--brand)" : "var(--color-ink)",
                            opacity: idx === 0 ? 1 : 0.18,
                          }}
                        />
                      </div>
                      <span className="text-[11px] text-muted tabular-nums shrink-0">
                        {formatMoney(item.revenue)} {egp}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card
          title={isAr ? "أحدث الطلبات الأونلاين" : "Latest online orders"}
          action={
            <Link href="/admin/orders" className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline">
              {isAr ? "كل الطلبات" : "All orders"}
            </Link>
          }
          bodyClassName="px-2 pb-2 pt-2"
        >
          {recentOrders.length === 0 ? (
            <EmptyState
              title={isAr ? "مفيش طلبات أونلاين في الفترة دي" : "No online orders in this period"}
              hint={isAr ? "مبيعات الكاشير بتظهر في الأرقام والرسم فوق." : "POS sales are included in the figures above."}
            />
          ) : (
            <ul className="divide-y divide-line">
              {recentOrders.map((ord) => {
                const st = ORDER_STATUS[ord.status];
                return (
                  <li key={ord.id}>
                    <Link
                      href={`/admin/orders/${ord.id}`}
                      className="flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-ivory transition-colors"
                    >
                      <span className="w-9 h-9 shrink-0 rounded-full bg-ivory text-[12px] font-bold text-ink flex items-center justify-center">
                        {(ord.customer_name || "#").trim().slice(0, 1).toUpperCase()}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-semibold text-ink truncate">
                          {ord.customer_name || (isAr ? "عميل" : "Customer")}
                        </span>
                        <span className="block text-[11px] text-muted" dir="ltr">
                          #{ord.order_number} ·{" "}
                          {new Date(ord.created_at).toLocaleString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: TZ,
                          })}{" "}
                          · {String(ord.payment_method || "").toUpperCase()}
                        </span>
                      </span>
                      <span className="text-end shrink-0">
                        <span className="block text-[13px] font-bold text-ink tabular-nums">
                          {formatMoney(Number(ord.total))} <span className="text-[11px] font-medium text-muted">{egp}</span>
                        </span>
                        <Chip tone={st?.tone || "neutral"}>{orderStatusLabel(ord.status, isAr)}</Chip>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
