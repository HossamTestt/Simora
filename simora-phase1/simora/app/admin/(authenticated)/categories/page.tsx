import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import CategoriesManager from "./CategoriesManager";

export default async function AdminCategoriesPage() {
  await requireStaff();
  const supabase = await createClient();

  const { data: categories } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order");

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Store Categories</h1>
        <p className="text-xs text-muted mt-1">
          Manage product categories, genders, and navigation hierarchy
        </p>
      </div>

      <CategoriesManager categories={categories || []} />
    </div>
  );
}

