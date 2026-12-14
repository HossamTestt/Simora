"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Lang } from "@/lib/i18n";
import { availableTransferActions, MAX_TRANSFER_ITEMS, type TransferStatus } from "@/lib/transfers/schemas";
import {
  cancelTransferRequestAction,
  createTransferRequestAction,
  decideTransferRequestAction,
  receiveTransferRequestAction,
  searchSiblingVariantsAction,
  type SiblingVariantRow,
} from "./actions";

export interface TransferRequestView {
  id: string;
  requestNo: string;
  side: "incoming" | "outgoing";
  otherBranchName: string;
  status: TransferStatus;
  note: string | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
  receivedAt: string | null;
  items: Array<{ id: string; qty: number; name: string; variant: string; code: string }>;
}

interface Props {
  lang: Lang;
  branchName: string;
  siblings: Array<{ id: string; name: string }>;
  incoming: TransferRequestView[];
  outgoing: TransferRequestView[];
  canRequest: boolean;
  canApprove: boolean;
  loadError: string | null;
}

interface CartLine {
  variant: SiblingVariantRow;
  qty: number;
}

const STATUS_STYLE: Record<TransferStatus, string> = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  approved: "bg-blue-50 text-[#1677FF] border-blue-200",
  received: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-stone-100 text-stone-600 border-stone-200",
};

const STATUS_LABEL: Record<TransferStatus, { ar: string; en: string }> = {
  pending: { ar: "بانتظار الموافقة", en: "Pending" },
  approved: { ar: "تمت الموافقة — في الطريق", en: "Approved — in transit" },
  received: { ar: "تم الاستلام", en: "Received" },
  rejected: { ar: "مرفوض", en: "Rejected" },
  cancelled: { ar: "ملغي", en: "Cancelled" },
};

export default function TransfersManager({
  lang,
  branchName,
  siblings,
  incoming,
  outgoing,
  canRequest,
  canApprove,
  loadError,
}: Props) {
  const isAr = lang === "ar";
  const t = (ar: string, en: string) => (isAr ? ar : en);
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();

  const [tab, setTab] = useState<"incoming" | "outgoing">(incoming.some((r) => r.status === "pending") ? "incoming" : "outgoing");
  const [flash, setFlash] = useState<{ text: string; error?: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // New request state
  const [sourceId, setSourceId] = useState(siblings[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SiblingVariantRow[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const pendingIncoming = incoming.filter((r) => r.status === "pending").length;
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleString(isAr ? "ar-EG" : "en-EG", { dateStyle: "medium", timeStyle: "short" });

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    if (!sourceId) return;
    setSearching(true);
    setFlash(null);
    const res = await searchSiblingVariantsAction({ source_tenant_id: sourceId, query });
    setSearching(false);
    if (!res.ok) {
      setResults([]);
      setFlash({ text: res.error, error: true });
      return;
    }
    setResults(res.data ?? []);
  }

  function changeSource(id: string) {
    setSourceId(id);
    setResults(null);
    setCart([]);
  }

  function addToCart(v: SiblingVariantRow) {
    setCart((prev) => {
      if (prev.some((l) => l.variant.variant_id === v.variant_id)) return prev;
      if (prev.length >= MAX_TRANSFER_ITEMS) return prev;
      return [...prev, { variant: v, qty: 1 }];
    });
  }

  function setQty(variantId: string, qty: number) {
    setCart((prev) => prev.map((l) => (l.variant.variant_id === variantId ? { ...l, qty } : l)));
  }

  async function submitRequest() {
    if (!sourceId || cart.length === 0) return;
    const over = cart.find((l) => l.qty > l.variant.stock);
    if (over && !confirm(t(
      `الكمية المطلوبة من "${over.variant.product_name_ar}" أكبر من المتاح حالياً (${over.variant.stock}). هل تريد إرسال الطلب على أي حال؟`,
      `Requested qty for "${over.variant.product_name_en}" exceeds current stock (${over.variant.stock}). Send anyway?`
    ))) {
      return;
    }
    setSubmitting(true);
    setFlash(null);
    const res = await createTransferRequestAction({
      source_tenant_id: sourceId,
      note: note.trim() || undefined,
      items: cart.map((l) => ({ source_variant_id: l.variant.variant_id, qty: l.qty })),
    });
    setSubmitting(false);
    if (!res.ok) {
      setFlash({ text: res.error, error: true });
      return;
    }
    setCart([]);
    setNote("");
    setResults(null);
    setQuery("");
    setTab("outgoing");
    setFlash({ text: t(`تم إرسال الطلب ${res.data?.request_no ?? ""} للفرع`, `Request ${res.data?.request_no ?? ""} sent`) });
    refresh();
  }

  async function act(r: TransferRequestView, action: "approve" | "reject" | "cancel" | "receive") {
    let decisionNote: string | undefined;
    if (action === "approve") {
      if (!confirm(t(
        `موافقة على الطلب ${r.requestNo}؟ سيتم خصم الكميات من مخزون فرعك فوراً.`,
        `Approve ${r.requestNo}? Quantities will be deducted from your stock now.`
      ))) return;
    } else if (action === "reject") {
      const reason = prompt(t("سبب الرفض (اختياري):", "Rejection reason (optional):"));
      if (reason === null) return;
      decisionNote = reason;
    } else if (action === "cancel") {
      if (!confirm(t(`إلغاء الطلب ${r.requestNo}؟`, `Cancel ${r.requestNo}?`))) return;
    } else if (action === "receive") {
      if (!confirm(t(
        `تأكيد استلام ${r.requestNo}؟ سيتم إضافة الكميات لمخزون فرعك.`,
        `Confirm receipt of ${r.requestNo}? Quantities will be added to your stock.`
      ))) return;
    }

    setBusyId(r.id);
    setFlash(null);
    let res: { ok: boolean; error?: string; data?: { created_variants?: number } };
    if (action === "approve" || action === "reject") {
      res = await decideTransferRequestAction({ request_id: r.id, approve: action === "approve", note: decisionNote });
    } else if (action === "cancel") {
      res = await cancelTransferRequestAction(r.id);
    } else {
      res = await receiveTransferRequestAction(r.id);
    }
    setBusyId(null);

    if (!res.ok) {
      setFlash({ text: res.error ?? t("تعذر تنفيذ العملية", "Action failed"), error: true });
      return;
    }
    const created = res.data?.created_variants ?? 0;
    const msg: Record<typeof action, string> = {
      approve: t("تمت الموافقة وخصم الكميات من المخزون", "Approved and stock deducted"),
      reject: t("تم رفض الطلب", "Request rejected"),
      cancel: t("تم إلغاء الطلب", "Request cancelled"),
      receive:
        created > 0
          ? t(`تم الاستلام وإضافة ${created} صنف جديد لكتالوج الفرع (اطبع الباركود الجديد)`, `Received; ${created} new item(s) added to your catalog (print new labels)`)
          : t("تم الاستلام وإضافة الكميات للمخزون", "Received and stock added"),
    };
    setFlash({ text: msg[action] });
    refresh();
  }

  const list = tab === "incoming" ? incoming : outgoing;

  return (
    <div className="space-y-6" dir={isAr ? "rtl" : "ltr"}>
      <div className="pb-4 border-b border-line flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display tracking-wider">{t("طلبات النقل بين الفروع", "Branch Transfer Requests")}</h1>
          <p className="text-xs text-muted mt-1">
            {t(
              `اطلب قطع من فروع نفس النشاط، والفرع الآخر يوافق أو يرفض. الفرع الحالي: ${branchName}`,
              `Request items from sibling branches; the other branch approves or rejects. Current branch: ${branchName}`
            )}
          </p>
        </div>
        {isRefreshing && <span className="text-xs text-muted">{t("جاري التحديث...", "Refreshing...")}</span>}
      </div>

      {loadError && <div className="p-3 text-sm border bg-red-50 border-red-200 text-red-700">{loadError}</div>}
      {flash && (
        <div
          role="status"
          className={`p-3 text-sm border ${flash.error ? "bg-red-50 border-red-200 text-red-700" : "bg-emerald-50 border-emerald-200 text-emerald-800"}`}
        >
          {flash.text}
        </div>
      )}

      {/* New request */}
      {siblings.length === 0 ? (
        <div className="bg-white border border-line p-6 text-sm">
          <div className="font-semibold">{t("هذا الفرع غير مربوط بفروع أخرى", "This branch is not linked to other branches")}</div>
          <p className="text-xs text-muted mt-1">
            {t(
              "لتفعيل طلبات النقل، تواصل مع 911 Systems لربط فروع نشاطك ببعضها.",
              "Contact 911 Systems to link your business branches and enable transfer requests."
            )}
          </p>
        </div>
      ) : canRequest ? (
        <div className="bg-white border border-line p-5 space-y-4">
          <h2 className="text-sm font-semibold">{t("طلب قطع من فرع آخر", "Request items from another branch")}</h2>
          <form onSubmit={runSearch} className="grid grid-cols-1 sm:grid-cols-[200px_1fr_auto] gap-3">
            <select
              value={sourceId}
              onChange={(e) => changeSource(e.target.value)}
              aria-label={t("الفرع المطلوب منه", "Source branch")}
              className="h-10 px-2 border border-line text-sm bg-white"
            >
              {siblings.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("ابحث بالاسم أو الباركود أو SKU", "Search by name, barcode or SKU")}
              className="h-10 px-3 border border-line text-sm"
            />
            <button
              type="submit"
              disabled={searching || !sourceId}
              className="h-10 px-5 bg-black text-white text-sm font-semibold hover:bg-gold disabled:opacity-50 cursor-pointer"
            >
              {searching ? t("جاري البحث...", "Searching...") : t("بحث", "Search")}
            </button>
          </form>

          {results !== null && (
            results.length === 0 ? (
              <p className="text-xs text-muted">{t("لا توجد أصناف مطابقة في هذا الفرع.", "No matching items in this branch.")}</p>
            ) : (
              <div className="overflow-x-auto border border-line">
                <table className="w-full text-xs">
                  <thead className="bg-sand/30 border-b border-line">
                    <tr>
                      <th className="p-2 text-start">{t("الصنف", "Item")}</th>
                      <th className="p-2 text-start">{t("المقاس / اللون", "Size / Color")}</th>
                      <th className="p-2 text-start">{t("الكود", "Code")}</th>
                      <th className="p-2 text-start">{t("المتاح", "Available")}</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {results.map((v) => {
                      const inCart = cart.some((l) => l.variant.variant_id === v.variant_id);
                      return (
                        <tr key={v.variant_id}>
                          <td className="p-2 font-medium">{isAr ? v.product_name_ar : v.product_name_en || v.product_name_ar}</td>
                          <td className="p-2">{[v.size, v.color].filter(Boolean).join(" / ") || "—"}</td>
                          <td className="p-2 font-mono" dir="ltr">{v.sku || v.barcode || "—"}</td>
                          <td className={`p-2 font-mono ${v.stock <= 0 ? "text-rose-600" : ""}`}>{v.stock}</td>
                          <td className="p-2 text-end">
                            <button
                              type="button"
                              onClick={() => addToCart(v)}
                              disabled={inCart || v.stock <= 0}
                              className="px-3 py-1 border border-ink text-xs hover:bg-ink hover:text-white disabled:opacity-40 cursor-pointer"
                            >
                              {inCart ? t("مضاف", "Added") : t("+ إضافة", "+ Add")}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {cart.length > 0 && (
            <div className="border border-gold/60 bg-ivory p-4 space-y-3">
              <div className="text-xs font-semibold">{t(`الأصناف المطلوبة (${cart.length})`, `Requested items (${cart.length})`)}</div>
              <ul className="space-y-2">
                {cart.map((l) => (
                  <li key={l.variant.variant_id} className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="flex-1 min-w-40">
                      {isAr ? l.variant.product_name_ar : l.variant.product_name_en || l.variant.product_name_ar}
                      <span className="text-muted"> · {[l.variant.size, l.variant.color].filter(Boolean).join(" / ")}</span>
                    </span>
                    <label className="flex items-center gap-1">
                      {t("الكمية", "Qty")}
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={l.qty}
                        onChange={(e) => setQty(l.variant.variant_id, Math.max(1, parseInt(e.target.value || "1", 10)))}
                        className="w-20 h-8 px-2 border border-line font-mono"
                      />
                    </label>
                    <span className="text-muted">{t(`متاح: ${l.variant.stock}`, `Avail: ${l.variant.stock}`)}</span>
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((x) => x.variant.variant_id !== l.variant.variant_id))}
                      className="text-rose-600 underline cursor-pointer"
                    >
                      {t("حذف", "Remove")}
                    </button>
                  </li>
                ))}
              </ul>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 500))}
                rows={2}
                placeholder={t("ملاحظة للفرع (مثال: محجوزة لعميل)", "Note for the branch (e.g. reserved for a customer)")}
                className="w-full px-3 py-2 border border-line text-sm"
              />
              <button
                type="button"
                onClick={submitRequest}
                disabled={submitting}
                className="px-5 py-2.5 bg-black text-white text-sm font-semibold hover:bg-gold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? t("جاري الإرسال...", "Sending...") : t("إرسال الطلب", "Send request")}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-line p-4 text-xs text-muted">
          {t("حسابك لا يملك صلاحية طلب قطع من فروع أخرى.", "Your account cannot request items from other branches.")}
        </div>
      )}

      {/* Lists */}
      <div className="bg-white border border-line">
        <div className="flex border-b border-line text-sm" role="tablist">
          {(["incoming", "outgoing"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`px-5 py-3 cursor-pointer ${tab === key ? "border-b-2 border-gold font-semibold" : "text-muted"}`}
            >
              {key === "incoming" ? t("الطلبات الواردة", "Incoming") : t("طلباتي الصادرة", "My requests")}
              {key === "incoming" && pendingIncoming > 0 && (
                <span className="ms-2 inline-block min-w-5 px-1.5 text-[11px] bg-[#D4AF37] text-black font-bold">{pendingIncoming}</span>
              )}
            </button>
          ))}
        </div>

        {list.length === 0 ? (
          <p className="p-6 text-xs text-muted">
            {tab === "incoming"
              ? t("لا توجد طلبات واردة من فروع أخرى.", "No incoming requests.")
              : t("لم ترسل أي طلبات بعد.", "You have not sent any requests yet.")}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((r) => {
              const actions = availableTransferActions({ status: r.status, side: r.side, canRequest, canApprove });
              return (
                <li key={r.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm">
                      <span className="font-mono font-semibold" dir="ltr">{r.requestNo}</span>
                      <span className="text-muted">
                        {" · "}
                        {r.side === "incoming" ? t("من: ", "From: ") : t("إلى: ", "To: ")}
                        {r.otherBranchName}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 text-[11px] border ${STATUS_STYLE[r.status]}`}>
                      {STATUS_LABEL[r.status][lang]}
                    </span>
                  </div>
                  <ul className="text-xs space-y-0.5">
                    {r.items.map((i) => (
                      <li key={i.id}>
                        <span className="font-mono font-semibold">×{i.qty}</span> {i.name}
                        {i.variant && <span className="text-muted"> · {i.variant}</span>}
                        {i.code && <span className="text-muted font-mono" dir="ltr"> · {i.code}</span>}
                      </li>
                    ))}
                  </ul>
                  {r.note && <p className="text-xs text-stone-600">{t("ملاحظة: ", "Note: ")}{r.note}</p>}
                  {r.decisionNote && <p className="text-xs text-stone-600">{t("رد الفرع: ", "Reply: ")}{r.decisionNote}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-muted font-mono">{fmtDate(r.createdAt)}</span>
                    {actions.length > 0 && (
                      <div className="flex gap-2">
                        {actions.map((a) => (
                          <button
                            key={a}
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => act(r, a)}
                            className={`px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                              a === "approve" || a === "receive"
                                ? "bg-black text-white hover:bg-gold"
                                : "border border-line hover:border-ink"
                            }`}
                          >
                            {busyId === r.id
                              ? t("جاري...", "Working...")
                              : {
                                  approve: t("موافقة", "Approve"),
                                  reject: t("رفض", "Reject"),
                                  cancel: t("إلغاء الطلب", "Cancel"),
                                  receive: t("تأكيد الاستلام", "Confirm receipt"),
                                }[a]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
