"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const shippingSchema = z.object({
  governorate_ar: z.string().min(2),
  governorate_en: z.string().min(2),
  area: z.string().nullable().optional(),
  fee: z.number().min(0),
  free_shipping_threshold: z.number().min(0).nullable().optional(),
  estimated_days_min: z.number().int().min(1).default(2),
  estimated_days_max: z.number().int().min(1).default(5),
  is_active: z.boolean().default(true),
});

export async function saveShippingZoneAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const raw = {
    governorate_ar: formData.get("governorate_ar")?.toString()?.trim() || "",
    governorate_en: formData.get("governorate_en")?.toString()?.trim() || "",
    area: formData.get("area")?.toString()?.trim() || null,
    fee: Number(formData.get("fee") || 0),
    free_shipping_threshold: formData.get("free_shipping_threshold")
      ? Number(formData.get("free_shipping_threshold"))
      : null,
    estimated_days_min: parseInt(formData.get("estimated_days_min")?.toString() || "2", 10),
    estimated_days_max: parseInt(formData.get("estimated_days_max")?.toString() || "5", 10),
    is_active: formData.get("is_active") === "true",
  };

  const parsed = shippingSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    if (id) {
      const { error } = await supabase.from("shipping_zones").update(parsed.data).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("shipping_zones").insert(parsed.data);
      if (error) throw error;
    }

    revalidatePath("/admin/shipping");
    revalidatePath("/checkout");
    return { success: true };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Failed to save shipping rate" };
  }
}

