import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function PlatformAuditLogsPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  let logs: Array<{
    id: string;
    actor_email: string | null;
    action: string;
    target_tenant_name: string | null;
    reason: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }> = [];

  if (admin) {
    try {
      const { data } = await admin
        .from("platform_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(150);
      if (data) logs = data;
    } catch {
      // pending phase11 migration
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-2xl font-bold">Platform Audit Logs</h1>
        <p className="text-xs text-stone-600 mt-1">
          Immutable log of Super Admin actions across all clients, subscriptions, and device licenses.
        </p>
      </div>

      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-stone-100 border-b border-stone-200 uppercase text-[10px] text-stone-600">
            <tr>
              <th className="p-3 text-start">Timestamp</th>
              <th className="p-3 text-start">Actor</th>
              <th className="p-3 text-start">Action</th>
              <th className="p-3 text-start">Target Client</th>
              <th className="p-3 text-start">Reason</th>
              <th className="p-3 text-start">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-stone-500">
                  No platform audit events recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id} className="hover:bg-stone-50">
                  <td className="p-3 font-mono whitespace-nowrap">{new Date(l.created_at).toLocaleString("en-EG")}</td>
                  <td className="p-3">{l.actor_email || "—"}</td>
                  <td className="p-3 font-bold">{l.action}</td>
                  <td className="p-3">{l.target_tenant_name || "Platform"}</td>
                  <td className="p-3 text-stone-600">{l.reason || "—"}</td>
                  <td className="p-3 font-mono text-[11px] text-stone-500 max-w-xs truncate">
                    {JSON.stringify(l.metadata)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
