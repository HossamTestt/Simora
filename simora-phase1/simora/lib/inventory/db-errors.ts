/**
 * Maps exception codes raised by the phase 14 inventory / transfer RPCs to
 * user-facing messages. Unknown errors fall back to a generic message so raw
 * database details are never shown to cashiers.
 */
const MESSAGES: Record<string, { ar: string; en: string }> = {
  forbidden: { ar: "غير مصرح لك بتنفيذ هذه العملية", en: "You are not allowed to perform this action" },
  cross_tenant_variant: { ar: "الصنف لا يتبع هذا الفرع", en: "This item does not belong to this branch" },
  cross_tenant_stock_movement: { ar: "الصنف لا يتبع هذا الفرع", en: "This item does not belong to this branch" },
  cross_tenant_branch: { ar: "الفرع المحدد لا يتبع حسابك", en: "The selected branch does not belong to your account" },
  not_sibling_branch: {
    ar: "الفرع المطلوب ليس من فروع نفس النشاط أو موقوف حالياً",
    en: "The selected branch is not part of the same business or is suspended",
  },
  insufficient_stock: { ar: "الكمية المتاحة في الفرع لا تكفي لتنفيذ الطلب", en: "Not enough stock to fulfil this request" },
  invalid_status: { ar: "حالة الطلب تغيرت، حدّث الصفحة", en: "The request status changed, please refresh" },
  request_not_found: { ar: "الطلب غير موجود", en: "Request not found" },
  invalid_items: { ar: "أضف صنفاً واحداً على الأقل", en: "Add at least one item" },
  too_many_items: { ar: "عدد الأصناف أكبر من المسموح", en: "Too many items" },
  invalid_qty: { ar: "الكمية غير صالحة", en: "Invalid quantity" },
  invalid_counted_qty: { ar: "الكمية المعدودة غير صالحة", en: "Invalid counted quantity" },
  same_branch: { ar: "اختر فرعين مختلفين", en: "Choose two different branches" },
  source_variant_missing: {
    ar: "الصنف حُذف من الفرع المصدر، ألغِ الطلب وأنشئ طلباً جديداً",
    en: "The item was deleted in the source branch; cancel and create a new request",
  },
  stock_cannot_be_negative: { ar: "المخزون لا يمكن أن يكون بالسالب", en: "Stock cannot be negative" },
};

export const KNOWN_DB_ERROR_CODES = Object.keys(MESSAGES);

export function mapInventoryDbError(message: string | null | undefined, lang: "ar" | "en" = "ar"): string {
  const raw = message ?? "";
  for (const code of KNOWN_DB_ERROR_CODES) {
    if (raw.includes(code)) return MESSAGES[code][lang];
  }
  if (/row-level security|permission denied/i.test(raw)) return MESSAGES.forbidden[lang];
  return lang === "ar" ? "تعذر تنفيذ العملية، حاول مرة أخرى" : "The operation failed, please try again";
}
