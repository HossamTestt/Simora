import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { getLang } from "@/lib/lang";
import TenantsManager from "./TenantsManager";

export const dynamic = "force-dynamic";

export default async function PlatformClientsPage() {
  await requireSuperAdmin();
  const lang = await getLang();
  const admin = createAdminClient();

  let tenantsData: Array<{
    id: string;
    slug: string;
    name: string;
    owner_name: string | null;
    owner_email: string | null;
    phone: string | null;
    business_type: string | null;
    status: string;
    created_at: string;
    plan_id: string;
    branch_limit: number;
    device_limit: number;
    expires_at: string | null;
    device_count: number;
    active_device_count: number;
    branch_count: number;
    member_count: number;
    days_remaining: number | null;
  }> = [];

  if (admin) {
    const [{ data: tenants }, { data: subs }, { data: lics }, { data: branches }, { data: members }] =
      await Promise.all([
        admin
          .from("tenants")
          .select("id, slug, name, owner_name, owner_email, phone, business_type, status, created_at")
          .order("created_at", { ascending: false }),
        admin
          .from("tenant_subscriptions")
          .select("tenant_id, plan_id, branch_limit, device_limit, expires_at"),
        admin.from("licenses").select("tenant_id, status, device_id"),
        admin.from("branches").select("tenant_id"),
        admin.from("tenant_members").select("tenant_id, is_active"),
      ]);

    const subMap = new Map((subs || []).map((s) => [s.tenant_id, s]));
    const nowMs = Date.now();
    tenantsData = (tenants || []).map((t) => {
      const sub = subMap.get(t.id);
      const tenantLics = (lics || []).filter((l) => l.tenant_id === t.id && l.status !== "revoked");
      const activeDevCount = tenantLics.filter((l) => l.status === "active" || Boolean(l.device_id)).length;
      const branchCount = (branches || []).filter((b) => b.tenant_id === t.id).length;
      const memberCount = (members || []).filter((m) => m.tenant_id === t.id && m.is_active !== false).length;
      const expiresAt = sub?.expires_at ?? null;
      const daysRemaining = expiresAt
        ? Math.ceil((new Date(expiresAt).getTime() - nowMs) / 86_400_000)
        : null;

      return {
        ...t,
        plan_id: sub?.plan_id ?? "pro",
        branch_limit: sub?.branch_limit ?? 1,
        device_limit: sub?.device_limit ?? 3,
        expires_at: expiresAt,
        device_count: tenantLics.length,
        active_device_count: activeDevCount,
        branch_count: branchCount,
        member_count: memberCount,
        days_remaining: daysRemaining,
      };
    });
  }

  return <TenantsManager tenants={tenantsData} lang={lang} />;
}
