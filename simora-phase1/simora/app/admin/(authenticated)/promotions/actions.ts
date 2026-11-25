"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const promoSchema = z.object({
  code: z.string().min(2).max(30).regex(/^[A-Z0-9_-]+$/, "Code must be uppercase alphanumeric with dashes/underscores"),
  type: z.enum(["percent", "fixed"]),
  value: z.number().min(0.01),
  min_order_value: z.number().min(0).default(0),
  max_discount: z.number().min(0).nullable().optional(),
  starts_at: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  max_total_uses: z.number().int().min(1).nullable().optional(),
  max_uses_per_customer: z.number().int().min(1).default(1),
  is_active: z.boolean().default(true),
});

export async function savePromoCodeAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const raw = {
    code: formData.get("code")?.toString()?.trim()?.toUpperCase() || "",
    type: (formData.get("type")?.toString() || "percent") as "percent" | "fixed",
    value: Number(formData.get("value") || 0),
    min_order_value: Number(formData.get("min_order_value") || 0),
    max_discount: formData.get("max_discount") ? Number(formData.get("max_discount")) : null,
    starts_at: formData.get("starts_at")?.toString() || null,
    expires_at: formData.get("expires_at")?.toString() || null,
    max_total_uses: formData.get("max_total_uses") ? parseInt(formData.get("max_total_uses")?.toString() || "0", 10) : null,
    max_uses_per_customer: parseInt(formData.get("max_uses_per_customer")?.toString() || "1", 10),
    is_active: formData.get("is_active") === "true",
  };

  const parsed = promoSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    if (id) {
      const { error } = await supabase.from("promo_codes").update(parsed.data).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("promo_codes").insert(parsed.data);
      if (error) throw error;
    }

    revalidatePath("/admin/promotions");
    return { success: true };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Failed to save promo code" };
  }
}

export async function deletePromoCodeAction(id: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase.from("promo_codes").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/admin/promotions");
  return { success: true };
}

// ==========================================
// CAMPAIGNS ACTIONS
// ==========================================

const campaignSchema = z.object({
  name: z.string().min(2),
  type: z.enum(["percent", "fixed"]),
  value: z.number().min(0.01),
  applies_to: z.enum(["all", "category", "product"]),
  target_id: z.string().uuid().nullable().optional(),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  is_active: z.boolean().default(true),
});

export async function saveCampaignAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const raw = {
    name: formData.get("name")?.toString()?.trim() || "",
    type: (formData.get("type")?.toString() || "percent") as "percent" | "fixed",
    value: Number(formData.get("value") || 0),
    applies_to: (formData.get("applies_to")?.toString() || "all") as "all" | "category" | "product",
    target_id: formData.get("target_id")?.toString() || null,
    starts_at: formData.get("starts_at")?.toString() || null,
    ends_at: formData.get("ends_at")?.toString() || null,
    is_active: formData.get("is_active") === "true",
  };

  const parsed = campaignSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    if (id) {
      const { error } = await supabase.from("campaigns").update(parsed.data).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("campaigns").insert(parsed.data);
      if (error) throw error;
    }

    revalidatePath("/admin/promotions");
    return { success: true };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Failed to save campaign" };
  }
}

export async function deleteCampaignAction(id: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase.from("campaigns").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/admin/promotions");
  return { success: true };
}

