import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PermissionsMap, StaffRole } from "@/lib/auth/permissions";

export const DEFAULT_TENANT_ID = "e0000000-0000-4000-8000-000000000001";

export interface TenantContext {
  userId: string;
  email?: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  tenantStatus: string;
  role: StaffRole;
  permissions: PermissionsMap;
  isPlatformAdmin: boolean;
}

/**
 * Resolves the authenticated user's active tenant context from `tenant_members`.
 * Gracefully falls back to `staff_profiles` + DEFAULT_TENANT_ID when running against
 * a pre-phase9 database.
 */
export async function getTenantContext(): Promise<TenantContext | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return null;
    }

    const db = createAdminClient() ?? supabase;

    let isPlatformAdmin = false;
    try {
      const { data: pa } = await db
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      isPlatformAdmin = Boolean(pa);
    } catch {
      isPlatformAdmin = false;
    }

    // Primary path: tenant_members + tenants (Phase 9+)
    try {
      const { data: membership, error: memErr } = await db
        .from("tenant_members")
        .select("tenant_id, role, permissions, is_active, tenants(id, slug, name, status)")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!memErr && membership) {
        const t = Array.isArray(membership.tenants)
          ? membership.tenants[0]
          : (membership.tenants as { id: string; slug: string; name: string; status: string } | null);

        return {
          userId: user.id,
          email: user.email,
          tenantId: membership.tenant_id,
          tenantSlug: t?.slug ?? "simora",
          tenantName: t?.name ?? "SIMORA",
          tenantStatus: t?.status ?? "active",
          role: (membership.role as StaffRole) ?? "staff",
          permissions: (membership.permissions as PermissionsMap) ?? {},
          isPlatformAdmin,
        };
      }
    } catch {
      // Fall through to legacy staff_profiles lookup
    }

    // Legacy fallback: staff_profiles (pre-Phase 9)
    const { data: profile, error: profileError } = await db
      .from("staff_profiles")
      .select("user_id, role, full_name")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (profileError || !profile) {
      return null;
    }

    return {
      userId: user.id,
      email: user.email,
      tenantId: DEFAULT_TENANT_ID,
      tenantSlug: "simora",
      tenantName: "SIMORA",
      tenantStatus: "active",
      role: profile.role as StaffRole,
      permissions: {},
      isPlatformAdmin: isPlatformAdmin || profile.role === "owner",
    };
  } catch {
    return null;
  }
}

export async function requireTenantContext(redirectTo = "/admin/login"): Promise<TenantContext> {
  const ctx = await getTenantContext();
  if (!ctx) {
    redirect(redirectTo);
  }
  return ctx;
}

export async function requirePlatformAdmin(redirectTo = "/admin"): Promise<TenantContext> {
  const ctx = await requireTenantContext();
  if (!ctx.isPlatformAdmin) {
    redirect(redirectTo);
  }
  return ctx;
}
