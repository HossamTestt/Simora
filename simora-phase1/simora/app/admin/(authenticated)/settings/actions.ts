"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";

export async function updateStoreSettingsAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  // Extract fields
  const brandName = formData.get("brand_name")?.toString()?.trim() || "SIMORA";
  const whatsappNumber = formData.get("whatsapp_number")?.toString()?.trim() || "";
  const stockPolicy = formData.get("stock_policy")?.toString() || "on_confirm";
  const lowStockThreshold = parseInt(formData.get("low_stock_threshold")?.toString() || "5", 10);

  const socialLinks = {
    instagram: formData.get("social_instagram")?.toString()?.trim() || "",
    facebook: formData.get("social_facebook")?.toString()?.trim() || "",
    tiktok: formData.get("social_tiktok")?.toString()?.trim() || "",
  };

  const paymentMethods = {
    cod: formData.get("pm_cod") === "true",
    instapay: formData.get("pm_instapay") === "true",
    vodafone_cash: formData.get("pm_vodafone_cash") === "true",
    card: false,
    bnpl: false,
    installments: false,
  };

  const instapayDetails = {
    handle: formData.get("instapay_handle")?.toString()?.trim() || "",
    account_name: formData.get("instapay_account_name")?.toString()?.trim() || "",
    instructions_ar: formData.get("instapay_instructions_ar")?.toString()?.trim() || "",
    instructions_en: formData.get("instapay_instructions_en")?.toString()?.trim() || "",
  };

  const vodafoneDetails = {
    number: formData.get("vodafone_number")?.toString()?.trim() || "",
    account_name: formData.get("vodafone_account_name")?.toString()?.trim() || "",
    instructions_ar: formData.get("vodafone_instructions_ar")?.toString()?.trim() || "",
    instructions_en: formData.get("vodafone_instructions_en")?.toString()?.trim() || "",
  };

  const enabledModules = {
    storefront: formData.get("module_storefront") === "true",
    pos: formData.get("module_pos") === "true",
    shipping: formData.get("module_shipping") === "true",
    promotions: formData.get("module_promotions") === "true",
    reviews: formData.get("module_reviews") === "true",
  };

  const updates = [
    { key: "brand_name", value: JSON.stringify(brandName) },
    { key: "whatsapp_number", value: JSON.stringify(whatsappNumber) },
    { key: "stock_policy", value: JSON.stringify(stockPolicy) },
    { key: "low_stock_threshold", value: JSON.stringify(lowStockThreshold) },
    { key: "social_links", value: socialLinks },
    { key: "payment_methods_enabled", value: paymentMethods },
    { key: "instapay_details", value: instapayDetails },
    { key: "vodafone_cash_details", value: vodafoneDetails },
    { key: "enabled_modules", value: enabledModules },
  ];

  for (const item of updates) {
    const { error } = await supabase
      .from("settings")
      .upsert({ key: item.key, value: item.value }, { onConflict: "key" });
    if (error) {
      return { error: `Failed to update ${item.key}: ${error.message}` };
    }
  }

  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  revalidatePath("/");
  return { success: true };
}
