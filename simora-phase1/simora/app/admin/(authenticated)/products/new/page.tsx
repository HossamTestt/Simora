import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import ProductForm from "../ProductForm";

export default async function NewProductPage() {
  await requireStaff();
  const supabase = await createClient();

  const { data: categories } = await supabase
    .from("categories")
    .select("id, name_en, name_ar")
    .order("sort_order");

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 pb-4 border-b border-line">
        <Link
          href="/admin/products"
          className="p-2 border border-line hover:bg-sand/30 text-stone-600 transition-colors"
        >
          ←
        </Link>
        <div>
          <h1 className="text-2xl font-display tracking-wider">Create New Product</h1>
          <p className="text-xs text-muted mt-1">
            Publish an item to the catalog with pricing, Arabic/English copy, and categories
          </p>
        </div>
      </div>

      <ProductForm categories={categories || []} />
    </div>
  );
}

