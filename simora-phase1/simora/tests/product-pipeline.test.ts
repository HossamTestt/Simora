import { describe, it, expect } from "vitest";
import {
  computeEan13CheckDigit,
  generateEan13FromSequence,
  isValidEan13,
  isValidBarcode,
  ean13ToSVG,
} from "../lib/ean13";
import { buildStructuredSku, resolveCategoryCode, resolveColorCode } from "../lib/sku";
import {
  normalizeArabicDigits,
  normalizeEgyptianPrice,
  isScientificNotationBarcode,
  detectColumnMapping,
  validateAndNormalizeRows,
} from "../lib/import-parser";
import { resolvePermissions } from "../lib/auth/permissions";

describe("EAN-13 Barcode Engine", () => {
  it("computes valid GS1 check digits and renders SVG", () => {
    const code = generateEan13FromSequence(100001);
    expect(code).toHaveLength(13);
    expect(code.startsWith("200")).toBe(true);
    expect(isValidEan13(code)).toBe(true);

    const bad = code.slice(0, 12) + ((Number(code[12]) + 1) % 10);
    expect(isValidEan13(bad)).toBe(false);
    expect(computeEan13CheckDigit("200000100001")).toBe(Number(code[12]));

    const svg = ean13ToSVG(code);
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect");
  });

  it("rejects scientific notation barcodes", () => {
    expect(isValidBarcode("6.22E+12")).toBe(false);
    expect(isScientificNotationBarcode("6.223001E+12")).toBe(true);
    expect(isValidBarcode("6223001360013")).toBe(isValidEan13("6223001360013"));
  });
});

describe("Structured SKU Builder", () => {
  it("builds CATEGORY2-STYLE4-COLOR3-SIZE format from Arabic and English", () => {
    expect(resolveCategoryCode("تيشيرتات")).toBe("TS");
    expect(resolveColorCode("أسود")).toBe("BLK");
    expect(
      buildStructuredSku({
        category: "تيشيرتات",
        styleNumber: 12,
        color: "أسود",
        size: "m",
      })
    ).toBe("TS-0012-BLK-M");
  });
});

describe("Product Import Normalizer & Validator", () => {
  it("normalizes Arabic digits and Egyptian prices", () => {
    expect(normalizeArabicDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(normalizeEgyptianPrice("١,٢٥٠.٥٠ ج.م")).toBe(1250.5);
    expect(normalizeEgyptianPrice("450 EGP")).toBe(450);
  });

  it("detects Arabic/English columns, ignores empty rows, rejects corrupted barcodes, and auto-completes missing fields", () => {
    const headers = ["اسم المنتج", "سعر البيع", "الباركود", "الكمية"];
    const mapping = detectColumnMapping(headers);
    expect(mapping.name_ar).toBe("اسم المنتج");
    expect(mapping.price).toBe("سعر البيع");

    const rows = [
      { "اسم المنتج": "", "سعر البيع": "", "الباركود": "", "الكمية": "" }, // empty -> ignored
      { "اسم المنتج": "قميص كتان", "سعر البيع": "٥٥٠ ج.م", "الباركود": "", "الكمية": "١٠" }, // auto-completed
      { "اسم المنتج": "بنطلون جينز", "سعر البيع": "800", "الباركود": "6.22E+12", "الكمية": "5" }, // rejected
    ];

    const res = validateAndNormalizeRows(rows, mapping);
    expect(res).toHaveLength(2);
    expect(res[0].status).toBe("auto_completed");
    expect(res[0].price).toBe(550);
    expect(res[0].stock).toBe(10);
    expect(res[1].status).toBe("rejected");
  });
});

describe("RBAC Permission Guard", () => {
  it("keeps manage_staff strictly owner-only", () => {
    const adminPerms = resolvePermissions("admin", { manage_staff: true });
    expect(adminPerms.manage_staff).toBe(false);
    const ownerPerms = resolvePermissions("owner");
    expect(ownerPerms.manage_staff).toBe(true);
  });
});
