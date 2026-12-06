import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import DevicesManager from "./DevicesManager";

export const dynamic = "force-dynamic";

export default async function AdminDevicesPage() {
  const session = await requireAdmin();
  const lang = await getLang();
  const isAr = lang === "ar";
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

  let agentReports: Array<{
    cashier_id: string;
    cashier_name: string;
    role: string;
    sales_count: number;
    total_revenue: number;
    last_sale_at: string | null;
    devices_used: string[];
    recent_receipts: Array<{
      id: string;
      receipt_no: string;
      device_id: string;
      total: number;
      created_at: string;
    }>;
  }> = [];

  try {
    const [{ data: memberRows }, { data: salesRows }] = await Promise.all([
      supabase
        .from("tenant_members")
        .select("user_id, role, is_active")
        .eq("tenant_id", session.tenantId),
      supabase
        .from("sales")
        .select("id, receipt_no, device_id, cashier_id, total, status, created_at_client")
        .eq("tenant_id", session.tenantId)
        .neq("status", "voided")
        .order("created_at_client", { ascending: false })
        .limit(500),
    ]);

    const nameByUserId = new Map<string, string>();
    for (const ws of webStaff) {
      if (ws.full_name) nameByUserId.set(ws.user_id, ws.full_name);
    }

    const reportMap = new Map<
      string,
      {
        cashier_id: string;
        cashier_name: string;
        role: string;
        sales_count: number;
        total_revenue: number;
        last_sale_at: string | null;
        devicesSet: Set<string>;
        recent_receipts: Array<{
          id: string;
          receipt_no: string;
          device_id: string;
          total: number;
          created_at: string;
        }>;
      }
    >();

    for (const m of memberRows ?? []) {
      reportMap.set(m.user_id, {
        cashier_id: m.user_id,
        cashier_name: nameByUserId.get(m.user_id) || "موظف",
        role: m.role || "staff",
        sales_count: 0,
        total_revenue: 0,
        last_sale_at: null,
        devicesSet: new Set<string>(),
        recent_receipts: [],
      });
    }

    for (const s of salesRows ?? []) {
      const cid = s.cashier_id || "unknown";
      let entry = reportMap.get(cid);
      if (!entry) {
        entry = {
          cashier_id: cid,
          cashier_name: nameByUserId.get(cid) || (cid === "unknown" ? "غير محدد" : "كاشير"),
          role: "staff",
          sales_count: 0,
          total_revenue: 0,
          last_sale_at: null,
          devicesSet: new Set<string>(),
          recent_receipts: [],
        };
        reportMap.set(cid, entry);
      }
      entry.sales_count += 1;
      entry.total_revenue += Number(s.total || 0);
      if (!entry.last_sale_at && s.created_at_client) {
        entry.last_sale_at = s.created_at_client;
      }
      if (s.device_id) {
        entry.devicesSet.add(s.device_id);
      }
      if (entry.recent_receipts.length < 5) {
        entry.recent_receipts.push({
          id: s.id,
          receipt_no: s.receipt_no,
          device_id: s.device_id || "—",
          total: Number(s.total || 0),
          created_at: s.created_at_client,
        });
      }
    }

    agentReports = Array.from(reportMap.values())
      .map((r) => ({
        cashier_id: r.cashier_id,
        cashier_name: r.cashier_name,
        role: r.role,
        sales_count: r.sales_count,
        total_revenue: r.total_revenue,
        last_sale_at: r.last_sale_at,
        devices_used: Array.from(r.devicesSet),
        recent_receipts: r.recent_receipts,
      }))
      .sort((a, b) => b.total_revenue - a.total_revenue);
  } catch {
    agentReports = [];
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">
          {isAr ? "أجهزة الكاشير والموظفون والورديات" : "POS Devices, Staff & Shift Handover"}
        </h1>
        <p className="text-xs text-muted mt-1">
          {isAr
            ? "إدارة أجهزة الكاشير، أكواد التفعيل، حسابات الموظفين وأرقام الوردية، تعديل الصلاحيات، وسجل استلام وتسليم الورديات ومبيعات كل كاشير"
            : "Manage POS terminals, activation codes, cashier accounts & PINs, staff permissions, shift handovers, and per-agent sales"}
        </p>
      </div>

      <DevicesManager
        lang={lang}
        currentRole={session.profile.role}
        devices={devices}
        webStaff={webStaff}
        posStaff={posStaff}
        shifts={shifts}
        licenses={licenses}
        agentReports={agentReports}
      />
    </div>
  );
}
