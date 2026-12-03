"use server";

import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { resolvePermissions } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { buildStructuredSku } from "@/lib/sku";
import { generateEan13FromSequence, isValidBarcode } from "@/lib/ean13";
import { writeAuditLog } from "@/lib/audit";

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
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    return { error: "غير مصرح لك بتعديل المنتجات (edit_inventory required)" };
  }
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
      const { data: prev } = await supabase
        .from("products")
        .select("price, sale_price, cost_price, status")
        .eq("id", id)
        .single();

      const { error } = await supabase
        .from("products")
        .update(payload)
        .eq("id", id);
      if (error) throw error;

      if (
        prev &&
        (prev.price !== payload.price ||
          prev.sale_price !== payload.sale_price ||
          prev.cost_price !== payload.cost_price)
      ) {
        await writeAuditLog({
          tenantId: session.tenantId,
          actorId: session.user.id,
          actorEmail: session.user.email,
          action: "product_price_updated",
          entityType: "product",
          entityId: id,
          oldValues: prev,
          newValues: {
            price: payload.price,
            sale_price: payload.sale_price ?? null,
            cost_price: payload.cost_price,
          },
        });
      }
    } else {
      const { data: newProd, error } = await supabase
        .from("products")
        .insert({ ...payload, tenant_id: session.tenantId })
        .select("id")
        .single();
      if (error) throw error;

      const { data: styleSeq } = await supabase.rpc("next_style_code", {
        p_tenant_id: session.tenantId,
      });
      const styleNum = typeof styleSeq === "number" ? styleSeq : Math.floor(1000 + Math.random() * 8999);
      const { data: eanCode } = await supabase.rpc("next_ean13_barcode", {
        p_tenant_id: session.tenantId,
      });
      const barcode =
        typeof eanCode === "string" && eanCode.length === 13
          ? eanCode
          : generateEan13FromSequence(Date.now() % 1000000);

      await supabase.from("product_variants").insert({
        tenant_id: session.tenantId,
        product_id: newProd.id,
        size: "OS",
        color: "Standard",
        sku: buildStructuredSku({ styleNumber: styleNum, color: "Standard", size: "OS" }),
        barcode,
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
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    throw new Error("غير مصرح لك بحذف المنتجات");
  }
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
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    throw new Error("غير مصرح لك بتعديل المتغيرات");
  }
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const product_id = formData.get("product_id")?.toString();
  const size = formData.get("size")?.toString()?.trim() || "OS";
  const color = formData.get("color")?.toString()?.trim() || "Standard";
  const color_hex = formData.get("color_hex")?.toString()?.trim() || null;
  let sku = formData.get("sku")?.toString()?.trim()?.toUpperCase() || null;
  const desiredStock = Math.max(0, parseInt(formData.get("stock")?.toString() || "0", 10));
  let barcode = formData.get("barcode")?.toString()?.trim() || null;

  if (!product_id) throw new Error("Product ID is required");
  if (barcode && !isValidBarcode(barcode)) {
    throw new Error("صيغة الباركود غير صالحة");
  }

  let variantId = id;
  if (id) {
    const { data: curr } = await supabase
      .from("product_variants")
      .select("sku, sku_locked")
      .eq("id", id)
      .single();
    if (curr?.sku_locked && sku && sku !== curr.sku) {
      throw new Error("لا يمكن تعديل كود SKU بعد أول عملية بيع أو طباعة ملصق");
    }
    const { error } = await supabase
      .from("product_variants")
      .update({ size, color, color_hex, sku, barcode })
      .eq("id", id);
    if (error) throw error;
  } else {
    if (!sku) {
      const { data: styleSeq } = await supabase.rpc("next_style_code", { p_tenant_id: session.tenantId });
      const styleNum = typeof styleSeq === "number" ? styleSeq : Math.floor(1000 + Math.random() * 8999);
      sku = buildStructuredSku({ styleNumber: styleNum, color, size });
    }
    if (!barcode) {
      const { data: eanCode } = await supabase.rpc("next_ean13_barcode", { p_tenant_id: session.tenantId });
      barcode =
        typeof eanCode === "string" && eanCode.length === 13
          ? eanCode
          : generateEan13FromSequence(Date.now() % 1000000);
    }
    // Always insert with stock = 0; append-only stock_movements updates stock
    const { data: created, error } = await supabase
      .from("product_variants")
      .insert({ tenant_id: session.tenantId, product_id, size, color, color_hex, sku, stock: 0, barcode })
      .select("id")
      .single();
    if (error) throw error;
    variantId = created.id;
  }

  if (variantId) {
    await supabase.rpc("adjust_variant_stock", {
      p_variant_id: variantId,
      p_new_stock: desiredStock,
      p_reason: id ? "Variant edit adjustment" : "Initial variant stock",
      p_actor: session.user.id,
    });
  }

  revalidatePath(`/admin/products/${product_id}`);
  revalidatePath("/admin/inventory");
  return { success: true };
}

export async function deleteVariantAction(variantId: string, productId: string) {
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    throw new Error("غير مصرح لك بحذف المتغيرات");
  }
  const supabase = await createClient();

  const { error } = await supabase.from("product_variants").delete().eq("id", variantId);
  if (error) throw error;

  revalidatePath(`/admin/products/${productId}`);
  revalidatePath("/admin/inventory");
  return { success: true };
}

export async function adjustStockAction(formData: FormData) {
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    throw new Error("غير مصرح لك بتعديل المخزون");
  }
  const supabase = await createClient();

  const variant_id = formData.get("variant_id")?.toString();
  const new_stock = parseInt(formData.get("new_stock")?.toString() || "0", 10);
  const reason = formData.get("reason")?.toString()?.trim() || "Manual adjustment";

  if (!variant_id) throw new Error("Variant ID is required");
  if (new_stock < 0) throw new Error("Stock cannot be negative");

  const { data: curr } = await supabase
    .from("product_variants")
    .select("stock, sku")
    .eq("id", variant_id)
    .single();
  const oldStock = curr?.stock ?? 0;

  const { error } = await supabase.rpc("adjust_variant_stock", {
    p_variant_id: variant_id,
    p_new_stock: new_stock,
    p_reason: reason,
    p_actor: session.user.id,
  });

  if (error) {
    const delta = new_stock - oldStock;
    if (delta !== 0) {
      const { error: movErr } = await supabase.from("stock_movements").insert({
        tenant_id: session.tenantId,
        variant_id,
        qty_delta: delta,
        reason: "adjustment",
        ref_id: reason,
        created_by: session.user.id,
      });
      if (movErr) throw movErr;
    }
  }

  await writeAuditLog({
    tenantId: session.tenantId,
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "stock_adjusted",
    entityType: "product_variant",
    entityId: variant_id,
    oldValues: { stock: oldStock, sku: curr?.sku },
    newValues: { stock: new_stock, reason },
  });

  revalidatePath("/admin/inventory");
  return { success: true };
}

