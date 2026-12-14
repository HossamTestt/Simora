import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import { createBranchAction, createStockTransferAction } from "./actions";

export const metadata = {
  title: "الفروع وتحويلات المخزون | 911 Systems · Simora",
};

export default async function BranchesPage() {
  const session = await requireStaff();
  const lang = await getLang();
  const isAr = lang === "ar";
  const supabase = await createClient();

  let branches: Array<{ id: string; name: string; code: string; address: string | null; phone: string | null; is_active: boolean }> = [];
  let transfers: Array<{ id: string; transfer_no: string; status: string; notes: string | null; created_at: string }> = [];
  let variants: Array<{ id: string; sku: string | null; size: string | null; color: string | null; stock: number }> = [];

  try {
    const [bRes, tRes, vRes] = await Promise.all([
      supabase.from("branches").select("id, name, code, address, phone, is_active").eq("tenant_id", session.tenantId).order("created_at"),
      supabase.from("stock_transfers").select("id, transfer_no, status, notes, created_at").eq("tenant_id", session.tenantId).order("created_at", { ascending: false }).limit(20),
      supabase.from("product_variants").select("id, sku, size, color, stock").eq("tenant_id", session.tenantId).order("sku").limit(200),
    ]);
    if (bRes.data) branches = bRes.data;
    if (tRes.data) transfers = tRes.data;
    if (vRes.data) variants = vRes.data;
  } catch {
    // tables pending phase10 migration
  }

  return (
    <div className="space-y-8">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">
          {isAr ? "إدارة الفروع وتحويلات المخزون" : "Multi-Branch & Stock Transfers"}
        </h1>
        <p className="text-xs text-muted mt-1">
          {isAr
            ? "إنشاء الفروع ومتابعة تحويلات المخزون المسجلة في سجل الحركات."
            : "Manage store branches and inter-branch stock transfers with full ledger auditability."}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Add Branch */}
        <form action={createBranchAction} className="bg-white border border-line p-6 space-y-4">
          <h2 className="text-sm font-semibold">{isAr ? "إضافة فرع جديد" : "Create New Branch"}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input name="name" required placeholder={isAr ? "اسم الفرع (مثال: التجمع الخامس)" : "Branch Name"} className="h-10 px-3 border border-line text-xs" />
            <input name="code" required placeholder={isAr ? "الكود (مثال: TGM)" : "Code (e.g. TGM)"} className="h-10 px-3 border border-line text-xs font-mono" />
            <input name="address" placeholder={isAr ? "العنوان (اختياري)" : "Address"} className="h-10 px-3 border border-line text-xs" />
            <input name="phone" placeholder={isAr ? "الهاتف (اختياري)" : "Phone"} className="h-10 px-3 border border-line text-xs" />
          </div>
          <button type="submit" className="px-5 py-2.5 bg-black text-white text-xs font-semibold hover:bg-gold cursor-pointer">
            {isAr ? "+ إضافة فرع" : "+ Add Branch"}
          </button>
        </form>

        {/* Transfer Stock */}
        <form action={createStockTransferAction} className="bg-white border border-line p-6 space-y-4">
          <h2 className="text-sm font-semibold">{isAr ? "تحويل مخزون بين الفروع" : "Transfer Stock Between Branches"}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select name="from_branch_id" required className="h-10 px-2 border border-line text-xs bg-white">
              <option value="">{isAr ? "من فرع..." : "From Branch..."}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
            <select name="to_branch_id" required className="h-10 px-2 border border-line text-xs bg-white">
              <option value="">{isAr ? "إلى فرع..." : "To Branch..."}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
            <select name="variant_id" required className="h-10 px-2 border border-line text-xs bg-white sm:col-span-2">
              <option value="">{isAr ? "اختر الصنف..." : "Select Variant..."}</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.sku || v.id.slice(0, 8)} · {[v.size, v.color].filter(Boolean).join("/")} ({v.stock})
                </option>
              ))}
            </select>
            <input name="qty" type="number" min={1} defaultValue={1} required className="h-10 px-3 border border-line text-xs font-mono" />
            <input name="notes" placeholder={isAr ? "ملاحظات التحويل" : "Transfer notes"} className="h-10 px-3 border border-line text-xs" />
          </div>
          <button type="submit" disabled={branches.length < 2} className="px-5 py-2.5 bg-black text-white text-xs font-semibold hover:bg-gold disabled:opacity-50 cursor-pointer">
            {isAr ? "تنفيذ التحويل" : "Execute Transfer"}
          </button>
        </form>
      </div>

      {/* Branches List */}
      <div className="bg-white border border-line p-6 space-y-3">
        <h2 className="text-sm font-semibold">{isAr ? "الفروع المسجلة" : "Registered Branches"} ({branches.length})</h2>
        {branches.length === 0 ? (
          <p className="text-xs text-muted">{isAr ? "لا توجد فروع مسجلة بعد." : "No branches created yet."}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {branches.map((b) => (
              <div key={b.id} className="border border-line p-4 text-xs">
                <div className="font-semibold text-sm">{b.name}</div>
                <div className="font-mono text-muted mt-0.5">{b.code}</div>
                {b.address && <div className="text-stone-600 mt-1">{b.address}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Transfer History */}
      {transfers.length > 0 && (
        <div className="bg-white border border-line p-6 space-y-3">
          <h2 className="text-sm font-semibold">{isAr ? "سجل التحويلات" : "Transfer History"}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-sand/30 border-b border-line">
                <tr>
                  <th className="p-2 text-start">رقم التحويل</th>
                  <th className="p-2 text-start">الحالة</th>
                  <th className="p-2 text-start">ملاحظات</th>
                  <th className="p-2 text-start">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {transfers.map((t) => (
                  <tr key={t.id}>
                    <td className="p-2 font-mono font-semibold">{t.transfer_no}</td>
                    <td className="p-2">{t.status}</td>
                    <td className="p-2">{t.notes || "—"}</td>
                    <td className="p-2 font-mono">{new Date(t.created_at).toLocaleString(isAr ? "ar-EG" : "en-EG")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
