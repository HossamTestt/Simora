"use server";

import crypto from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin, requireStaff } from "@/lib/auth/staff";
import { defaultPermissionsForRole, type PermissionsMap, type StaffRole } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";

function hashPinServer(pin: string): string {
  return crypto
    .createHash("sha256")
    .update("simora-pos-v1" + pin.trim())
    .digest("hex");
}

async function requireOwner() {
  const session = await requireStaff();
  if (session.profile.role !== "owner") {
    throw new Error("هذه العملية متاحة لحساب المالك (Owner / System Admin) فقط");
  }
  return session;
}

export async function createDeviceAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  const id = String(formData.get("id") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const prefix = String(formData.get("prefix") || "").trim().toUpperCase();
  const devicePassword = String(formData.get("device_password") || "").trim();

  if (!id || !name || !prefix) {
    throw new Error("جميع الحقول مطلوبة (معرف الجهاز، الاسم، البادئة)");
  }
  if (devicePassword && devicePassword.length < 4) {
    throw new Error("كلمة مرور الجهاز يجب أن تكون 4 أحرف/أرقام على الأقل");
  }

  const payload: Record<string, unknown> = {
    id,
    name,
    prefix,
    is_active: true,
  };
  if (devicePassword) {
    payload.device_pin_hash = hashPinServer(devicePassword);
  }

  const { error } = await supabase.from("devices").insert(payload);
  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/admin/devices");
  return { success: true };
}

export async function updateDevicePinAction(deviceId: string, newPassword: string) {
  await requireOwner();
  const supabase = await createClient();

  const trimmed = newPassword.trim();
  const device_pin_hash = trimmed ? hashPinServer(trimmed) : null;
  if (trimmed && trimmed.length < 4) {
    throw new Error("كلمة مرور الجهاز يجب أن تكون 4 أحرف/أرقام على الأقل");
  }

  const { error } = await supabase
    .from("devices")
    .update({ device_pin_hash })
    .eq("id", deviceId);

  if (error) throw new Error(error.message);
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

export async function createPosStaffAction(input: {
  full_name: string;
  role: StaffRole;
  pin: string;
  permissions: PermissionsMap;
}) {
  await requireOwner();
  const supabase = await createClient();

  const fullName = input.full_name.trim();
  const pin = input.pin.trim();
  if (!fullName) throw new Error("اسم الموظف مطلوب");
  if (!/^\d{4,8}$/.test(pin)) {
    throw new Error("الرقم السري (PIN) يجب أن يكون من 4 إلى 8 أرقام");
  }

  const mergedPermissions = {
    ...defaultPermissionsForRole(input.role),
    ...input.permissions,
    manage_staff: input.role === "owner",
  };

  const { error } = await supabase.from("pos_staff").insert({
    full_name: fullName,
    role: input.role,
    pin_hash: hashPinServer(pin),
    permissions: mergedPermissions,
    is_active: true,
  });

  if (error) throw new Error(error.message);
  revalidatePath("/admin/devices");
  return { success: true };
}

export async function updatePosStaffAction(input: {
  id: string;
  role: StaffRole;
  pin?: string;
  permissions: PermissionsMap;
  is_active: boolean;
}) {
  await requireOwner();
  const supabase = await createClient();

  const updateData: Record<string, unknown> = {
    role: input.role,
    is_active: input.is_active,
    permissions: {
      ...defaultPermissionsForRole(input.role),
      ...input.permissions,
      manage_staff: input.role === "owner",
    },
    updated_at: new Date().toISOString(),
  };

  if (input.pin && input.pin.trim()) {
    const pin = input.pin.trim();
    if (!/^\d{4,8}$/.test(pin)) {
      throw new Error("الرقم السري (PIN) يجب أن يكون من 4 إلى 8 أرقام");
    }
    updateData.pin_hash = hashPinServer(pin);
  }

  const { error } = await supabase
    .from("pos_staff")
    .update(updateData)
    .eq("id", input.id);

  if (error) throw new Error(error.message);
  revalidatePath("/admin/devices");
  return { success: true };
}

export async function deletePosStaffAction(id: string) {
  await requireOwner();
  const supabase = await createClient();

  const { error } = await supabase.from("pos_staff").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/devices");
  return { success: true };
}

export async function updateWebStaffPermissionsAction(input: {
  user_id: string;
  role: StaffRole;
  permissions: PermissionsMap;
}) {
  const session = await requireOwner();
  if (input.user_id === session.user.id && input.role !== "owner") {
    throw new Error("لا يمكن تخفيض صلاحية حساب المالك الحالي");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_profiles")
    .update({
      role: input.role,
      permissions: {
        ...defaultPermissionsForRole(input.role),
        ...input.permissions,
        manage_staff: input.role === "owner",
      },
    })
    .eq("user_id", input.user_id);

  if (error) throw new Error(error.message);
  revalidatePath("/admin/devices");
  return { success: true };
}
