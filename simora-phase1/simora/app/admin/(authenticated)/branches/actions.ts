"use server";

import { z } from "zod";
import { requireStaff, sessionCan } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/lib/audit";
import { mapInventoryDbError } from "@/lib/inventory/db-errors";
import { revalidatePath } from "next/cache";

// All writes below run with the signed-in user's session: RLS + tenant guards in the
// database decide what is allowed. No service-role key is used here.

export async function createBranchAction(formData: FormData) {
  const session = await requireStaff();
  if (!sessionCan(session, "edit_inventory")) {
    throw new Error("غير مصرح لك بإدارة الفروع");
  }

  const name = formData.get("name")?.toString()?.trim().slice(0, 120) || "";
  const code = (formData.get("code")?.toString()?.trim() || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const address = formData.get("address")?.toString()?.trim().slice(0, 300) || null;
  const phone = formData.get("phone")?.toString()?.trim().slice(0, 30) || null;

  if (!name || !code) {
    throw new Error("اسم الفرع وكود الفرع مطلوبان");
  }

  const supabase = await createClient();
  const { data: branch, error } = await supabase
    .from("branches")
    .insert({ tenant_id: session.tenantId, name, code, address, phone })
    .select("id, name, code")
    .single();

  if (error || !branch) {
    if (error?.code === "23505") throw new Error("كود الفرع مستخدم بالفعل");
    throw new Error(mapInventoryDbError(error?.message));
  }

  await writeAuditLog({
    tenantId: session.tenantId,
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "branch_created",
    entityType: "branch",
    entityId: branch.id,
    newValues: { name, code },
  });

  revalidatePath("/admin/branches");
}

const transferSchema = z.object({
  from_branch_id: z.string().uuid(),
  to_branch_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  qty: z.coerce.number().int().min(1).max(100000),
  notes: z.string().trim().max(500).optional(),
});

export async function createStockTransferAction(formData: FormData) {
  const session = await requireStaff();
  if (!sessionCan(session, "edit_inventory")) {
    throw new Error("غير مصرح لك بتحويل المخزون");
  }

  const parsed = transferSchema.safeParse({
    from_branch_id: formData.get("from_branch_id")?.toString(),
    to_branch_id: formData.get("to_branch_id")?.toString(),
    variant_id: formData.get("variant_id")?.toString(),
    qty: formData.get("qty")?.toString(),
    notes: formData.get("notes")?.toString() || undefined,
  });
  if (!parsed.success || parsed.data.from_branch_id === parsed.data.to_branch_id) {
    throw new Error("اختر فرع المصدر وفرع الوجهة والمنتج بشكل صحيح");
  }
  const input = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_internal_stock_transfer", {
    p_tenant_id: session.tenantId,
    p_from_branch_id: input.from_branch_id,
    p_to_branch_id: input.to_branch_id,
    p_variant_id: input.variant_id,
    p_qty: input.qty,
    p_notes: input.notes ?? null,
  });
  if (error) throw new Error(mapInventoryDbError(error.message));

  const result = (data ?? {}) as { id?: string; transfer_no?: string };
  await writeAuditLog({
    tenantId: session.tenantId,
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "stock_transfer_completed",
    entityType: "stock_transfer",
    entityId: result.id,
    newValues: { transferNo: result.transfer_no, ...input },
  });

  revalidatePath("/admin/branches");
  revalidatePath("/admin/inventory/ledger");
}
