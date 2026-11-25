import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import ProductRowActions from "./ProductRowActions";

interface ProductsPageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
    status?: string;
  }>;
}

export default async function AdminProductsPage({ searchParams }: ProductsPageProps) {
  await requireStaff();
  const params = await searchParams;
  const q = params.q?.trim() || "";
  const cat = params.category || "all";
  const status = params.status || "all";

  const supabase = await createClient();

  // Fetch categories for filtering
  const { data: categories } = await supabase
    .from("categories")
    .select("id, name_en, name_ar")
    .order("sort_order");

  // Fetch products with variants and images
  let query = supabase
    .from("products")
    .select(`
      id, slug, name_ar, name_en, price, sale_price, cost_price,
      is_featured, is_best_seller, status, sales_count, created_at,
      category_id,
      categories (name_en, name_ar),
      product_variants (id, stock),
      product_images (url, sort_order)
    `)
    .order("created_at", { ascending: false });

  if (q) {
    query = query.or(`name_ar.ilike.%${q}%,name_en.ilike.%${q}%,slug.ilike.%${q}%`);
  }
  if (cat !== "all") {
    query = query.eq("category_id", cat);
  }
  if (status !== "all") {
    query = query.eq("status", status);
  }

  const { data: products, error } = await query;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display tracking-wider">Product Catalog</h1>
          <p className="text-xs text-muted mt-1">
            Manage luxury garments, variants, photography, and inventory
          </p>
        </div>
        <Link
          href="/admin/products/new"
          className="h-10 px-5 bg-black text-white hover:bg-gold text-xs tracking-wider uppercase font-medium flex items-center justify-center gap-2 transition-colors"
        >
          <span>+ Add New Product</span>
        </Link>
      </div>

      {/* Filter Bar */}
      <form method="GET" className="bg-white border border-line p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
              Search Products
            </label>
            <input
              type="text"
              name="q"
              defaultValue={q}
              placeholder="Search by name in Arabic, English, or slug..."
              className="w-full h-9 px-3 border border-line text-xs bg-transparent focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
              Category
            </label>
            <select
              name="category"
              defaultValue={cat}
              className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none focus:border-black"
            >
              <option value="all">All Categories</option>
              {(categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_en} ({c.name_ar})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Status
              </label>
              <select
                name="status"
                defaultValue={status}
                className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none focus:border-black"
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <button
              type="submit"
              className="h-9 px-4 bg-black text-white text-xs uppercase tracking-wider font-medium hover:bg-gold transition-colors"
            >
              Filter
            </button>
          </div>
        </div>
      </form>

      {/* Products Table */}
      <div className="bg-white border border-line overflow-hidden">
        {error ? (
          <div className="p-8 text-center text-rose-700 text-sm">
            Error loading catalog: {error.message}
          </div>
        ) : !products || products.length === 0 ? (
          <div className="p-16 text-center">
            <p className="text-sm font-medium text-stone-700">No products found</p>
            <p className="text-xs text-muted mt-1">Try modifying your search or add a new product.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-line bg-sand/20 text-muted uppercase tracking-wider text-[10px]">
                  <th className="py-3.5 px-4 text-start font-semibold">Product</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Category</th>
                  <th className="py-3.5 px-4 text-end font-semibold">Price</th>
                  <th className="py-3.5 px-4 text-end font-semibold">Cost</th>
                  <th className="py-3.5 px-4 text-center font-semibold">Total Stock</th>
                  <th className="py-3.5 px-4 text-center font-semibold">Status</th>
                  <th className="py-3.5 px-4 text-end font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {products.map((p) => {
                  const images = Array.isArray(p.product_images) ? p.product_images : [];
                  const mainImage = images[0]?.url;
                  const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
                  const totalStock = variants.reduce((acc, v) => acc + (v.stock || 0), 0);
                  const catData = Array.isArray(p.categories) ? p.categories[0] : p.categories;

                  return (
                    <tr key={p.id} className="hover:bg-sand/10 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-14 bg-sand/30 border border-line flex-shrink-0 overflow-hidden flex items-center justify-center">
                            {mainImage ? (
                              <img
                                src={mainImage}
                                alt={p.name_en}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[9px] text-stone-400 uppercase font-mono">
                                No img
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-black text-xs">{p.name_en}</div>
                            <div className="text-[11px] text-stone-600 font-arabic">{p.name_ar}</div>
                            <div className="text-[10px] text-muted font-mono mt-0.5">/{p.slug}</div>
                            <div className="flex gap-1.5 mt-1">
                              {p.is_featured && (
                                <span className="text-[9px] bg-amber-100 text-amber-800 px-1 font-semibold uppercase">
                                  Featured
                                </span>
                              )}
                              {p.is_best_seller && (
                                <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1 font-semibold uppercase">
                                  Best Seller
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-stone-700">
                        {catData ? (
                          <div>
                            <div>{catData.name_en}</div>
                            <div className="text-[10px] text-muted font-arabic">{catData.name_ar}</div>
                          </div>
                        ) : (
                          <span className="text-muted">Uncategorized</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-end whitespace-nowrap">
                        {p.sale_price ? (
                          <div>
                            <span className="font-semibold text-rose-700">
                              {Number(p.sale_price).toLocaleString()} EGP
                            </span>
                            <div className="text-[10px] text-muted line-through">
                              {Number(p.price).toLocaleString()} EGP
                            </div>
                          </div>
                        ) : (
                          <span className="font-semibold text-black">
                            {Number(p.price).toLocaleString()} EGP
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-end text-muted whitespace-nowrap font-mono">
                        {Number(p.cost_price || 0).toLocaleString()} EGP
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`font-semibold font-mono ${
                            totalStock === 0
                              ? "text-rose-600"
                              : totalStock <= 5
                              ? "text-amber-600"
                              : "text-emerald-700"
                          }`}
                        >
                          {totalStock} pcs
                        </span>
                        <div className="text-[10px] text-muted">
                          {variants.length} {variants.length === 1 ? "variant" : "variants"}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-block text-[9px] px-2 py-0.5 font-bold uppercase border ${
                            p.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : p.status === "draft"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-stone-100 text-stone-600 border-stone-200"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-end whitespace-nowrap">
                        <ProductRowActions productId={p.id} slug={p.slug} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

