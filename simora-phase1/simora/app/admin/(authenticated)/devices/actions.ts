"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";

export async function createDeviceAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  const id = String(formData.get("id") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const prefix = String(formData.get("prefix") || "").trim().toUpperCase();

  if (!id || !name || !prefix) {
    throw new Error("جميع الحقول مطلوبة (معرف الجهاز، الاسم، البادئة)");
  }

  const { error } = await supabase.from("devices").insert({
    id,
    name,
    prefix,
    is_active: true,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/admin/devices");
  return { success: true };
}

export async function toggleDeviceAction(deviceId: string, currentActive: boolean) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase
    .from("devices")
    .update({ is_active: !currentActive })
    .eq("id", deviceId);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/admin/devices");
  return { success: true };
}
