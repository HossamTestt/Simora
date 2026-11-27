import { requirePlatformAdmin } from "@/lib/auth/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import TenantsManager from "./TenantsManager";

export const dynamic = "force-dynamic";

export default async function PlatformTenantsPage() {
  await requirePlatformAdmin();
  const admin = createAdminClient();

  let schemaReady = false;
  let tenantsData: Array<{
    id: string;
    slug: string;
    name: string;
    status: string;
    created_at: string;
    plan_id: string;
    device_limit: number;
    licenses: Array<{
      id: string;
      tenant_id: string;
      activation_code: string;
      device_id: string | null;
      device_name: string;
      device_prefix: string;
      status: string;
      last_validated_at: string | null;
    }>;
  }> = [];

  if (admin) {
    try {
      const { data: tenants, error } = await admin
        .from("tenants")
        .select("id, slug, name, status, created_at")
        .order("created_at", { ascending: true });

      if (!error && tenants) {
        schemaReady = true;
        const { data: subs } = await admin
          .from("tenant_subscriptions")
          .select("tenant_id, plan_id, device_limit");
        const { data: lics } = await admin
          .from("licenses")
          .select("id, tenant_id, activation_code, device_id, device_name, device_prefix, status, last_validated_at")
          .order("created_at", { ascending: false });

        const subMap = new Map((subs ?? []).map((s) => [s.tenant_id, s]));
        tenantsData = tenants.map((t) => {
          const sub = subMap.get(t.id);
          return {
            ...t,
            plan_id: sub?.plan_id ?? "starter",
            device_limit: sub?.device_limit ?? 1,
            licenses: (lics ?? []).filter((l) => l.tenant_id === t.id),
          };
        });
      }
    } catch {
      schemaReady = false;
    }
  }

  return <TenantsManager tenants={tenantsData} schemaReady={schemaReady} />;
}
