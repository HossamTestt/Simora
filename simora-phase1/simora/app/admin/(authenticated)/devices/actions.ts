"use server";

import crypto from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireStaff } from "@/lib/auth/staff";
import {
  defaultPermissionsForRole,
  permissionsForJobTitle,
  resolvePermissions,
  roleForJobTitle,
  type JobTitle,
  type PermissionsMap,
  type StaffRole,
} from "@/lib/auth/permissions";
import { writeAuditLog } from "@/lib/audit";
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
  const session = await requireAdmin();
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
    tenant_id: session.tenantId,
  };
  if (devicePassword) {
    payload.device_pin_hash = hashPinServer(devicePassword);
  }

  let { error } = await supabase.from("devices").insert(payload);
  if (error && error.message.includes("tenant_id")) {
    delete payload.tenant_id;
    ({ error } = await supabase.from("devices").insert(payload));
  }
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
  const session = await requireOwner();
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

  const payload: Record<string, unknown> = {
    full_name: fullName,
    role: input.role,
    pin_hash: hashPinServer(pin),
    permissions: mergedPermissions,
    is_active: true,
    tenant_id: session.tenantId,
  };

  let { error } = await supabase.from("pos_staff").insert(payload);
  if (error && error.message.includes("tenant_id")) {
    delete payload.tenant_id;
    ({ error } = await supabase.from("pos_staff").insert(payload));
  }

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
  const session = await requireOwner();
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
    .eq("id", input.id)
    .eq("tenant_id", session.tenantId);

  if (error) throw new Error(error.message);
  revalidatePath("/admin/devices");
  return { success: true };
}

export async function deletePosStaffAction(id: string) {
  const session = await requireOwner();
  const supabase = await createClient();

  const { error } = await supabase
    .from("pos_staff")
    .delete()
    .eq("id", id)
    .eq("tenant_id", session.tenantId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/devices");
  return { success: true };
}

export async function updateWebStaffPermissionsAction(input: {
  user_id: string;
  role: StaffRole;
  permissions: PermissionsMap;
  job_title?: JobTitle | null;
}) {
  const session = await requireOwner();
  if (input.user_id === session.user.id && input.role !== "owner") {
    throw new Error("لا يمكن تخفيض صلاحية حساب المالك الحالي");
  }

  const mergedPerms = {
    ...defaultPermissionsForRole(input.role),
    ...input.permissions,
    manage_staff: input.role === "owner",
  };

  // Source of truth: tenant_members of THIS tenant only (RLS: tenant owner manage).
  const supabase = await createClient();
  const memberUpdate: Record<string, unknown> = { role: input.role, permissions: mergedPerms };
  if (input.job_title !== undefined) memberUpdate.job_title = input.job_title;
  const { data: updated, error } = await supabase
    .from("tenant_members")
    .update(memberUpdate)
    .eq("tenant_id", session.tenantId)
    .eq("user_id", input.user_id)
    .select("user_id");

  if (error) throw new Error(error.message);
  if (!updated || updated.length === 0) {
    throw new Error("هذا المستخدم ليس من موظفي هذا الفرع");
  }

  // Legacy staff_profiles mirror, only for a user confirmed to belong to this tenant.
  const admin = createAdminClient();
  if (admin) {
    await admin
      .from("staff_profiles")
      .update({ role: input.role, permissions: mergedPerms })
      .eq("user_id", input.user_id);
  }

  revalidatePath("/admin/devices");
  return { success: true };
}

const LICENSE_ERRORS: Record<string, string> = {
  device_limit_reached: "تم الوصول للحد الأقصى للأجهزة في باقتك. تواصل مع 911 Systems للترقية أو ألغِ ترخيصاً قديماً.",
  subscription_expired: "انتهى الاشتراك — تواصل مع 911 Systems للتجديد.",
  subscription_suspended: "الاشتراك موقوف حالياً.",
  tenant_suspended: "حساب المتجر موقوف.",
  invalid_device_prefix: "بادئة الجهاز يجب أن تكون من 1 إلى 6 حروف إنجليزية أو أرقام.",
  forbidden: "غير مصرح لك بإدارة تراخيص هذا الفرع.",
};

function licenseErrorMessage(message: string): string {
  const key = Object.keys(LICENSE_ERRORS).find((k) => message.includes(k));
  return key ? LICENSE_ERRORS[key] : message;
}

// Licenses are written only by the database (create_pos_license / revoke_pos_license), which
// enforces the device limit and subscription state set by Super Admin. Direct table writes are
// reserved for platform admins (RLS, migration 20260101000018).
export async function createLicenseAction(input: {
  device_name: string;
  device_prefix: string;
}) {
  const session = await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("create_pos_license", {
    p_tenant_id: session.tenantId,
    p_device_name: input.device_name.trim() || "POS Terminal",
    p_device_prefix: (input.device_prefix.trim() || "P1").toUpperCase(),
  });

  if (error) throw new Error(licenseErrorMessage(error.message));
  const result = data as { activation_code?: string } | null;
  if (!result?.activation_code) throw new Error("تعذر إنشاء كود التفعيل");
  revalidatePath("/admin/devices");
  return { success: true, activation_code: result.activation_code };
}

export async function revokeLicenseAction(licenseId: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("revoke_pos_license", { p_license_id: licenseId });

  if (error) throw new Error(licenseErrorMessage(error.message));
  revalidatePath("/admin/devices");
  return { success: true };
}

const createPosAgentSchema = z.object({
  full_name: z.string().trim().min(2, "اسم الموظف يجب أن يكون حرفين على الأقل"),
  email: z.string().trim().toLowerCase().email("البريد الإلكتروني غير صالح"),
  password: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل"),
  role: z.enum(["staff", "admin"]).default("staff"),
  job_title: z.enum(["manager", "cashier", "sales_rep"]).optional(),
  pin: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^\d{4,8}$/.test(v), "رقم الوردية (PIN) يجب أن يكون من 4 إلى 8 أرقام"),
  assigned_device_id: z.string().trim().optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export async function createPosAgentAccountAction(input: {
  full_name: string;
  email: string;
  password: string;
  role?: "staff" | "admin";
  job_title?: JobTitle;
  pin?: string;
  assigned_device_id?: string;
  permissions?: PermissionsMap;
}): Promise<
  | { success: true; userId: string; email: string }
  | { success: false; error: string }
> {
  try {
    const session = await requireOwner();
    const parsed = createPosAgentSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message || "بيانات غير صالحة" };
    }

    const data = parsed.data;
    // A job preset (cashier / sales rep / manager) decides role + permissions server-side.
    if (data.job_title) {
      data.role = roleForJobTitle(data.job_title);
      data.permissions = permissionsForJobTitle(data.job_title);
    }
    const admin = createAdminClient();
    if (!admin) {
      return {
        success: false,
        error: "تعذر الاتصال بخدمة إنشاء الحسابات (Service Role غير مهيأ)",
      };
    }

    const { data: createdAuth, error: authError } = await admin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.full_name,
        assigned_device_id: data.assigned_device_id || null,
      },
    });

    if (authError || !createdAuth?.user) {
      const msg = authError?.message?.toLowerCase() || "";
      if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
        return {
          success: false,
          error: "هذا البريد الإلكتروني مسجل بالفعل — يرجى استخدام بريد إلكتروني جديد للموظف",
        };
      }
      return {
        success: false,
        error: authError?.message || "فشل إنشاء حساب الدخول للموظف",
      };
    }

    const newUserId = createdAuth.user.id;
    const resolvedPerms = resolvePermissions(
      data.role,
      (data.permissions as PermissionsMap | undefined) ?? defaultPermissionsForRole(data.role)
    );

    try {
      const { error: memberErr } = await admin.from("tenant_members").insert({
        tenant_id: session.tenantId,
        user_id: newUserId,
        role: data.role,
        job_title: data.job_title ?? (data.role === "admin" ? "manager" : "cashier"),
        permissions: resolvedPerms,
        is_active: true,
      });
      if (memberErr) throw new Error(memberErr.message);

      const { error: profileErr } = await admin.from("staff_profiles").upsert(
        {
          user_id: newUserId,
          role: data.role,
          full_name: data.full_name,
          permissions: resolvedPerms,
        },
        { onConflict: "user_id" }
      );
      if (profileErr) throw new Error(profileErr.message);

      const { error: posStaffErr } = await admin.from("pos_staff").insert({
        tenant_id: session.tenantId,
        auth_user_id: newUserId,
        full_name: data.full_name,
        role: data.role,
        pin_hash: hashPinServer(data.pin || crypto.randomInt(100000, 999999).toString()),
        permissions: resolvedPerms,
        is_active: true,
      });
      if (posStaffErr) throw new Error(posStaffErr.message);
    } catch (err) {
      await admin.auth.admin.deleteUser(newUserId).catch(() => {});
      return {
        success: false,
        error: err instanceof Error ? err.message : "فشل ربط حساب الموظف بالمتجر",
      };
    }

    await writeAuditLog({
      tenantId: session.tenantId,
      actorId: session.user.id,
      actorEmail: session.user.email,
      action: "create_pos_agent_account",
      entityType: "pos_staff",
      entityId: newUserId,
      newValues: {
        email: data.email,
        full_name: data.full_name,
        role: data.role,
        job_title: data.job_title ?? null,
        assigned_device_id: data.assigned_device_id || null,
      },
    });

    revalidatePath("/admin/devices");
    return { success: true, userId: newUserId, email: data.email };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء إنشاء الحساب",
    };
  }
}
