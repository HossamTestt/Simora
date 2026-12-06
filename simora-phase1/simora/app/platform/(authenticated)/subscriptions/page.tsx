import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function SubscriptionsPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  let subs: Array<{
    tenant_id: string;
    tenant_name: string;
    plan_id: string;
    status: string;
    branch_limit: number;
    device_limit: number;
    starts_at: string | null;
    expires_at: string | null;
  }> = [];

  if (admin) {
    const [{ data: subRows }, { data: tenantRows }] = await Promise.all([
      admin.from("tenant_subscriptions").select("*").order("updated_at", { ascending: false }),
      admin.from("tenants").select("id, name"),
    ]);
    const tMap = new Map((tenantRows || []).map((t) => [t.id, t.name]));
    subs = (subRows || []).map((s) => ({
      tenant_id: s.tenant_id,
      tenant_name: tMap.get(s.tenant_id) || "Unknown",
      plan_id: s.plan_id,
      status: s.status,
      branch_limit: s.branch_limit ?? 1,
      device_limit: s.device_limit ?? 1,
      starts_at: s.starts_at,
      expires_at: s.expires_at,
    }));
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-2xl font-bold">Subscriptions & Plans</h1>
        <p className="text-xs text-stone-600 mt-1">
          Manage Trial, Active, Suspended, Expired, and Cancelled tenant subscriptions.
        </p>
      </div>

      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-stone-100 border-b border-stone-200 uppercase text-[10px] text-stone-600">
            <tr>
              <th className="p-3 text-start">Client</th>
              <th className="p-3 text-start">Plan</th>
              <th className="p-3 text-start">Status</th>
              <th className="p-3 text-center">Branches</th>
              <th className="p-3 text-center">Devices</th>
              <th className="p-3 text-start">Expires</th>
              <th className="p-3 text-end">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {subs.map((s) => (
              <tr key={s.tenant_id} className="hover:bg-stone-50">
                <td className="p-3 font-semibold">{s.tenant_name}</td>
                <td className="p-3 uppercase font-bold">{s.plan_id}</td>
                <td className="p-3 uppercase">{s.status}</td>
                <td className="p-3 text-center font-mono">{s.branch_limit}</td>
                <td className="p-3 text-center font-mono">{s.device_limit}</td>
                <td className="p-3 font-mono">{s.expires_at ? new Date(s.expires_at).toLocaleDateString("en-EG") : "—"}</td>
                <td className="p-3 text-end">
                  <Link href={`/platform/clients/${s.tenant_id}`} className="text-[#1677FF] underline font-semibold">
                    Edit Plan →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
