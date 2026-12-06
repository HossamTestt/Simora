import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function SuperAdminOverviewPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  let stats = {
    totalClients: 0,
    activeClients: 0,
    suspendedClients: 0,
    trialClients: 0,
    expiredSubs: 0,
    totalDevices: 0,
    activeLicenses: 0,
    totalBranches: 0,
  };

  let recentTenants: Array<{ id: string; name: string; slug: string; status: string; created_at: string }> = [];
  let recentAudits: Array<{ id: string; actor_email: string | null; action: string; target_tenant_name: string | null; created_at: string }> = [];

  if (admin) {
    const [tRes, sRes, lRes, bRes, aRes] = await Promise.all([
      admin.from("tenants").select("id, name, slug, status, created_at").order("created_at", { ascending: false }),
      admin.from("tenant_subscriptions").select("tenant_id, status, expires_at"),
      admin.from("licenses").select("id, status, device_id"),
      admin.from("branches").select("id", { count: "exact", head: true }),
      admin.from("platform_audit_logs").select("id, actor_email, action, target_tenant_name, created_at").order("created_at", { ascending: false }).limit(8),
    ]);

    const tenants = tRes.data || [];
    const subs = sRes.data || [];
    const lics = lRes.data || [];

    stats = {
      totalClients: tenants.length,
      activeClients: tenants.filter((t) => t.status === "active").length,
      suspendedClients: tenants.filter((t) => t.status === "suspended").length,
      trialClients: tenants.filter((t) => t.status === "trial").length,
      expiredSubs: subs.filter(
        (s) => s.status === "expired" || (s.expires_at && new Date(s.expires_at) < new Date())
      ).length,
      totalDevices: lics.filter((l) => Boolean(l.device_id)).length,
      activeLicenses: lics.filter((l) => l.status === "active").length,
      totalBranches: bRes.count ?? 0,
    };

    recentTenants = tenants.slice(0, 6);
    recentAudits = aRes.data || [];
  }

  const cards = [
    { label: "Total Clients", value: stats.totalClients, accent: "text-[#0A0A0A]" },
    { label: "Active Clients", value: stats.activeClients, accent: "text-emerald-700" },
    { label: "Suspended Clients", value: stats.suspendedClients, accent: "text-rose-700" },
    { label: "Trial Clients", value: stats.trialClients, accent: "text-[#1677FF]" },
    { label: "Expired Subscriptions", value: stats.expiredSubs, accent: "text-amber-700" },
    { label: "Registered POS Devices", value: stats.totalDevices, accent: "text-[#0A0A0A]" },
    { label: "Active Licenses", value: stats.activeLicenses, accent: "text-[#D4AF37]" },
    { label: "Total Branches", value: stats.totalBranches, accent: "text-[#0A0A0A]" },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-black/10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">911 Systems — Super Admin Overview</h1>
          <p className="text-xs text-stone-600 mt-1">
            Live multi-tenant control center for Simora POS clients, subscriptions, and device licenses.
          </p>
        </div>
        <Link
          href="/platform/tenants"
          className="px-4 py-2.5 bg-[#0A0A0A] text-[#D4AF37] border border-[#D4AF37] text-xs font-bold uppercase tracking-wider hover:bg-[#151515]"
        >
          + Manage Clients
        </Link>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-white border border-stone-200 rounded-lg shadow-sm p-5">
            <div className="text-[11px] uppercase tracking-wider text-stone-500 font-semibold">
              {c.label}
            </div>
            <div className={`text-3xl font-bold font-mono mt-2 ${c.accent}`}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* MRR Honest Notice */}
      <div className="bg-white border border-stone-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider font-bold text-stone-500">
            Monthly Recurring Revenue (MRR)
          </div>
          <div className="text-sm font-semibold text-stone-800 mt-1">
            Unavailable — Automated billing gateway is not configured yet.
          </div>
        </div>
        <Link href="/platform/subscriptions" className="text-xs font-semibold text-[#1677FF] underline">
          Configure Plans & Limits →
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Registrations */}
        <div className="bg-white border border-stone-200 rounded-lg shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-stone-200 pb-2">
            <h2 className="text-sm font-bold">Clients &amp; Subscriptions</h2>
            <Link href="/platform/tenants" className="text-xs text-[#1677FF] underline">View all</Link>
          </div>
          {recentTenants.length === 0 ? (
            <p className="text-xs text-stone-500 py-6 text-center">No clients registered.</p>
          ) : (
            <div className="divide-y divide-stone-100 text-xs">
              {recentTenants.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <Link href={`/platform/clients/${t.id}`} className="font-semibold hover:underline">
                      {t.name}
                    </Link>
                    <div className="text-[11px] font-mono text-stone-500">{t.slug}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                      t.status === "active"
                        ? "bg-emerald-100 text-emerald-800"
                        : t.status === "suspended"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-blue-100 text-blue-800"
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Audit Activity */}
        <div className="bg-white border border-stone-200 rounded-lg shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-stone-200 pb-2">
            <h2 className="text-sm font-bold">Recent Activations, Suspensions & Audits</h2>
            <Link href="/platform/audit" className="text-xs text-[#1677FF] underline">Full trail</Link>
          </div>
          {recentAudits.length === 0 ? (
            <p className="text-xs text-stone-500 py-6 text-center">
              No platform audit events recorded yet (run phase11_super_admin_portal.sql).
            </p>
          ) : (
            <div className="divide-y divide-stone-100 text-xs">
              {recentAudits.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{a.action}</div>
                    <div className="text-[11px] text-stone-500 truncate">
                      {a.target_tenant_name || "Platform"} · {a.actor_email || "System"}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-stone-400 shrink-0">
                    {new Date(a.created_at).toLocaleDateString("en-EG")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
