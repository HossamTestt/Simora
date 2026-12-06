import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { addSuperAdminAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function PlatformUsersPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  let admins: Array<{ user_id: string; email: string; created_at: string }> = [];
  let owners: Array<{ tenant_name: string; email: string; role: string; is_active: boolean }> = [];

  if (admin) {
    const [{ data: paRows }, { data: authData }, { data: memRows }, { data: tenantRows }] = await Promise.all([
      admin.from("platform_admins").select("user_id, created_at"),
      admin.auth.admin.listUsers({ perPage: 500 }),
      admin.from("tenant_members").select("tenant_id, user_id, role, is_active").eq("role", "owner"),
      admin.from("tenants").select("id, name"),
    ]);

    const userMap = new Map((authData?.users || []).map((u) => [u.id, u.email || u.id]));
    const tenantMap = new Map((tenantRows || []).map((t) => [t.id, t.name]));

    admins = (paRows || []).map((p) => ({
      user_id: p.user_id,
      email: userMap.get(p.user_id) || p.user_id,
      created_at: p.created_at,
    }));

    owners = (memRows || []).map((m) => ({
      tenant_name: tenantMap.get(m.tenant_id) || "Unknown",
      email: userMap.get(m.user_id) || m.user_id,
      role: m.role,
      is_active: m.is_active,
    }));
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-2xl font-bold">Platform Users & Super Admins</h1>
        <p className="text-xs text-stone-600 mt-1">
          Manage privileged 911 Systems Super Admins and inspect tenant Owner accounts.
        </p>
      </div>

      <form
        action={async (fd: FormData) => {
          "use server";
          const email = fd.get("email")?.toString() || "";
          if (email) await addSuperAdminAction(email);
        }}
        className="bg-white border border-stone-200 p-5 flex flex-wrap gap-3 items-end"
      >
        <div className="flex-1 min-w-[240px]">
          <label className="block text-xs font-semibold mb-1">Grant Super Admin by Existing Auth Email</label>
          <input
            name="email"
            type="email"
            required
            placeholder="Enter existing user email"
            className="w-full h-10 px-3 border border-stone-300 text-xs"
          />
        </div>
        <button type="submit" className="h-10 px-5 bg-[#0A0A0A] text-[#D4AF37] text-xs font-bold uppercase cursor-pointer">
          + Grant Super Admin
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 p-5 space-y-3">
          <h2 className="text-sm font-bold border-b border-stone-200 pb-2">911 Systems Super Admins ({admins.length})</h2>
          <div className="divide-y divide-stone-100 text-xs">
            {admins.map((a) => (
              <div key={a.user_id} className="py-2 flex justify-between">
                <span className="font-semibold">{a.email}</span>
                <span className="font-mono text-stone-400">{a.user_id.slice(0, 8)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-stone-200 p-5 space-y-3">
          <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Tenant Owners ({owners.length})</h2>
          <div className="divide-y divide-stone-100 text-xs">
            {owners.map((o, idx) => (
              <div key={idx} className="py-2 flex justify-between">
                <div>
                  <div className="font-semibold">{o.email}</div>
                  <div className="text-[11px] text-stone-500">{o.tenant_name}</div>
                </div>
                <span className="uppercase text-[10px] font-bold text-emerald-700">
                  {o.is_active ? "Active" : "Disabled"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
