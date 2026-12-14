import { createClient } from "@/lib/supabase/server";
import { requireStaff, sessionCan } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import type { TransferStatus } from "@/lib/transfers/schemas";
import TransfersManager, { type TransferRequestView } from "./TransfersManager";

export const metadata = {
  title: "طلبات النقل بين الفروع | 911 Systems · Simora",
};

export const dynamic = "force-dynamic";

interface RequestRow {
  id: string;
  request_no: string;
  requesting_tenant_id: string;
  source_tenant_id: string;
  status: TransferStatus;
  note: string | null;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
  received_at: string | null;
  branch_transfer_request_items: Array<{
    id: string;
    qty: number;
    product_name_ar: string | null;
    product_name_en: string | null;
    size: string | null;
    color: string | null;
    sku: string | null;
    barcode: string | null;
  }> | null;
}

const REQUEST_SELECT =
  "id, request_no, requesting_tenant_id, source_tenant_id, status, note, decision_note, created_at, decided_at, received_at, branch_transfer_request_items(id, qty, product_name_ar, product_name_en, size, color, sku, barcode)";

export default async function TransfersPage() {
  const session = await requireStaff();
  const lang = await getLang();
  const supabase = await createClient();

  const canRequest = sessionCan(session, "request_transfers");
  const canApprove = sessionCan(session, "approve_transfers");

  let siblings: Array<{ id: string; name: string }> = [];
  let incoming: RequestRow[] = [];
  let outgoing: RequestRow[] = [];
  let loadError: string | null = null;

  try {
    const [sibRes, inRes, outRes] = await Promise.all([
      supabase.rpc("list_sibling_branches", { p_tenant_id: session.tenantId }),
      supabase
        .from("branch_transfer_requests")
        .select(REQUEST_SELECT)
        .eq("source_tenant_id", session.tenantId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("branch_transfer_requests")
        .select(REQUEST_SELECT)
        .eq("requesting_tenant_id", session.tenantId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (sibRes.error || inRes.error || outRes.error) {
      loadError = lang === "ar" ? "تعذر تحميل طلبات النقل. تأكد من تطبيق تحديث قاعدة البيانات." : "Failed to load transfer requests.";
    }
    siblings = (sibRes.data as Array<{ id: string; name: string }> | null) ?? [];
    incoming = (inRes.data as RequestRow[] | null) ?? [];
    outgoing = (outRes.data as RequestRow[] | null) ?? [];
  } catch {
    loadError = lang === "ar" ? "تعذر تحميل طلبات النقل." : "Failed to load transfer requests.";
  }

  const nameById = new Map(siblings.map((s) => [s.id, s.name]));
  const toView = (r: RequestRow, side: "incoming" | "outgoing"): TransferRequestView => {
    const otherId = side === "incoming" ? r.requesting_tenant_id : r.source_tenant_id;
    return {
      id: r.id,
      requestNo: r.request_no,
      side,
      otherBranchName: nameById.get(otherId) ?? (lang === "ar" ? "فرع غير مرتبط حالياً" : "Unlinked branch"),
      status: r.status,
      note: r.note,
      decisionNote: r.decision_note,
      createdAt: r.created_at,
      decidedAt: r.decided_at,
      receivedAt: r.received_at,
      items: (r.branch_transfer_request_items ?? []).map((i) => ({
        id: i.id,
        qty: i.qty,
        name: (lang === "ar" ? i.product_name_ar : i.product_name_en) || i.product_name_ar || i.product_name_en || "—",
        variant: [i.size, i.color].filter(Boolean).join(" / "),
        code: i.sku || i.barcode || "",
      })),
    };
  };

  return (
    <TransfersManager
      lang={lang}
      branchName={session.tenantName}
      siblings={siblings}
      incoming={incoming.map((r) => toView(r, "incoming"))}
      outgoing={outgoing.map((r) => toView(r, "outgoing"))}
      canRequest={canRequest}
      canApprove={canApprove}
      loadError={loadError}
    />
  );
}
