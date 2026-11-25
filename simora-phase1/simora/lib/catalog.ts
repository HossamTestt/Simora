import { dbPublic } from "@/lib/db";

export type Variant = { id: string; size: string | null; color: string | null; color_hex: string | null; stock: number };
export type Product = {
  id: string;
  slug: string;
  category_id: string | null;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  price: number;
  sale_price: number | null;
  is_featured: boolean;
  is_best_seller: boolean;
  sales_count: number;
  created_at: string;
  product_images: { url: string; sort_order: number }[];
  product_variants: Variant[];
  reviews: { rating: number }[];
};

/** Lightweight product shape used by wishlist and recently-viewed components */
export type CatalogProduct = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  price: number;
  sale_price: number | null;
  images: { url: string; alt: string | null }[];
};

export const PRODUCT_SELECT =
  "id,slug,category_id,name_ar,name_en,description_ar,description_en,price,sale_price,is_featured,is_best_seller,sales_count,created_at," +
  "product_images(url,sort_order),product_variants(id,size,color,color_hex,stock),reviews(rating)";

export const effPrice = (p: Pick<Product, "price" | "sale_price">) => Number(p.sale_price ?? p.price);
export const discountPct = (p: Pick<Product, "price" | "sale_price">) =>
  p.sale_price ? Math.round((1 - Number(p.sale_price) / Number(p.price)) * 100) : 0;
export const totalStock = (p: Product) => p.product_variants.reduce((s, v) => s + v.stock, 0);
export const images = (p: Product) => [...p.product_images].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.url);
export const avgRating = (p: Product) =>
  p.reviews.length ? p.reviews.reduce((s, r) => s + r.rating, 0) / p.reviews.length : 0;

export async function getProducts(): Promise<CatalogProduct[]> {
  const db = dbPublic();
  if (!db) return [];
  const { data } = await db
    .from("products")
    .select("id,slug,name_ar,name_en,price,sale_price,product_images(url,sort_order)")
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (!data) return [];
  type Row = {
    id: string;
    slug: string;
    name_ar: string;
    name_en: string;
    price: number | string;
    sale_price: number | string | null;
    product_images?: { url: string; sort_order?: number }[];
  };

  return (data as unknown as Row[]).map((p) => ({
    id: p.id,
    slug: p.slug,
    name_ar: p.name_ar,
    name_en: p.name_en,
    price: Number(p.price),
    sale_price: p.sale_price ? Number(p.sale_price) : null,
    images: (p.product_images || [])
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((img) => ({ url: img.url, alt: p.name_en })),
  }));
}

