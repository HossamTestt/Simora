"use server";

import { requireStaff } from "@/lib/auth/staff";
import { resolvePermissions } from "@/lib/auth/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { buildStructuredSku } from "@/lib/sku";
import { generateEan13FromSequence, isValidBarcode } from "@/lib/ean13";

export interface ParsedRow {
  product_name_en: string;
  product_name_ar?: string;
  category_slug?: string;
  price: number;
  sale_price?: number | null;
  cost_price?: number | null;
  sku?: string;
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
  batchId?: string;
  imported: number;
  autoCompleted: number;
  errors: string[];
}

function slugify(input: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-|-$/g, "");
  return ascii || `item-${Date.now().toString(36)}`;
}

/**
 * Hardened Batch Product Import Action
 * - Enforces tenant_id isolation & edit_inventory permission
 * - Auto-generates structured SKUs (CATEGORY2-STYLE4-COLOR3-SIZE) and EAN-13 barcodes
 * - NEVER writes directly to product_variants.stock; routes all opening stock through stock_movements
 * - Records import_batches for auditability & compensating undo
 */
export async function importProductsBatchAction(
  rows: ParsedRow[],
  options: { fileName?: string; batchId?: string } = {}
): Promise<ImportResult> {
  const session = await requireStaff();
  const perms = resolvePermissions(session.profile.role, session.permissions);
  if (!perms.edit_inventory) {
    return {
      success: false,
      imported: 0,
      autoCompleted: 0,
      errors: ["غير مصرح لك بتعديل أو استيراد المخزون (edit_inventory required)"],
    };
  }

  const adminClient = createAdminClient();
  if (!adminClient) {
    return { success: false, imported: 0, autoCompleted: 0, errors: ["Admin client not available"] };
  }

  const tenantId = session.tenantId;
  const errors: string[] = [];
  let imported = 0;
  let autoCompleted = 0;
  const batchRef = options.batchId || crypto.randomUUID();

  // 1. Pre-load categories for this tenant to avoid N+1 queries
  const { data: cats } = await adminClient
    .from("categories")
    .select("id, slug, name_ar, name_en")
    .eq("tenant_id", tenantId);

  const catMap = new Map<string, string>();
  for (const c of cats || []) {
    if (c.slug) catMap.set(c.slug.toLowerCase(), c.id);
    if (c.name_ar) catMap.set(c.name_ar.trim().toLowerCase(), c.id);
    if (c.name_en) catMap.set(c.name_en.trim().toLowerCase(), c.id);
  }

  // 2. Group rows by product slug so each product is upserted once per batch
  const productCache = new Map<string, string>();
  const styleCache = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      const nameEn = (row.product_name_en || row.product_name_ar || "").trim();
      const nameAr = (row.product_name_ar || row.product_name_en || "").trim();
      if (!nameEn || !row.price || row.price <= 0) {
        errors.push(`صف ${i + 1}: اسم المنتج والسعر (> 0) مطلوبان`);
        continue;
      }

      const catKey = (row.category_slug || "general").trim().toLowerCase();
      const category_id = catMap.get(catKey) ?? null;
      const slugBase = slugify(nameEn);
      const prodSlug = `${slugBase}`.slice(0, 80);

      let productId = productCache.get(prodSlug);
      if (!productId) {
        const { data: existingProd } = await adminClient
          .from("products")
          .select("id")
          .eq("tenant_id", tenantId)
          .eq("slug", prodSlug)
          .maybeSingle();

        if (existingProd) {
          productId = existingProd.id;
          await adminClient
            .from("products")
            .update({
              name_en: nameEn,
              name_ar: nameAr,
              price: row.price,
              sale_price: row.sale_price ?? null,
              cost_price: row.cost_price ?? 0,
              category_id,
              status: "active",
            })
            .eq("id", productId);
        } else {
          const { data: insertedProd, error: prodErr } = await adminClient
            .from("products")
            .insert({
              tenant_id: tenantId,
              name_en: nameEn,
              name_ar: nameAr,
              slug: prodSlug,
              price: row.price,
              sale_price: row.sale_price ?? null,
              cost_price: row.cost_price ?? 0,
              category_id,
              status: "active",
            })
            .select("id")
            .single();

          if (prodErr || !insertedProd) {
            errors.push(`صف ${i + 1}: فشل حفظ المنتج "${nameAr}": ${prodErr?.message ?? "unknown"}`);
            continue;
          }
          productId = insertedProd.id;
        }
        if (productId) productCache.set(prodSlug, productId);
      }
      if (!productId) continue;

      // Resolve SKU (auto-generate if missing)
      let sku = (row.sku || "").trim().toUpperCase();
      let wasAutoCompleted = false;
      if (!sku) {
        let styleNum = styleCache.get(productId);
        if (!styleNum) {
          const { data: seqData } = await adminClient.rpc("next_style_code", {
            p_tenant_id: tenantId,
          });
          styleNum = typeof seqData === "number" ? seqData : Math.floor(1000 + Math.random() * 8999);
          styleCache.set(productId, styleNum);
        }
        sku = buildStructuredSku({
          category: row.category_slug,
          styleNumber: styleNum,
          color: row.color,
          size: row.size,
        });
        wasAutoCompleted = true;
      }

      // Resolve Barcode (validate or auto-generate atomic EAN-13)
      let barcode = (row.barcode || "").trim();
      if (barcode && !isValidBarcode(barcode)) {
        errors.push(`صف ${i + 1}: باركود غير صالح (${barcode})`);
        continue;
      }
      if (!barcode) {
        const { data: eanData } = await adminClient.rpc("next_ean13_barcode", {
          p_tenant_id: tenantId,
        });
        barcode =
          typeof eanData === "string" && eanData.length === 13
            ? eanData
            : generateEan13FromSequence(Date.now() % 1000000 + i);
        wasAutoCompleted = true;
      }

      // Check existing variant by (tenant_id, sku)
      const { data: existingVariant } = await adminClient
        .from("product_variants")
        .select("id, stock, sku_locked")
        .eq("tenant_id", tenantId)
        .eq("sku", sku)
        .maybeSingle();

      const desiredStock = Math.max(0, Math.trunc(row.stock ?? 0));
      let variantId: string;
      let stockDelta = desiredStock;

      if (existingVariant) {
        variantId = existingVariant.id;
        stockDelta = desiredStock - (existingVariant.stock ?? 0);
        // Never overwrite stock directly here; update metadata only
        await adminClient
          .from("product_variants")
          .update({
            barcode: barcode || null,
            size: row.size || "OS",
            color: row.color || "Standard",
          })
          .eq("id", variantId);
      } else {
        // Insert with stock = 0; append-only stock_movements trigger sets actual stock
        const { data: newVar, error: varErr } = await adminClient
          .from("product_variants")
          .insert({
            tenant_id: tenantId,
            product_id: productId,
            sku,
            barcode,
            size: row.size || "OS",
            color: row.color || "Standard",
            stock: 0,
          })
          .select("id")
          .single();

        if (varErr || !newVar) {
          errors.push(`صف ${i + 1} (${sku}): ${varErr?.message ?? "Failed to create variant"}`);
          continue;
        }
        variantId = newVar.id;
      }

      // Apply stock delta strictly via append-only stock_movements ledger
      if (stockDelta !== 0) {
        const { error: movErr } = await adminClient.from("stock_movements").insert({
          tenant_id: tenantId,
          variant_id: variantId,
          qty_delta: stockDelta,
          reason: existingVariant ? "adjustment" : "opening_stock",
          ref_id: `import:${batchRef}`,
          created_by: session.user.id,
        });
        if (movErr) {
          errors.push(`صف ${i + 1} (${sku}): فشل تسجيل حركة المخزون: ${movErr.message}`);
          continue;
        }
      }

      imported++;
      if (wasAutoCompleted) autoCompleted++;
    } catch (err: unknown) {
      errors.push(`صف ${i + 1}: ${err instanceof Error ? err.message : "خطأ غير متوقع"}`);
    }
  }

  // Record batch history (best-effort)
  try {
    await adminClient.from("import_batches").upsert(
      {
        id: batchRef,
        tenant_id: tenantId,
        user_id: session.user.id,
        file_name: options.fileName || "import.xlsx",
        total_rows: rows.length,
        imported_count: imported,
        auto_completed_count: autoCompleted,
        rejected_count: errors.length,
        status: errors.length > 0 && imported === 0 ? "failed" : errors.length > 0 ? "partial" : "completed",
        summary: { errors: errors.slice(0, 50) },
      },
      { onConflict: "id" }
    );
  } catch {
    // import_batches pending phase10 migration
  }

  revalidatePath("/admin/products");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products/import");
  return {
    success: errors.length === 0,
    batchId: batchRef,
    imported,
    autoCompleted,
    errors,
  };
}

/**
 * Legacy wrapper preserved for backward compatibility
 */
export async function importProductsAction(rows: ParsedRow[]): Promise<ImportResult> {
  return importProductsBatchAction(rows);
}

/**
 * Safe Compensating Undo for an Import Batch
 * Reverses all stock_movements created by `import:<batchId>` using `import_undo` movements.
 */
export async function undoImportBatchAction(batchId: string): Promise<{ ok: boolean; reversed: number; error?: string }> {
  const session = await requireStaff();
  const perms = resolvePermissions(session.profile.role, session.permissions);
  if (!perms.edit_inventory) {
    return { ok: false, reversed: 0, error: "غير مصرح لك" };
  }

  const adminClient = createAdminClient();
  if (!adminClient) return { ok: false, reversed: 0, error: "Admin client unavailable" };

  const refKey = `import:${batchId}`;
  const { data: movements } = await adminClient
    .from("stock_movements")
    .select("id, variant_id, qty_delta")
    .eq("tenant_id", session.tenantId)
    .eq("ref_id", refKey);

  let reversed = 0;
  for (const m of movements || []) {
    if (m.qty_delta === 0) continue;
    const { error } = await adminClient.from("stock_movements").insert({
      tenant_id: session.tenantId,
      variant_id: m.variant_id,
      qty_delta: -m.qty_delta,
      reason: "import_undo",
      ref_id: `undo:${batchId}`,
      created_by: session.user.id,
    });
    if (!error) reversed++;
  }

  await adminClient
    .from("import_batches")
    .update({ status: "undone", undone_at: new Date().toISOString(), undone_by: session.user.id })
    .eq("id", batchId)
    .eq("tenant_id", session.tenantId);

  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products/import");
  return { ok: true, reversed };
}

export async function importOpeningStockAction(rows: StockRow[]): Promise<ImportResult> {
  const session = await requireStaff();
  const perms = resolvePermissions(session.profile.role, session.permissions);
  if (!perms.edit_inventory) {
    return { success: false, imported: 0, autoCompleted: 0, errors: ["غير مصرح لك"] };
  }

  const adminClient = createAdminClient();
  if (!adminClient) {
    return { success: false, imported: 0, autoCompleted: 0, errors: ["Admin client not available"] };
  }

  const errors: string[] = [];
  let imported = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      let variantId = row.variant_id;

      if (!variantId && row.sku) {
        const { data: v } = await adminClient
          .from("product_variants")
          .select("id")
          .eq("tenant_id", session.tenantId)
          .eq("sku", row.sku)
          .maybeSingle();

        if (!v) {
          errors.push(`صف ${i + 1}: لم يتم العثور على SKU "${row.sku}"`);
          continue;
        }
        variantId = v.id;
      }

      if (!variantId) {
        errors.push(`صف ${i + 1}: يجب تحديد variant_id أو sku`);
        continue;
      }

      const { error } = await adminClient.rpc("adjust_variant_stock", {
        p_variant_id: variantId,
        p_new_stock: row.new_stock,
        p_reason: row.reason || "Opening stock import",
      });

      if (error) {
        errors.push(`صف ${i + 1} (${row.sku || variantId}): ${error.message}`);
        continue;
      }

      imported++;
    } catch (err: unknown) {
      errors.push(`صف ${i + 1}: ${err instanceof Error ? err.message : "خطأ غير متوقع"}`);
    }
  }

  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
  return { success: errors.length === 0, imported, autoCompleted: 0, errors };
}
