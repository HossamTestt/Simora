/**
 * Pure TypeScript Product Import Normalizer & Validator
 * - Arabic-Indic digit normalization (٠١٢٣٤٥٦٧٨٩ -> 0123456789)
 * - Egyptian price normalization ("١,٢٥٠.٥٠ ج.م" -> 1250.5)
 * - Scientific-notation barcode corruption detector ("6.22E+12" -> rejected)
 * - Arabic & English column aliases
 * - Empty row ignoring & duplicate detection
 */

export function normalizeArabicDigits(input: string): string {
  const arNums = "٠١٢٣٤٥٦٧٨٩";
  const faNums = "۰۱۲۳۴۵۶۷۸۹";
  return input
    .replace(/[٠-٩]/g, (d) => String(arNums.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(faNums.indexOf(d)));
}

export function normalizeEgyptianPrice(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = normalizeArabicDigits(String(raw ?? ""))
    .replace(/ج\.?م\.?|جنيه|EGP|LE/gi, "")
    .replace(/٬/g, "")
    .replace(/,/g, "")
    .replace(/٫/g, ".")
    .trim();
  if (!str) return null;
  const val = Number(str);
  return Number.isFinite(val) ? val : null;
}

export function normalizeInteger(raw: unknown, fallback = 0): number {
  if (typeof raw === "number") return Math.trunc(raw);
  const str = normalizeArabicDigits(String(raw ?? ""))
    .replace(/[,٬\s]/g, "")
    .trim();
  if (!str) return fallback;
  const parsed = parseInt(str, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function isScientificNotationBarcode(raw: string): boolean {
  const clean = normalizeArabicDigits(raw).trim();
  return /^\d+(\.\d+)?[eE][+-]?\d+$/.test(clean);
}

export type CanonicalImportField =
  | "name_ar"
  | "name_en"
  | "category"
  | "price"
  | "sale_price"
  | "cost_price"
  | "sku"
  | "barcode"
  | "size"
  | "color"
  | "stock";

export const COLUMN_ALIASES: Record<CanonicalImportField, string[]> = {
  name_ar: ["name_ar", "product_name_ar", "اسم المنتج", "الاسم بالعربي", "الاسم", "اسم الصنف", "الصنف"],
  name_en: ["name_en", "product_name_en", "product_name", "name", "title", "الاسم بالانجليزي"],
  category: ["category", "category_slug", "القسم", "الفئة", "التصنيف"],
  price: ["price", "selling_price", "سعر البيع", "السعر"],
  sale_price: ["sale_price", "discount_price", "سعر العرض", "سعر الخصم"],
  cost_price: ["cost_price", "cost", "سعر التكلفة", "التكلفة"],
  sku: ["sku", "كود الصنف", "كود المنتج", "الكود"],
  barcode: ["barcode", "ean", "ean13", "الباركود", "باركود"],
  size: ["size", "المقاس", "مقاس"],
  color: ["color", "اللون", "لون"],
  stock: ["stock", "qty", "quantity", "الكمية", "الرصيد", "الرصيد الافتتاحي", "المخزون"],
};

export function detectColumnMapping(headers: string[]): Partial<Record<CanonicalImportField, string>> {
  const mapping: Partial<Record<CanonicalImportField, string>> = {};
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.replace(/^\uFEFF/, "").trim().toLowerCase(),
  }));

  for (const field of Object.keys(COLUMN_ALIASES) as CanonicalImportField[]) {
    const aliases = COLUMN_ALIASES[field].map((a) => a.toLowerCase());
    const found = normalizedHeaders.find((h) => aliases.includes(h.norm));
    if (found) {
      mapping[field] = found.raw;
    }
  }
  return mapping;
}

export interface NormalizedImportRow {
  rowIndex: number;
  name_ar: string;
  name_en: string;
  category: string;
  price: number;
  sale_price: number | null;
  cost_price: number;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  stock: number;
  status: "ready" | "auto_completed" | "rejected";
  autoCompletedFields: string[];
  errors: string[];
  raw: Record<string, unknown>;
}

export function validateAndNormalizeRows(
  rawRows: Record<string, unknown>[],
  mapping: Partial<Record<CanonicalImportField, string>>
): NormalizedImportRow[] {
  const seenSkus = new Map<string, number>();
  const seenBarcodes = new Map<string, number>();
  const results: NormalizedImportRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const values = Object.values(raw).map((v) => String(v ?? "").trim());
    if (values.every((v) => v === "")) {
      continue; // Ignore completely empty rows
    }

    const getVal = (field: CanonicalImportField) => {
      const col = mapping[field];
      return col ? String(raw[col] ?? "").trim() : "";
    };

    const nameArRaw = getVal("name_ar");
    const nameEnRaw = getVal("name_en");
    const nameAr = nameArRaw || nameEnRaw;
    const nameEn = nameEnRaw || nameArRaw;

    const priceVal = normalizeEgyptianPrice(getVal("price"));
    const salePriceRaw = getVal("sale_price");
    const salePriceVal = salePriceRaw ? normalizeEgyptianPrice(salePriceRaw) : null;
    const costPriceRaw = getVal("cost_price");
    const costPriceVal = costPriceRaw ? normalizeEgyptianPrice(costPriceRaw) ?? 0 : 0;

    const skuRaw = normalizeArabicDigits(getVal("sku")).toUpperCase();
    const barcodeRaw = normalizeArabicDigits(getVal("barcode"));
    const category = getVal("category") || "general";
    const size = normalizeArabicDigits(getVal("size")) || "OS";
    const color = getVal("color") || "Standard";
    const stock = Math.max(0, normalizeInteger(getVal("stock"), 0));

    const errors: string[] = [];
    const autoCompletedFields: string[] = [];

    if (!nameAr) {
      errors.push("اسم المنتج مطلوب (Product name is required)");
    }
    if (priceVal === null || priceVal <= 0) {
      errors.push("سعر البيع يجب أن يكون أكبر من صفر (Price must be > 0)");
    }
    if (salePriceVal !== null && priceVal !== null && salePriceVal > priceVal) {
      errors.push("سعر العرض لا يمكن أن يتجاوز سعر البيع الأساسي");
    }
    if (barcodeRaw && isScientificNotationBarcode(barcodeRaw)) {
      errors.push(
        `الباركود تالف بصيغة علمية (${barcodeRaw}) — يرجى تنسيق العمود كـ Text في Excel`
      );
    }

    if (skuRaw) {
      const prev = seenSkus.get(skuRaw);
      if (prev !== undefined) {
        errors.push(`كود SKU "${skuRaw}" مكرر مع الصف رقم ${prev}`);
      } else {
        seenSkus.set(skuRaw, i + 1);
      }
    } else {
      autoCompletedFields.push("sku");
    }

    if (barcodeRaw && !isScientificNotationBarcode(barcodeRaw)) {
      const prevBc = seenBarcodes.get(barcodeRaw);
      if (prevBc !== undefined) {
        errors.push(`الباركود "${barcodeRaw}" مكرر مع الصف رقم ${prevBc}`);
      } else {
        seenBarcodes.set(barcodeRaw, i + 1);
      }
    } else if (!barcodeRaw) {
      autoCompletedFields.push("barcode");
    }

    if (!getVal("category")) autoCompletedFields.push("category");
    if (!getVal("size")) autoCompletedFields.push("size");
    if (!getVal("color")) autoCompletedFields.push("color");

    const status: NormalizedImportRow["status"] =
      errors.length > 0
        ? "rejected"
        : autoCompletedFields.length > 0
        ? "auto_completed"
        : "ready";

    results.push({
      rowIndex: i + 1,
      name_ar: nameAr,
      name_en: nameEn,
      category,
      price: priceVal ?? 0,
      sale_price: salePriceVal,
      cost_price: Math.max(0, costPriceVal),
      sku: skuRaw,
      barcode: barcodeRaw,
      size,
      color,
      stock,
      status,
      autoCompletedFields,
      errors,
      raw,
    });
  }

  return results;
}
