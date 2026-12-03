import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import { redirect } from "next/navigation";

export const metadata = {
  title: "سجل التدقيق الأمني | 911 Systems · Simora",
};

export default async function AuditLogsPage() {
  const session = await requireStaff();
  if (session.profile.role !== "owner" && session.profile.role !== "admin") {
    redirect("/admin");
  }

  const lang = await getLang();
  const isAr = lang === "ar";
  const supabase = await createClient();

  let logs: Array<{
    id: string;
    actor_email: string | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    old_values: Record<string, unknown> | null;
    new_values: Record<string, unknown> | null;
    created_at: string;
  }> = [];

  try {
    const { data } = await supabase
      .from("audit_logs")
      .select("id, actor_email, action, entity_type, entity_id, old_values, new_values, created_at")
      .eq("tenant_id", session.tenantId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (data) logs = data;
  } catch {
    // audit_logs pending phase10 migration
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">
          {isAr ? "سجل التدقيق والرقابة (Audit Log)" : "Security Audit Log"}
        </h1>
        <p className="text-xs text-muted mt-1">
          {isAr
            ? "توثيق كافة التعديلات الحساسة على الأسعار، المخزون، الصلاحيات، والأجهزة."
            : "Immutable trail of price, stock, permission, and device changes."}
        </p>
      </div>

      {logs.length === 0 ? (
        <div className="bg-white border border-line p-10 text-center text-xs text-muted">
          {isAr
            ? "لا توجد أحداث مسجلة بعد. تأكد من تشغيل phase10_911_systems_enterprise.sql."
            : "No audit events recorded yet."}
        </div>
      ) : (
        <div className="bg-white border border-line overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-sand/30 border-b border-line">
              <tr>
                <th className="p-3 text-start">{isAr ? "الوقت" : "Time"}</th>
                <th className="p-3 text-start">{isAr ? "المستخدم" : "Actor"}</th>
                <th className="p-3 text-start">{isAr ? "الإجراء" : "Action"}</th>
                <th className="p-3 text-start">{isAr ? "الكيان" : "Entity"}</th>
                <th className="p-3 text-start">{isAr ? "القيم السابقة" : "Old"}</th>
                <th className="p-3 text-start">{isAr ? "القيم الجديدة" : "New"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-sand/10">
                  <td className="p-3 font-mono whitespace-nowrap">
                    {new Date(l.created_at).toLocaleString(isAr ? "ar-EG" : "en-EG")}
                  </td>
                  <td className="p-3">{l.actor_email || "—"}</td>
                  <td className="p-3 font-semibold">{l.action}</td>
                  <td className="p-3 font-mono">
                    {l.entity_type} {l.entity_id ? `(${l.entity_id.slice(0, 8)})` : ""}
                  </td>
                  <td className="p-3 font-mono text-[11px] text-stone-500 max-w-xs truncate">
                    {l.old_values ? JSON.stringify(l.old_values) : "—"}
                  </td>
                  <td className="p-3 font-mono text-[11px] text-black max-w-xs truncate">
                    {l.new_values ? JSON.stringify(l.new_values) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
