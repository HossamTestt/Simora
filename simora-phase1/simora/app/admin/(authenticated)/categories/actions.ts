"use server";

import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const categorySchema = z.object({
  name_en: z.string().min(2, "English name is required"),
  name_ar: z.string().min(2, "Arabic name is required"),
  slug: z.string().min(2, "Slug is required").regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with dashes"),
  gender: z.enum(["men", "women", "unisex", "accessories"]).default("women"),
  sort_order: z.number().int().default(0),
  is_active: z.boolean().default(true),
});

export async function saveCategoryAction(formData: FormData) {
  await requireStaff();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const raw = {
    name_en: formData.get("name_en")?.toString()?.trim() || "",
    name_ar: formData.get("name_ar")?.toString()?.trim() || "",
    slug: formData.get("slug")?.toString()?.trim()?.toLowerCase() || "",
    gender: (formData.get("gender")?.toString() || "women") as "men" | "women" | "unisex" | "accessories",
    sort_order: parseInt(formData.get("sort_order")?.toString() || "0", 10),
    is_active: formData.get("is_active") === "true",
  };

  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    if (id) {
      const { error } = await supabase.from("categories").update(parsed.data).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("categories").insert(parsed.data);
      if (error) throw error;
    }

    revalidatePath("/admin/categories");
    revalidatePath("/shop");
    return { success: true };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Failed to save category" };
  }
}

export async function deleteCategoryAction(categoryId: string) {
  await requireStaff();
  const supabase = await createClient();

  const { count } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", categoryId);

  if (count && count > 0) {
    return { error: `Cannot delete: ${count} product(s) are assigned to this category. Reassign them first.` };
  }

  const { error } = await supabase.from("categories").delete().eq("id", categoryId);
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/admin/categories");
  return { success: true };
}

