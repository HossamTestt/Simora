/**
 * Deterministic SKU Builder & Validator
 * Format: CATEGORY2-STYLE4-COLOR3-SIZE
 * Example: TS-0012-BLK-M
 */

const CATEGORY_CODES: Record<string, string> = {
  tshirt: "TS",
  "t-shirt": "TS",
  "t-shirts": "TS",
  تيشيرت: "TS",
  تيشيرتات: "TS",
  shirt: "SH",
  shirts: "SH",
  قميص: "SH",
  قمصان: "SH",
  polo: "PL",
  بولو: "PL",
  hoodie: "HD",
  hoodies: "HD",
  هودي: "HD",
  jacket: "JK",
  jackets: "JK",
  جاكيت: "JK",
  pants: "PT",
  trousers: "PT",
  بنطلون: "PT",
  jeans: "JN",
  جينز: "JN",
  shorts: "SR",
  شورت: "SR",
  shoes: "FW",
  footwear: "FW",
  احذية: "FW",
  أحذية: "FW",
  accessories: "AC",
  اكسسوارات: "AC",
  إكسسوارات: "AC",
};

const COLOR_CODES: Record<string, string> = {
  black: "BLK",
  اسود: "BLK",
  أسود: "BLK",
  white: "WHT",
  ابيض: "WHT",
  أبيض: "WHT",
  navy: "NVY",
  كحلي: "NVY",
  blue: "BLU",
  ازرق: "BLU",
  أزرق: "BLU",
  red: "RED",
  احمر: "RED",
  أحمر: "RED",
  green: "GRN",
  اخضر: "GRN",
  أخضر: "GRN",
  olive: "OLV",
  زيتوني: "OLV",
  beige: "BGE",
  بيج: "BGE",
  grey: "GRY",
  gray: "GRY",
  رمادي: "GRY",
  brown: "BRN",
  بني: "BRN",
  gold: "GLD",
  ذهبي: "GLD",
  standard: "STD",
};

export function resolveCategoryCode(category?: string | null): string {
  if (!category) return "GN";
  const clean = category.trim().toLowerCase();
  if (CATEGORY_CODES[clean]) return CATEGORY_CODES[clean];
  const ascii = clean.replace(/[^a-z0-9]/g, "").toUpperCase();
  if (ascii.length >= 2) return ascii.slice(0, 2);
  return "GN";
}

export function resolveColorCode(color?: string | null): string {
  if (!color) return "STD";
  const clean = color.trim().toLowerCase();
  if (COLOR_CODES[clean]) return COLOR_CODES[clean];
  const ascii = clean.replace(/[^a-z0-9]/g, "").toUpperCase();
  if (ascii.length >= 3) return ascii.slice(0, 3);
  if (ascii.length > 0) return ascii.padEnd(3, "X");
  return "STD";
}

export function resolveSizeCode(size?: string | null): string {
  if (!size) return "OS";
  const ascii = size.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return ascii || "OS";
}

export function buildStructuredSku(params: {
  category?: string | null;
  styleNumber: number;
  color?: string | null;
  size?: string | null;
}): string {
  const cat2 = resolveCategoryCode(params.category);
  const style4 = String(Math.max(1, Math.floor(params.styleNumber))).padStart(4, "0");
  const color3 = resolveColorCode(params.color);
  const size = resolveSizeCode(params.size);
  return `${cat2}-${style4}-${color3}-${size}`;
}

export function isValidSku(sku: string): boolean {
  const clean = sku.trim().toUpperCase();
  return /^[A-Z0-9]{2,12}(-[A-Z0-9]{1,12})+$/.test(clean) || /^[A-Z0-9_-]{3,40}$/.test(clean);
}
