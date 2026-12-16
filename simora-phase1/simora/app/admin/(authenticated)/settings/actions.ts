"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { DEFAULT_BRAND_THEME, isHexColor, toStoredBrandTheme } from "@/lib/brand-theme";

export async function updateStoreSettingsAction(formData: FormData) {
  const session = await requireAdmin();
  const supabase = await createClient();
  const tenantId = session.tenantId;

  // Extract fields
  const brandName = formData.get("brand_name")?.toString()?.trim() || "SIMORA";
  const receiptHeader = formData.get("receipt_header")?.toString()?.trim() || "";
  const receiptFooter = formData.get("receipt_footer")?.toString()?.trim() || "شكراً لتسوقكم معنا";
  const returnPolicy = formData.get("return_policy")?.toString()?.trim() || "الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة";
  const paperWidth = parseInt(formData.get("paper_width")?.toString() || "80", 10) === 58 ? 58 : 80;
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

  // White-label colours: reject anything that is not #RRGGBB (these values end up in CSS).
  const themeInput = {
    primary: formData.get("brand_theme_primary")?.toString().trim() || DEFAULT_BRAND_THEME.primary,
    primaryLight: formData.get("brand_theme_primary_light")?.toString().trim() || DEFAULT_BRAND_THEME.primaryLight,
    accent: formData.get("brand_theme_accent")?.toString().trim() || DEFAULT_BRAND_THEME.accent,
  };
  if (!isHexColor(themeInput.primary) || !isHexColor(themeInput.primaryLight) || !isHexColor(themeInput.accent)) {
    return { error: "Brand colours must use the format #RRGGBB." };
  }
  const brandTheme = toStoredBrandTheme({
    primary: themeInput.primary.toUpperCase(),
    primaryLight: themeInput.primaryLight.toUpperCase(),
    accent: themeInput.accent.toUpperCase(),
  });

  const updates = [
    { key: "brand_name", value: JSON.stringify(brandName) },
    { key: "receipt_header", value: JSON.stringify(receiptHeader) },
    { key: "receipt_footer", value: JSON.stringify(receiptFooter) },
    { key: "return_policy", value: JSON.stringify(returnPolicy) },
    { key: "paper_width", value: paperWidth },
    { key: "whatsapp_number", value: JSON.stringify(whatsappNumber) },
    { key: "stock_policy", value: JSON.stringify(stockPolicy) },
    { key: "low_stock_threshold", value: JSON.stringify(lowStockThreshold) },
    { key: "social_links", value: socialLinks },
    { key: "payment_methods_enabled", value: paymentMethods },
    { key: "instapay_details", value: instapayDetails },
    { key: "vodafone_cash_details", value: vodafoneDetails },
    { key: "enabled_modules", value: enabledModules },
    { key: "brand_theme", value: brandTheme },
  ];

  for (const item of updates) {
    const { error } = await supabase
      .from("settings")
      .upsert(
        { tenant_id: tenantId, key: item.key, value: item.value },
        { onConflict: "tenant_id,key" }
      );
    if (error) {
      return { error: `Failed to update ${item.key}: ${error.message}` };
    }
  }

  revalidatePath("/admin/settings");
  revalidatePath("/admin", "layout");
  revalidatePath("/");
  return { success: true };
}
