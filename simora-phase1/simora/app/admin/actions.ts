"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getStaffSession, requireStaff, requireAdmin } from "@/lib/auth/staff";
import { z } from "zod";

// ==========================================
// AUTH ACTIONS
// ==========================================

export async function loginAction(prevState: { error?: string } | null, formData: FormData) {
  const email = formData.get("email")?.toString()?.trim();
  const password = formData.get("password")?.toString();
  const next = formData.get("next")?.toString() || "/admin";

  if (!email || !password) {
    return { error: "Please enter both email and password." };
  }

  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authError || !authData.user) {
      return { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" };
    }

    // Verify staff or tenant membership (admin client -> fresh JWT client fallback)
    const admin = createAdminClient();
    const accessToken = authData.session?.access_token;
    const authedClient =
      accessToken && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        ? createSupabaseClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
            {
              global: { headers: { Authorization: `Bearer ${accessToken}` } },
              auth: { persistSession: false, autoRefreshToken: false },
            }
          )
        : supabase;

    let member: { role: string } | null = null;

    if (admin) {
      const { data: mData, error: mErr } = await admin
        .from("tenant_members")
        .select("role")
        .eq("user_id", authData.user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (!mErr && mData) member = mData;
    }

    if (!member) {
      const { data: mData } = await authedClient
        .from("tenant_members")
        .select("role")
        .eq("user_id", authData.user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (mData) member = mData;
    }

    if (!member) {
      let profile: { role: string } | null = null;
      if (admin) {
        const { data: pData, error: pErr } = await admin
          .from("staff_profiles")
          .select("role")
          .eq("user_id", authData.user.id)
          .limit(1)
          .maybeSingle();
        if (!pErr && pData) profile = pData;
      }
      if (!profile) {
        const { data: pData } = await authedClient
          .from("staff_profiles")
          .select("role")
          .eq("user_id", authData.user.id)
          .limit(1)
          .maybeSingle();
        if (pData) profile = pData;
      }

      if (!profile) {
        await supabase.auth.signOut();
        return { error: "غير مصرح: هذا الحساب غير مربوط بمتجر أو لا يملك صلاحيات دخول." };
      }
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Authentication failed.";
    return { error: message };
  }

  redirect(next);
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

