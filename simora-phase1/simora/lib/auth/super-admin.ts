import { redirect } from "next/navigation";
import { createClient } from "../supabase/server";
import { createAdminClient } from "../supabase/admin";

export interface SuperAdminSession {
  userId: string;
  email: string;
}

/**
 * Checks whether an email is listed in the server-side SUPER_ADMIN_EMAILS
 * bootstrap environment variable (comma-separated).
 */
export function isBootstrapSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const raw = process.env.SUPER_ADMIN_EMAILS || "";
  const allowed = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

/**
 * Verifies the current authenticated user is a 911 Systems Super Admin.
 * Uses `platform_admins` table with optional `SUPER_ADMIN_EMAILS` env bootstrap.
 * Never trusts client input and never exposes secrets.
 */
export async function getSuperAdminSession(): Promise<SuperAdminSession | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user || !user.email) {
      return null;
    }

    const admin = createAdminClient();
    if (admin) {
      const { data: pa } = await admin
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (pa) {
        return { userId: user.id, email: user.email };
      }

      if (isBootstrapSuperAdminEmail(user.email)) {
        await admin
          .from("platform_admins")
          .upsert({ user_id: user.id }, { onConflict: "user_id" });
        return { userId: user.id, email: user.email };
      }
      return null;
    }

    // Fallback when service role key is not set: check via user-scoped client
    const { data: pa } = await supabase
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (pa || isBootstrapSuperAdminEmail(user.email)) {
      return { userId: user.id, email: user.email };
    }
    return null;
  } catch {
    return null;
  }
}

export async function requireSuperAdmin(redirectTo = "/platform/login"): Promise<SuperAdminSession> {
  const session = await getSuperAdminSession();
  if (!session) {
    redirect(redirectTo);
  }
  return session;
}

export async function writePlatformAuditLog(params: {
  actorId: string;
  actorEmail: string;
  action: string;
  targetTenantId?: string | null;
  targetTenantName?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    const admin = createAdminClient();
    if (!admin) return;
    await admin.from("platform_audit_logs").insert({
      actor_id: params.actorId,
      actor_email: params.actorEmail,
      action: params.action,
      target_tenant_id: params.targetTenantId ?? null,
      target_tenant_name: params.targetTenantName ?? null,
      reason: params.reason ?? null,
      metadata: params.metadata ?? {},
    });
  } catch {
    // Non-blocking if phase11 migration not yet applied
  }
}
