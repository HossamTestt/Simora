"use server";

import { createClient } from "@/lib/supabase/server";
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
      return { error: "Invalid email or password." };
    }

    // Verify staff or tenant membership (Phase 9 multi-tenant aware)
    const { data: member } = await supabase
      .from("tenant_members")
      .select("role")
      .eq("user_id", authData.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (!member) {
      // Fallback check on staff_profiles for legacy records
      const { data: profile } = await supabase
        .from("staff_profiles")
        .select("role")
        .eq("user_id", authData.user.id)
        .maybeSingle();

      if (!profile) {
        await supabase.auth.signOut();
        return { error: "Access denied: this account does not have staff permissions." };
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

