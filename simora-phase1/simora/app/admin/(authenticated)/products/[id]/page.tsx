import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import ProductForm from "../ProductForm";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const supabase = await createClient();

  const { data: product, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !product) {
    notFound();
  }

  const { data: categories } = await supabase
    .from("categories")
    .select("id, name_en, name_ar")
    .order("sort_order");

  const { data: variants } = await supabase
    .from("product_variants")
    .select("id, size, color, color_hex, sku, stock, barcode")
    .eq("product_id", id);

  const { data: images } = await supabase
    .from("product_images")
    .select("id, url, alt, sort_order")
    .eq("product_id", id)
    .order("sort_order");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/products"
            className="p-2 border border-line hover:bg-sand/30 text-stone-600 transition-colors"
          >
            ←
          </Link>
          <div>
            <h1 className="text-2xl font-display tracking-wider">
              Edit Product: {product.name_en}
            </h1>
            <p className="text-xs text-muted mt-1 font-arabic">
              {product.name_ar} • /{product.slug}
            </p>
          </div>
        </div>

        <Link
          href={`/product/${product.slug}`}
          target="_blank"
          className="h-9 px-3 border border-line text-xs flex items-center gap-1 hover:bg-sand/20"
        >
          <span>View on Store</span>
          <span>↗</span>
        </Link>
      </div>

      <ProductForm
        categories={categories || []}
        product={product}
        variants={variants || []}
        images={images || []}
      />
    </div>
  );
}

