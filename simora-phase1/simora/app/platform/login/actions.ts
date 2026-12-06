"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSuperAdminSession, writePlatformAuditLog } from "@/lib/auth/super-admin";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export async function superAdminLoginAction(
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email")?.toString().trim() || "",
    password: formData.get("password")?.toString() || "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || "Invalid credentials" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" };
  }

  const session = await getSuperAdminSession();
  if (!session) {
    await supabase.auth.signOut();
    return {
      error:
        "غير مصرح: هذا الحساب لا يملك صلاحية Super Admin لمنصة 911 Systems.",
    };
  }

  await writePlatformAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    action: "super_admin_login",
  });

  redirect("/platform");
}

export async function superAdminLogoutAction() {
  const session = await getSuperAdminSession();
  if (session) {
    await writePlatformAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      action: "super_admin_logout",
    });
  }
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/platform/login");
}
