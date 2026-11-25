"use server";

import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const productSchema = z.object({
  name_ar: z.string().min(2, "Arabic name is required"),
  name_en: z.string().min(2, "English name is required"),
  slug: z.string().min(2, "Slug is required").regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with dashes"),
  category_id: z.string().uuid("Invalid category").nullable(),
  description_ar: z.string().optional(),
  description_en: z.string().optional(),
  price: z.number().min(0, "Price must be >= 0"),
  sale_price: z.number().min(0).nullable().optional(),
  cost_price: z.number().min(0).default(0),
  is_featured: z.boolean().default(false),
  is_best_seller: z.boolean().default(false),
  status: z.enum(["active", "draft", "archived"]).default("active"),
});

export async function saveProductAction(formData: FormData) {
  await requireStaff();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const rawData = {
    name_ar: formData.get("name_ar")?.toString()?.trim() || "",
    name_en: formData.get("name_en")?.toString()?.trim() || "",
    slug: formData.get("slug")?.toString()?.trim()?.toLowerCase() || "",
    category_id: formData.get("category_id")?.toString() || null,
    description_ar: formData.get("description_ar")?.toString()?.trim() || "",
    description_en: formData.get("description_en")?.toString()?.trim() || "",
    price: Number(formData.get("price") || 0),
    sale_price: formData.get("sale_price") ? Number(formData.get("sale_price")) : null,
    cost_price: Number(formData.get("cost_price") || 0),
    is_featured: formData.get("is_featured") === "true",
    is_best_seller: formData.get("is_best_seller") === "true",
    status: (formData.get("status")?.toString() || "active") as "active" | "draft" | "archived",
  };

  const parsed = productSchema.safeParse(rawData);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  const payload = parsed.data;

  try {
    if (id) {
      const { error } = await supabase
        .from("products")
        .update(payload)
        .eq("id", id);
      if (error) throw error;
    } else {
      const { data: newProd, error } = await supabase
        .from("products")
        .insert(payload)
        .select("id")
        .single();
      if (error) throw error;

      await supabase.from("product_variants").insert({
        product_id: newProd.id,
        size: "Standard",
        color: "Standard",
        sku: `${payload.slug.toUpperCase()}-STD`,
        stock: 0,
      });
    }

    revalidatePath("/admin/products");
    revalidatePath("/shop");
    return { success: true };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Failed to save product" };
  }
}

export async function deleteProductAction(productId: string) {
  await requireStaff();
  const supabase = await createClient();

  const { data: existingItems } = await supabase
    .from("order_items")
    .select("id")
    .eq("product_id", productId)
    .limit(1);

  if (existingItems && existingItems.length > 0) {
    const { error } = await supabase
      .from("products")
      .update({ status: "archived" })
      .eq("id", productId);
    if (error) throw error;
    revalidatePath("/admin/products");
    return { archived: true, message: "Product has associated orders. It has been safely archived." };
  }

  const { error } = await supabase.from("products").delete().eq("id", productId);
  if (error) throw error;

  revalidatePath("/admin/products");
  return { deleted: true, message: "Product deleted successfully." };
}

export async function saveVariantAction(formData: FormData) {
  await requireStaff();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const product_id = formData.get("product_id")?.toString();
  const size = formData.get("size")?.toString()?.trim() || null;
  const color = formData.get("color")?.toString()?.trim() || null;
  const color_hex = formData.get("color_hex")?.toString()?.trim() || null;
  const sku = formData.get("sku")?.toString()?.trim() || null;
  const stock = Math.max(0, parseInt(formData.get("stock")?.toString() || "0", 10));
  const barcode = formData.get("barcode")?.toString()?.trim() || null;

  if (!product_id) throw new Error("Product ID is required");

  if (id) {
    const { error } = await supabase
      .from("product_variants")
      .update({ size, color, color_hex, sku, stock, barcode })
      .eq("id", id);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("product_variants")
      .insert({ product_id, size, color, color_hex, sku, stock, barcode });
    if (error) throw error;
  }

  revalidatePath(`/admin/products/${product_id}`);
  revalidatePath("/admin/inventory");
  return { success: true };
}

export async function deleteVariantAction(variantId: string, productId: string) {
  await requireStaff();
  const supabase = await createClient();

  const { error } = await supabase.from("product_variants").delete().eq("id", variantId);
  if (error) throw error;

  revalidatePath(`/admin/products/${productId}`);
  revalidatePath("/admin/inventory");
  return { success: true };
}

export async function adjustStockAction(formData: FormData) {
  const session = await requireStaff();
  const supabase = await createClient();

  const variant_id = formData.get("variant_id")?.toString();
  const new_stock = parseInt(formData.get("new_stock")?.toString() || "0", 10);
  const reason = formData.get("reason")?.toString()?.trim() || "Manual adjustment";

  if (!variant_id) throw new Error("Variant ID is required");
  if (new_stock < 0) throw new Error("Stock cannot be negative");

  const { error } = await supabase.rpc("adjust_variant_stock", {
    p_variant_id: variant_id,
    p_new_stock: new_stock,
    p_reason: reason,
    p_actor: session.user.id,
  });

  if (error) {
    const { data: curr } = await supabase
      .from("product_variants")
      .select("stock")
      .eq("id", variant_id)
      .single();

    const oldStock = curr?.stock || 0;
    await supabase.from("product_variants").update({ stock: new_stock }).eq("id", variant_id);

    try {
      await supabase.from("inventory_logs").insert({
        variant_id,
        delta: new_stock - oldStock,
        reason,
        actor: session.user.id,
        previous_stock: oldStock,
        new_stock,
      });
    } catch {
      // ignore
    }
  }

  revalidatePath("/admin/inventory");
  return { success: true };
}

