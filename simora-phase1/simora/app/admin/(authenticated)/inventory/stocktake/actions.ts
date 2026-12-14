"use server";

import { z } from "zod";
import { requireStaff, sessionCan } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/lib/audit";
import { mapInventoryDbError } from "@/lib/inventory/db-errors";
import { revalidatePath } from "next/cache";

const itemsSchema = z
  .array(
    z.object({
      variant_id: z.string().uuid(),
      expected_qty: z.number().int(),
      counted_qty: z.number().int().min(0),
    })
  )
  .min(1)
  .max(5000);

/**
 * Reconciles a barcode stocktake through the tenant-checked `reconcile_stocktake` RPC
 * using the signed-in user's session (no service-role key). The database computes each
 * delta against the live stock and rejects variants from any other tenant.
 */
export async function reconcileStocktakeAction(
  items: Array<{ variant_id: string; expected_qty: number; counted_qty: number }>,
  sessionName: string
): Promise<{ ok: boolean; adjusted: number; error?: string }> {
  const session = await requireStaff();
  if (!sessionCan(session, "edit_inventory")) {
    return { ok: false, adjusted: 0, error: "غير مصرح لك باعتماد الجرد" };
  }

  const parsed = itemsSchema.safeParse(items);
  if (!parsed.success) {
    return { ok: false, adjusted: 0, error: "بيانات الجرد غير صالحة" };
  }

  const name = (sessionName || "").trim().slice(0, 120) || `جرد ${new Date().toLocaleDateString("ar-EG")}`;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reconcile_stocktake", {
    p_tenant_id: session.tenantId,
    p_name: name,
    p_items: parsed.data.map((i) => ({ variant_id: i.variant_id, counted_qty: i.counted_qty })),
  });

  if (error) {
    return { ok: false, adjusted: 0, error: mapInventoryDbError(error.message) };
  }

  const result = (data ?? {}) as { session_id?: string; adjusted?: number };
  const adjusted = Number(result.adjusted ?? 0);

  await writeAuditLog({
    tenantId: session.tenantId,
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "stocktake_reconciled",
    entityType: "stocktake_session",
    entityId: result.session_id,
    newValues: { sessionName: name, totalScanned: parsed.data.length, adjusted },
  });

  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/ledger");
  revalidatePath("/admin/inventory/stocktake");
  return { ok: true, adjusted };
}
