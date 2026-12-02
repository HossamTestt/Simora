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
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Revenue & Orders Trend Area Chart */}
      <div className="lg:col-span-2 bg-white border border-line p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-xs uppercase tracking-wider font-semibold text-muted">
              {isAr ? "اتجاه الإيرادات والطلبات" : "Revenue & Order Trend"}
            </h3>
            <p className="text-[11px] text-muted">
              {isAr ? "الحجم اليومي الفعلي من المبيعات المؤكدة والمدفوعة" : "Real daily volume from confirmed and paid sales"}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-stone-700">
              <span className="w-2.5 h-2.5 bg-black inline-block" />
              <span>{isAr ? "الإيرادات (EGP)" : "Revenue (EGP)"}</span>
            </span>
            <span className="flex items-center gap-1.5 text-stone-700">
              <span className="w-2.5 h-2.5 bg-gold inline-block" />
              <span>{isAr ? "الطلبات" : "Orders"}</span>
            </span>
          </div>
        </div>

        <div className="h-72 w-full">
          {dailyData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-muted">
              {isAr ? "لا توجد مبيعات مسجلة في هذه الفترة." : "No sales data recorded for this time range."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#111111" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#111111" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#eeeeee" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#888888" />
                <YAxis yAxisId="left" tick={{ fontSize: 10 }} stroke="#888888" />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} stroke="#997e50" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderColor: "#e5e5e5",
                    fontSize: "12px",
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue (EGP)"
                  stroke="#111111"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#revGrad)"
                />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="orders"
                  name="Orders Count"
                  stroke="#997e50"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Orders By Status Bar Chart */}
      <div className="bg-white border border-line p-5">
        <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-1">
          Orders By Status
        </h3>
        <p className="text-[11px] text-muted mb-4">Pipeline distribution</p>

        <div className="h-72 w-full">
          {statusData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-muted">
              No orders to display.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} stroke="#888888" />
                <YAxis dataKey="status" type="category" tick={{ fontSize: 10 }} stroke="#888888" width={80} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderColor: "#e5e5e5",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" name="Orders" fill="#111111" barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}

