import { createAdminClient } from "@/lib/supabase/admin";

export async function writeAuditLog(params: {
  tenantId: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId?: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
}) {
  try {
    const admin = createAdminClient();
    if (!admin) return;
    await admin.from("audit_logs").insert({
      tenant_id: params.tenantId,
      actor_id: params.actorId,
      actor_email: params.actorEmail || null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      old_values: params.oldValues || null,
      new_values: params.newValues || null,
    });
  } catch {
    // Non-blocking if phase10 migration not yet applied
  }
}
