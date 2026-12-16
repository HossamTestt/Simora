"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";

interface DailyData {
  date: string;
  revenue: number;
  orders: number;
}

interface StatusData {
  status: string;
  count: number;
}

// Chart colours follow the tenant theme via CSS variables set on the admin shell.
const INK = "#0A0A0A";
const GRID = "#EEF0F3";
const AXIS = "#98A2B3";

const tooltipStyle = {
  backgroundColor: "#ffffff",
  border: "1px solid #E4E7EC",
  borderRadius: 10,
  boxShadow: "0 8px 24px rgba(16,24,40,0.08)",
  fontSize: 12,
  padding: "8px 12px",
};

export default function DashboardCharts({
  dailyData,
  statusData,
  lang = "ar",
}: {
  dailyData: DailyData[];
  statusData: StatusData[];
  lang?: "ar" | "en";
}) {
  const isAr = lang === "ar";
  const revenueLabel = isAr ? "الإيرادات (ج.م)" : "Revenue (EGP)";
  const ordersLabel = isAr ? "الطلبات" : "Orders";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <section className="adm-card lg:col-span-2 p-5 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[15px] font-bold text-ink">{isAr ? "المبيعات يوم بيوم" : "Daily sales"}</h2>
            <p className="text-[12px] text-muted mt-0.5">
              {isAr ? "المبيعات المدفوعة والمكتملة (أونلاين + كاشير)" : "Paid and completed sales (online + POS)"}
            </p>
          </div>
          <div className="flex items-center gap-4 text-[12px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: "var(--brand)" }} />
              {revenueLabel}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: INK }} />
              {ordersLabel}
            </span>
          </div>
        </div>

        <div className="h-72 w-full" dir="ltr">
          {dailyData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[13px] text-muted">
              {isAr ? "مفيش مبيعات مسجلة في الفترة دي." : "No sales recorded for this period."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: AXIS }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                />
                <YAxis yAxisId="right" orientation="right" hide />
                <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: GRID, strokeWidth: 1 }} />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="revenue"
                  name={revenueLabel}
                  stroke="var(--brand)"
                  strokeWidth={2.5}
                  fill="url(#revGrad)"
                  activeDot={{ r: 4, strokeWidth: 0 }}
                />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="orders"
                  name={ordersLabel}
                  stroke={INK}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  fillOpacity={0}
                  activeDot={{ r: 3, strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <section className="adm-card p-5 min-w-0">
        <h2 className="text-[15px] font-bold text-ink">{isAr ? "حالة الطلبات الأونلاين" : "Online order status"}</h2>
        <p className="text-[12px] text-muted mt-0.5 mb-4">{isAr ? "توزيع الطلبات في الفترة" : "Pipeline in this period"}</p>

        <div className="h-72 w-full" dir="ltr">
          {statusData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[13px] text-muted">
              {isAr ? "مفيش طلبات أونلاين." : "No online orders."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
                <YAxis
                  dataKey="status"
                  type="category"
                  tick={{ fontSize: 11, fill: "#475467" }}
                  axisLine={false}
                  tickLine={false}
                  width={110}
                />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#F6F7F9" }} />
                <Bar dataKey="count" name={ordersLabel} fill={INK} radius={[0, 6, 6, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </div>
  );
}
