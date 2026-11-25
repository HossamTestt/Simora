"use server";

import { requireStaff } from "@/lib/auth/staff";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";

export interface ParsedRow {
  product_name_en: string;
  product_name_ar?: string;
  category_slug?: string;
  price: number;
  sale_price?: number | null;
  cost_price?: number | null;
  sku: string;
  barcode?: string;
  size?: string;
  color?: string;
  stock?: number;
}

export interface StockRow {
  variant_id?: string;
  sku?: string;
  new_stock: number;
  reason?: string;
}

export interface ImportResult {
  success: boolean;
  imported: number;
  errors: string[];
}

export async function importProductsAction(rows: ParsedRow[]): Promise<ImportResult> {
  await requireStaff();

  const adminClient = createAdminClient();
  if (!adminClient) {
    return { success: false, imported: 0, errors: ["Admin client not available"] };
  }

  const errors: string[] = [];
  let imported = 0;

  // Group rows by SKU to get unique products (by product_name_en + sku pattern)
  // We'll upsert each row: find/create product then upsert variant by SKU
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      // Look up category by slug if provided
      let category_id: string | null = null;
      if (row.category_slug) {
        const { data: cat } = await adminClient
          .from("categories")
          .select("id")
          .eq("slug", row.category_slug)
          .single();
        category_id = cat?.id ?? null;
      }

      // Generate slug from product_name_en
      const slug = row.product_name_en
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

      // Upsert product by slug (idempotent)
      const productPayload = {
        name_en: row.product_name_en,
        name_ar: row.product_name_ar || row.product_name_en,
        slug,
        price: row.price,
        sale_price: row.sale_price ?? null,
        cost_price: row.cost_price ?? 0,
        category_id,
        status: "active" as const,
      };

      const { data: upsertedProduct, error: productError } = await adminClient
        .from("products")
        .upsert(productPayload, { onConflict: "slug", ignoreDuplicates: false })
        .select("id")
        .single();

      if (productError || !upsertedProduct) {
        errors.push(`Row ${i + 1}: Failed to upsert product "${row.product_name_en}": ${productError?.message ?? "No data returned"}`);
        continue;
      }

      const product_id = upsertedProduct.id;

      // Upsert variant by SKU
      const variantPayload = {
        product_id,
        sku: row.sku,
        barcode: row.barcode || null,
        size: row.size || null,
        color: row.color || null,
        stock: row.stock ?? 0,
      };

      const { error: variantError } = await adminClient
        .from("product_variants")
        .upsert(variantPayload, { onConflict: "sku", ignoreDuplicates: false });

      if (variantError) {
        errors.push(`Row ${i + 1}: Failed to upsert variant SKU "${row.sku}": ${variantError.message}`);
        continue;
      }

      imported++;
    } catch (err) {
      errors.push(`Row ${i + 1}: Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  revalidatePath("/admin/products");
  revalidatePath("/admin/inventory");

  return {
    success: errors.length === 0,
    imported,
    errors,
  };
}

export async function importOpeningStockAction(rows: StockRow[]): Promise<ImportResult> {
  const session = await requireStaff();

  const adminClient = createAdminClient();
  if (!adminClient) {
    return { success: false, imported: 0, errors: ["Admin client not available"] };
  }

  const errors: string[] = [];
  let imported = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      let variantId = row.variant_id;

      // If no variant_id, look up by SKU
      if (!variantId && row.sku) {
        const { data: v } = await adminClient
          .from("product_variants")
          .select("id")
          .eq("sku", row.sku)
          .single();
        variantId = v?.id;
      }

      if (!variantId) {
        errors.push(`Row ${i + 1}: Could not find variant for variant_id="${row.variant_id ?? ""}" sku="${row.sku ?? ""}"`);
        continue;
      }

      const reason = row.reason || "CSV import";

      // Try the RPC first; fall back to direct stock update
      const { error: rpcError } = await adminClient.rpc("adjust_variant_stock", {
        p_variant_id: variantId,
        p_new_stock: row.new_stock,
        p_reason: reason,
        p_actor: session.user.id,
      });

      if (rpcError) {
        // Fallback: direct update + stock_movements insert
        await adminClient
          .from("product_variants")
          .update({ stock: row.new_stock })
          .eq("id", variantId);

        await adminClient.from("stock_movements").insert({
          variant_id: variantId,
          delta: row.new_stock,
          reason: "opening_stock",
          reference: reason,
          actor: session.user.id,
        }).throwOnError();
      }

      imported++;
    } catch (err) {
      errors.push(`Row ${i + 1}: Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  revalidatePath("/admin/inventory");

  return {
    success: errors.length === 0,
    imported,
    errors,
  };
}
