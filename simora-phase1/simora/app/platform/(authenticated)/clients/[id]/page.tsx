import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import ClientDetailControls from "./ClientDetailControls";
import BusinessGroupControl from "./BusinessGroupControl";

export const dynamic = "force-dynamic";

export default async function ClientControlPanelPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSuperAdmin();
  const { id } = await params;
  const admin = createAdminClient();
  if (!admin) return notFound();

  const { data: tenant } = await admin
    .from("tenants")
    .select("*")
    .eq("id", id)
    .single();
  if (!tenant) return notFound();

  const [subRes, licRes, memRes, brRes, audRes, salesRes] = await Promise.all([
    admin.from("tenant_subscriptions").select("*").eq("tenant_id", id).maybeSingle(),
    admin.from("licenses").select("*").eq("tenant_id", id).order("created_at", { ascending: false }),
    admin.from("tenant_members").select("user_id, role, is_active, created_at").eq("tenant_id", id),
    admin.from("branches").select("id, name, code, is_active").eq("tenant_id", id),
    admin.from("platform_audit_logs").select("*").eq("target_tenant_id", id).order("created_at", { ascending: false }).limit(20),
    admin.from("sales").select("id, synced_at", { count: "exact", head: false }).eq("tenant_id", id).order("created_at_client", { ascending: false }).limit(5),
  ]);

  const sub = subRes.data;
  const licenses = licRes.data || [];
  const members = memRes.data || [];
  const branches = brRes.data || [];
  const audits = audRes.data || [];
  const recentSalesCount = salesRes.count ?? 0;

  // Business group (branch network). Tolerates databases where phase 14 is not applied yet.
  const businessId: string | null = (tenant as { business_id?: string | null }).business_id ?? null;
  const [bizRes, sibRes] = await Promise.all([
    admin.from("businesses").select("id, name").order("name"),
    businessId
      ? admin.from("tenants").select("id, name, status").eq("business_id", businessId).neq("id", id).order("name")
      : Promise.resolve({ data: [] as Array<{ id: string; name: string; status: string }>, error: null }),
  ]);
  const businesses = bizRes.error ? [] : bizRes.data || [];
  const siblingTenants = sibRes.error ? [] : sibRes.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200">
        <div>
          <Link href="/platform/tenants" className="text-xs text-[#1677FF] underline">
            ← Back to Clients
          </Link>
          <h1 className="text-2xl font-bold mt-1">{tenant.name}</h1>
          <div className="text-xs font-mono text-stone-500">
            Tenant ID: {tenant.id} · Slug: {tenant.slug}
          </div>
        </div>
        <span
          className={`px-3 py-1 text-xs font-bold uppercase ${
            tenant.status === "active"
              ? "bg-emerald-100 text-emerald-800"
              : tenant.status === "suspended"
              ? "bg-rose-100 text-rose-800"
              : "bg-blue-100 text-blue-800"
          }`}
        >
          {tenant.status}
        </span>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div className="bg-white border border-stone-200 p-4">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Owner Account</div>
          <div className="font-bold text-sm mt-1">{tenant.owner_name || "—"}</div>
          <div className="text-stone-600">{tenant.owner_email || "—"}</div>
          <div className="text-stone-500 mt-1">{tenant.phone || "No phone"}</div>
        </div>
        <div className="bg-white border border-stone-200 p-4">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Subscription</div>
          <div className="font-bold text-sm mt-1 uppercase">{sub?.plan_id || "pro"} ({sub?.status || tenant.status})</div>
          <div className="text-stone-600 mt-1">
            Expires: {sub?.expires_at ? new Date(sub.expires_at).toLocaleDateString("en-EG") : "No expiry"}
          </div>
          <div className="text-stone-500">
            Limits: {sub?.branch_limit ?? 1} branches · {sub?.device_limit ?? 3} devices
          </div>
        </div>
        <div className="bg-white border border-stone-200 p-4">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Footprint</div>
          <div className="font-bold text-sm mt-1">
            {members.length} Users · {branches.length} Branches
          </div>
          <div className="text-stone-600 mt-1">
            {licenses.filter((l) => l.status !== "revoked").length} Licenses
          </div>
          <div className="text-stone-500">Total Synced Sales: {recentSalesCount}</div>
        </div>
        <div className="bg-white border border-stone-200 p-4">
          <div className="text-stone-500 uppercase font-semibold text-[10px]">Activity</div>
          <div className="font-bold text-sm mt-1">
            Created {new Date(tenant.created_at).toLocaleDateString("en-EG")}
          </div>
          <div className="text-stone-600 mt-1">
            Last Activity: {tenant.last_activity_at ? new Date(tenant.last_activity_at).toLocaleString("en-EG") : "N/A"}
          </div>
        </div>
      </div>

      {/* Controls */}
      <ClientDetailControls
        tenant={{
          id: tenant.id,
          name: tenant.name,
          owner_name: tenant.owner_name,
          phone: tenant.phone,
          business_type: tenant.business_type,
          status: tenant.status,
        }}
        subscription={{
          plan_id: sub?.plan_id || "pro",
          status: sub?.status || "active",
          branch_limit: sub?.branch_limit ?? 1,
          device_limit: sub?.device_limit ?? 3,
          expires_at: sub?.expires_at ? sub.expires_at.slice(0, 10) : "",
        }}
        licenses={licenses}
      />

      <BusinessGroupControl
        tenantId={tenant.id}
        currentBusinessId={businessId}
        businesses={businesses}
        siblings={siblingTenants}
      />

      {/* Recent Audit Events */}
      <div className="bg-white border border-stone-200 p-5 space-y-3">
        <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Recent Audit Events</h2>
        {audits.length === 0 ? (
          <p className="text-xs text-stone-500">No audit events recorded for this client yet.</p>
        ) : (
          <div className="divide-y divide-stone-100 text-xs">
            {audits.map((a) => (
              <div key={a.id} className="py-2 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-semibold">{a.action}</span>
                  {a.reason && <span className="text-stone-600"> — {a.reason}</span>}
                  <div className="text-[11px] text-stone-400">{a.actor_email}</div>
                </div>
                <div className="font-mono text-[11px] text-stone-500">
                  {new Date(a.created_at).toLocaleString("en-EG")}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
