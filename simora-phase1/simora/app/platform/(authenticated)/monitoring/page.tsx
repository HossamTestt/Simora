import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function SystemMonitoringPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  let dbHealthy = false;
  let totalSales = 0;
  let totalShifts = 0;
  let recentDevices: Array<{ id: string; name: string; last_seen: string | null }> = [];

  if (admin) {
    try {
      const [sRes, shRes, dRes] = await Promise.all([
        admin.from("sales").select("id", { count: "exact", head: true }),
        admin.from("shifts").select("id", { count: "exact", head: true }),
        admin.from("devices").select("id, name, last_seen").order("last_seen", { ascending: false }).limit(20),
      ]);
      dbHealthy = !sRes.error;
      totalSales = sRes.count ?? 0;
      totalShifts = shRes.count ?? 0;
      recentDevices = dRes.data || [];
    } catch {
      dbHealthy = false;
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-2xl font-bold">System Monitoring & Sync Health</h1>
        <p className="text-xs text-stone-600 mt-1">
          Database connectivity, platform throughput, and recent POS device check-ins.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="bg-white border border-stone-200 p-5">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Supabase PostgreSQL</div>
          <div className={`text-lg font-bold mt-1 ${dbHealthy ? "text-emerald-700" : "text-rose-700"}`}>
            {dbHealthy ? "● Connected & Healthy" : "● Unreachable"}
          </div>
        </div>
        <div className="bg-white border border-stone-200 p-5">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Total Synced POS Sales</div>
          <div className="text-2xl font-bold font-mono mt-1">{totalSales}</div>
        </div>
        <div className="bg-white border border-stone-200 p-5">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Total Synced Shifts</div>
          <div className="text-2xl font-bold font-mono mt-1">{totalShifts}</div>
        </div>
      </div>

      <div className="bg-white border border-stone-200 p-5 space-y-3">
        <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Recent Device Check-Ins</h2>
        <div className="divide-y divide-stone-100 text-xs">
          {recentDevices.length === 0 ? (
            <p className="text-stone-500 py-4">No POS device check-ins recorded yet.</p>
          ) : (
            recentDevices.map((d) => (
              <div key={d.id} className="py-2 flex justify-between">
                <span className="font-semibold">{d.name} ({d.id})</span>
                <span className="font-mono text-stone-500">
                  {d.last_seen ? new Date(d.last_seen).toLocaleString("en-EG") : "Never"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
