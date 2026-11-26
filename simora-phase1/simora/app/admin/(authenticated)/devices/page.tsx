import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import DevicesManager from "./DevicesManager";

export const dynamic = "force-dynamic";

export default async function AdminDevicesPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data: devices } = await supabase
    .from("devices")
    .select("id, name, prefix, last_seen, is_active")
    .order("created_at", { ascending: true });

  const { data: staff } = await supabase
    .from("staff_profiles")
    .select("user_id, full_name, role, created_at")
    .order("created_at", { ascending: true });

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">POS Devices & Staff</h1>
        <p className="text-xs text-muted mt-1">
          إدارة أجهزة نقاط البيع (POS) وبادئات الفواتير وطاقم العمل
        </p>
      </div>

      <DevicesManager devices={devices ?? []} staff={staff ?? []} />
    </div>
  );
}
