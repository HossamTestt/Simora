import type { Product, Variant } from '../types/pos';

export interface ProductGroup {
  productId: string;
  name: string;
  category: string;
  price: number;
  /** Original price when the product is on sale, otherwise null. */
  compareAt: number | null;
  variants: Variant[];
  totalStock: number;
  /** True when variants differ by colour, so chips must show the colour too. */
  multiColor: boolean;
}

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL'];

function sizeRank(size: string | null): number {
  if (!size) return 999;
  const up = size.trim().toUpperCase();
  const i = SIZE_ORDER.indexOf(up);
  if (i >= 0) return i;
  const n = parseFloat(up);
  return Number.isFinite(n) ? 100 + n : 500;
}

export const FALLBACK_CATEGORY = 'عام';

/**
 * Groups sellable variants under their product so the cashier sees one card per product
 * with its sizes as quick-add chips, instead of one card per size.
 */
export function groupVariants(
  variants: Variant[],
  products: Product[],
  lang: 'ar' | 'en'
): ProductGroup[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const groups = new Map<string, ProductGroup>();

  for (const v of variants) {
    let g = groups.get(v.product_id);
    if (!g) {
      const p = byId.get(v.product_id);
      const sale = p?.sale_price ?? null;
      const base = p?.price ?? 0;
      const name = p ? (lang === 'en' && p.name_en ? p.name_en : p.name_ar || p.name_en) : v.name_snapshot;
      g = {
        productId: v.product_id,
        name: name || v.name_snapshot,
        category: p?.category_name || FALLBACK_CATEGORY,
        price: sale ?? base,
        compareAt: sale != null && sale < base ? base : null,
        variants: [],
        totalStock: 0,
        multiColor: false,
      };
      groups.set(v.product_id, g);
    }
    g.variants.push(v);
    g.totalStock += Math.max(0, v.stock);
  }

  for (const g of groups.values()) {
    g.variants.sort((a, b) => sizeRank(a.size) - sizeRank(b.size) || (a.color ?? '').localeCompare(b.color ?? ''));
    g.multiColor = new Set(g.variants.map((v) => v.color ?? '')).size > 1;
  }
  return Array.from(groups.values());
}

export function filterGroups(groups: ProductGroup[], category: string, query: string): ProductGroup[] {
  const q = query.trim().toLowerCase();
  return groups.filter((g) => {
    if (category !== 'ALL' && g.category !== category) return false;
    if (!q) return true;
    if (g.name.toLowerCase().includes(q)) return true;
    return g.variants.some(
      (v) =>
        v.sku.toLowerCase().includes(q) ||
        v.name_snapshot.toLowerCase().includes(q) ||
        (v.barcode ?? '').toLowerCase().includes(q)
    );
  });
}

export function variantChipLabel(v: Variant, multiColor: boolean): string {
  const size = v.size || v.sku;
  return multiColor && v.color ? `${size} · ${v.color}` : size;
}
