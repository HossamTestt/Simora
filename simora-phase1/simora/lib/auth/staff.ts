import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type StaffRole = "owner" | "admin" | "staff";

export interface StaffProfile {
  user_id: string;
  role: StaffRole;
  full_name: string | null;
  created_at?: string;
}

export interface StaffSession {
  user: {
    id: string;
    email?: string;
  };
  profile: StaffProfile;
}

/**
 * Returns current staff session or null if not authenticated or not staff.
 */
export async function getStaffSession(): Promise<StaffSession | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return null;
    }

    const { data: profile, error: profileError } = await supabase
      .from("staff_profiles")
      .select("user_id, role, full_name, created_at")
      .eq("user_id", user.id)
      .single();

    if (profileError || !profile) {
      return null;
    }

    return {
      user: {
        id: user.id,
        email: user.email,
      },
      profile: profile as StaffProfile,
    };
  } catch {
    return null;
  }
}

/**
 * Enforces staff authentication on server components / actions.
 * Redirects to /admin/login if unauthenticated or not a staff member.
 */
export async function requireStaff(redirectTo = "/admin/login"): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session) {
    redirect(redirectTo);
  }
  return session;
}

/**
 * Enforces admin or owner role.
 * Staff role cannot access promotions, shipping, settings, expenses, or reports.
 */
export async function requireAdmin(redirectTo = "/admin"): Promise<StaffSession> {
  const session = await requireStaff();
  if (session.profile.role !== "owner" && session.profile.role !== "admin") {
    redirect(redirectTo);
  }
  return session;
}

