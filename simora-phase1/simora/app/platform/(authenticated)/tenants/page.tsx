import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import TenantsManager from "./TenantsManager";

export const dynamic = "force-dynamic";

export default async function PlatformClientsPage() {
  await requireSuperAdmin();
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
  }> = [];

  if (admin) {
    const [{ data: tenants }, { data: subs }, { data: lics }] = await Promise.all([
      admin
        .from("tenants")
        .select("id, slug, name, owner_name, owner_email, phone, business_type, status, created_at")
        .order("created_at", { ascending: false }),
      admin.from("tenant_subscriptions").select("tenant_id, plan_id, branch_limit, device_limit, expires_at"),
      admin.from("licenses").select("tenant_id, status"),
    ]);

    const subMap = new Map((subs || []).map((s) => [s.tenant_id, s]));
    tenantsData = (tenants || []).map((t) => {
      const sub = subMap.get(t.id);
      const devCount = (lics || []).filter((l) => l.tenant_id === t.id && l.status !== "revoked").length;
      return {
        ...t,
        plan_id: sub?.plan_id ?? "pro",
        branch_limit: sub?.branch_limit ?? 1,
        device_limit: sub?.device_limit ?? 3,
        expires_at: sub?.expires_at ?? null,
        device_count: devCount,
      };
    });
  }

  return <TenantsManager tenants={tenantsData} />;
}
