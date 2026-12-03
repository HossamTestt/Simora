"use server";

import { requireStaff } from "@/lib/auth/staff";
import { resolvePermissions } from "@/lib/auth/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/audit";
import { revalidatePath } from "next/cache";

export async function createBranchAction(formData: FormData) {
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    throw new Error("غير مصرح لك بإدارة الفروع");
  }
  const admin = createAdminClient();
  if (!admin) throw new Error("Admin client unavailable");

  const name = formData.get("name")?.toString()?.trim() || "";
  const code = (formData.get("code")?.toString()?.trim() || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  const address = formData.get("address")?.toString()?.trim() || null;
  const phone = formData.get("phone")?.toString()?.trim() || null;

  if (!name || !code) {
    throw new Error("اسم الفرع وكود الفرع مطلوبان");
  }

  const { data: branch, error } = await admin
    .from("branches")
    .insert({
      tenant_id: session.tenantId,
      name,
      code,
      address,
      phone,
    })
    .select("id, name, code")
    .single();

  if (error) throw new Error(error.message);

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

export async function createStockTransferAction(formData: FormData) {
  const session = await requireStaff();
  if (!resolvePermissions(session.profile.role).edit_inventory) {
    throw new Error("غير مصرح لك بتحويل المخزون");
  }
  const admin = createAdminClient();
  if (!admin) throw new Error("Admin client unavailable");

  const from_branch_id = formData.get("from_branch_id")?.toString() || "";
  const to_branch_id = formData.get("to_branch_id")?.toString() || "";
  const variant_id = formData.get("variant_id")?.toString() || "";
  const qty = Math.max(1, parseInt(formData.get("qty")?.toString() || "0", 10));
  const notes = formData.get("notes")?.toString()?.trim() || null;

  if (!from_branch_id || !to_branch_id || from_branch_id === to_branch_id || !variant_id) {
    throw new Error("اختر فرع المصدر وفرع الوجهة والمنتج بشكل صحيح");
  }

  const transferNo = `TR-${Date.now().toString().slice(-6)}`;
  const { data: transfer, error } = await admin
    .from("stock_transfers")
    .insert({
      tenant_id: session.tenantId,
      transfer_no: transferNo,
      from_branch_id,
      to_branch_id,
      status: "completed",
      notes,
      created_by: session.user.id,
      completed_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error || !transfer) throw new Error(error?.message || "Failed to create transfer");

  await admin.from("stock_transfer_items").insert({
    transfer_id: transfer.id,
    variant_id,
    qty,
  });

  // Record append-only audit movements (net 0 across tenant, audited per branch)
  await admin.from("stock_movements").insert([
    {
      tenant_id: session.tenantId,
      variant_id,
      qty_delta: -qty,
      reason: "transfer_out",
      ref_id: `${transferNo}:${from_branch_id}`,
      created_by: session.user.id,
    },
    {
      tenant_id: session.tenantId,
      variant_id,
      qty_delta: qty,
      reason: "transfer_in",
      ref_id: `${transferNo}:${to_branch_id}`,
      created_by: session.user.id,
    },
  ]);

  await writeAuditLog({
    tenantId: session.tenantId,
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "stock_transfer_completed",
    entityType: "stock_transfer",
    entityId: transfer.id,
    newValues: { transferNo, from_branch_id, to_branch_id, variant_id, qty },
  });

  revalidatePath("/admin/branches");
  revalidatePath("/admin/inventory/ledger");
}
