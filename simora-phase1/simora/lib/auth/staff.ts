import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getTenantContext, DEFAULT_TENANT_ID } from "@/lib/auth/tenant";
import { hasPermission, type PermissionKey, type PermissionsMap } from "@/lib/auth/permissions";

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
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  isPlatformAdmin: boolean;
  permissions: PermissionsMap;
}

/**
 * Returns current staff session or null if not authenticated or not staff.
 */
export async function getStaffSession(): Promise<StaffSession | null> {
  try {
    const ctx = await getTenantContext();
    if (!ctx) {
      return null;
    }

    const supabase = await createClient();
    const { data: profile } = await supabase
      .from("staff_profiles")
      .select("user_id, role, full_name, created_at")
      .eq("user_id", ctx.userId)
      .maybeSingle();

    return {
      user: {
        id: ctx.userId,
        email: ctx.email,
      },
      profile: {
        user_id: ctx.userId,
        role: ctx.role,
        full_name: profile?.full_name ?? ctx.email ?? null,
        created_at: profile?.created_at,
      },
      tenantId: ctx.tenantId || DEFAULT_TENANT_ID,
      tenantName: ctx.tenantName || "SIMORA",
      tenantSlug: ctx.tenantSlug || "simora",
      isPlatformAdmin: ctx.isPlatformAdmin,
      permissions: ctx.permissions ?? {},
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


/** Effective permission check for the signed-in member (role defaults + per-user overrides). */
export function sessionCan(session: StaffSession, key: PermissionKey): boolean {
  return hasPermission(session.profile.role, session.permissions, key);
}
