"use server";

import { requireStaff } from "@/lib/auth/staff";
import { resolvePermissions } from "@/lib/auth/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/audit";
import { revalidatePath } from "next/cache";

export async function reconcileStocktakeAction(
  items: Array<{ variant_id: string; expected_qty: number; counted_qty: number }>,
  sessionName: string
): Promise<{ ok: boolean; adjusted: number; error?: string }> {
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    return { ok: false, adjusted: 0, error: "غير مصرح لك باعتماد الجرد" };
  }
  const admin = createAdminClient();
  if (!admin) return { ok: false, adjusted: 0, error: "Admin client unavailable" };

  let sessionId = crypto.randomUUID();
  try {
    const { data: created } = await admin
      .from("stocktake_sessions")
      .insert({
        tenant_id: session.tenantId,
        name: sessionName.trim() || `جرد ${new Date().toLocaleDateString("ar-EG")}`,
        status: "reconciled",
        created_by: session.user.id,
        reconciled_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (created?.id) sessionId = created.id;
  } catch {
    // stocktake_sessions pending phase10 migration
  }

  let adjusted = 0;
  for (const item of items) {
    const delta = item.counted_qty - item.expected_qty;
    try {
      await admin.from("stocktake_items").upsert(
        {
          session_id: sessionId,
          variant_id: item.variant_id,
          expected_qty: item.expected_qty,
          counted_qty: item.counted_qty,
        },
        { onConflict: "session_id,variant_id" }
      );
    } catch {
      // ignore if table pending
    }

    if (delta !== 0) {
      const { error } = await admin.from("stock_movements").insert({
        tenant_id: session.tenantId,
        variant_id: item.variant_id,
        qty_delta: delta,
        reason: "stocktake",
        ref_id: `stocktake:${sessionId}`,
        created_by: session.user.id,
      });
      if (!error) adjusted++;
    }
  }

  await writeAuditLog({
    tenantId: session.tenantId,
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "stocktake_reconciled",
    entityType: "stocktake_session",
    entityId: sessionId,
    newValues: { sessionName, totalScanned: items.length, adjusted },
  });

  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/ledger");
  revalidatePath("/admin/inventory/stocktake");
  return { ok: true, adjusted };
}
