import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import DevicesManager from "./DevicesManager";

export const dynamic = "force-dynamic";

export default async function AdminDevicesPage() {
  const session = await requireAdmin();
  const supabase = await createClient();

  let devices: Array<{
    id: string;
    name: string;
    prefix: string;
    last_seen: string | null;
    is_active: boolean;
    has_pin?: boolean;
  }> = [];

  try {
    const { data, error } = await supabase
      .from("devices")
      .select("id, name, prefix, last_seen, is_active, device_pin_hash")
      .order("created_at", { ascending: true });
    if (!error && data) {
      devices = data.map((d) => ({
        id: d.id,
        name: d.name,
        prefix: d.prefix,
        last_seen: d.last_seen,
        is_active: d.is_active,
        has_pin: Boolean(d.device_pin_hash),
      }));
    } else {
      const { data: fallback } = await supabase
        .from("devices")
        .select("id, name, prefix, last_seen, is_active")
        .order("created_at", { ascending: true });
      devices = fallback ?? [];
    }
  } catch {
    devices = [];
  }

  let webStaff: Array<{
    user_id: string;
    full_name: string | null;
    role: string;
    permissions?: Record<string, boolean>;
    created_at: string;
  }> = [];
  try {
    const { data, error } = await supabase
      .from("staff_profiles")
      .select("user_id, full_name, role, permissions, created_at")
      .order("created_at", { ascending: true });
    if (!error && data) {
      webStaff = data;
    } else {
      const { data: fb } = await supabase
        .from("staff_profiles")
        .select("user_id, full_name, role, created_at")
        .order("created_at", { ascending: true });
      webStaff = fb ?? [];
    }
  } catch {
    webStaff = [];
  }

  let posStaff: Array<{
    id: string;
    full_name: string;
    role: string;
    permissions: Record<string, boolean>;
    is_active: boolean;
    created_at: string;
  }> = [];
  try {
    const { data, error } = await supabase
      .from("pos_staff")
      .select("id, full_name, role, permissions, is_active, created_at")
      .order("created_at", { ascending: true });
    if (!error && data) {
      posStaff = data;
    }
  } catch {
    posStaff = [];
  }

  let shifts: Array<{
    id: string;
    device_id: string | null;
    cashier_name: string | null;
    opening_cash: number;
    expected_cash: number | null;
    counted_cash: number | null;
    cash_sales_total?: number | null;
    cash_refunds_total?: number | null;
    card_total?: number | null;
    handover_to?: string | null;
    handover_notes?: string | null;
    status: string;
    opened_at: string;
    closed_at: string | null;
  }> = [];
  try {
    const { data, error } = await supabase
      .from("shifts")
      .select(
        "id, device_id, cashier_name, opening_cash, expected_cash, counted_cash, cash_sales_total, cash_refunds_total, card_total, handover_to, handover_notes, status, opened_at, closed_at"
      )
      .order("opened_at", { ascending: false })
      .limit(25);
    if (!error && data) {
      shifts = data;
    } else {
      const { data: fb } = await supabase
        .from("shifts")
        .select("id, device_id, opening_cash, expected_cash, counted_cash, notes, status, opened_at, closed_at")
        .order("opened_at", { ascending: false })
        .limit(25);
      shifts = (fb ?? []).map((s) => ({
        ...s,
        cashier_name: null,
        handover_notes: s.notes,
      }));
    }
  } catch {
    shifts = [];
  }

  let licenses: Array<{
    id: string;
    activation_code: string;
    device_id: string | null;
    device_name: string;
    device_prefix: string;
    status: string;
    last_validated_at: string | null;
  }> = [];
  try {
    const { data, error } = await supabase
      .from("licenses")
      .select("id, activation_code, device_id, device_name, device_prefix, status, last_validated_at")
      .eq("tenant_id", session.tenantId)
      .order("created_at", { ascending: false });
    if (!error && data) {
      licenses = data;
    }
  } catch {
    licenses = [];
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">POS Devices, Staff & Shift Handover</h1>
        <p className="text-xs text-muted mt-1">
          إدارة أجهزة الكاشير بكلمات المرور، أكواد التفعيل، إضافة الموظفين بأرقام الوردية، تعديل الصلاحيات، وسجل استلام وتسليم الورديات
        </p>
      </div>

      <DevicesManager
        currentRole={session.profile.role}
        devices={devices}
        webStaff={webStaff}
        posStaff={posStaff}
        shifts={shifts}
        licenses={licenses}
      />
    </div>
  );
}
