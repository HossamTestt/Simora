"use server";

import { revalidatePath } from "next/cache";
import { requireStaff, sessionCan } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { mapInventoryDbError } from "@/lib/inventory/db-errors";
import {
  createTransferRequestSchema,
  decideTransferRequestSchema,
  requestIdSchema,
  searchSiblingSchema,
  type CreateTransferRequestInput,
} from "@/lib/transfers/schemas";

// Every call runs with the signed-in user's own session. Tenant, sibling and permission
// checks are enforced inside the SECURITY DEFINER RPCs (migration phase 14); the checks
// here only give faster, friendlier feedback.

type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

export interface SiblingVariantRow {
  variant_id: string;
  product_name_ar: string;
  product_name_en: string;
  size: string | null;
  color: string | null;
  sku: string | null;
  barcode: string | null;
  stock: number;
}

function refresh() {
  revalidatePath("/admin/transfers");
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/inventory/ledger");
}

export async function searchSiblingVariantsAction(input: {
  source_tenant_id: string;
  query?: string;
}): Promise<ActionResult<SiblingVariantRow[]>> {
  const session = await requireStaff();
  if (!sessionCan(session, "request_transfers")) {
    return { ok: false, error: "غير مصرح لك بطلب قطع من فروع أخرى" };
  }
  const parsed = searchSiblingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "بيانات البحث غير صالحة" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_sibling_variants", {
    p_tenant_id: session.tenantId,
    p_source_tenant_id: parsed.data.source_tenant_id,
    p_query: parsed.data.query || null,
    p_limit: 30,
  });
  if (error) return { ok: false, error: mapInventoryDbError(error.message) };
  return { ok: true, data: (data ?? []) as SiblingVariantRow[] };
}

export async function createTransferRequestAction(
  input: CreateTransferRequestInput
): Promise<ActionResult<{ request_no: string }>> {
  const session = await requireStaff();
  if (!sessionCan(session, "request_transfers")) {
    return { ok: false, error: "غير مصرح لك بطلب قطع من فروع أخرى" };
  }
  const parsed = createTransferRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || "بيانات الطلب غير صالحة" };
  }
  if (parsed.data.source_tenant_id === session.tenantId) {
    return { ok: false, error: "لا يمكن طلب قطع من نفس الفرع" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_branch_transfer_request", {
    p_tenant_id: session.tenantId,
    p_source_tenant_id: parsed.data.source_tenant_id,
    p_items: parsed.data.items,
    p_note: parsed.data.note || null,
  });
  if (error) return { ok: false, error: mapInventoryDbError(error.message) };

  refresh();
  return { ok: true, data: { request_no: String((data as { request_no?: string } | null)?.request_no ?? "") } };
}

export async function decideTransferRequestAction(input: {
  request_id: string;
  approve: boolean;
  note?: string;
}): Promise<ActionResult> {
  const session = await requireStaff();
  if (!sessionCan(session, "approve_transfers")) {
    return { ok: false, error: "غير مصرح لك بالموافقة على طلبات النقل" };
  }
  const parsed = decideTransferRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || "بيانات غير صالحة" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_branch_transfer_request", {
    p_request_id: parsed.data.request_id,
    p_approve: parsed.data.approve,
    p_note: parsed.data.note || null,
  });
  if (error) return { ok: false, error: mapInventoryDbError(error.message) };

  refresh();
  return { ok: true };
}

export async function cancelTransferRequestAction(requestId: string): Promise<ActionResult> {
  const session = await requireStaff();
  if (!sessionCan(session, "request_transfers")) {
    return { ok: false, error: "غير مصرح لك بإلغاء الطلب" };
  }
  if (!requestIdSchema.safeParse(requestId).success) return { ok: false, error: "طلب غير صالح" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_branch_transfer_request", { p_request_id: requestId });
  if (error) return { ok: false, error: mapInventoryDbError(error.message) };

  refresh();
  return { ok: true };
}

export async function receiveTransferRequestAction(
  requestId: string
): Promise<ActionResult<{ created_variants: number }>> {
  const session = await requireStaff();
  if (!sessionCan(session, "request_transfers")) {
    return { ok: false, error: "غير مصرح لك باستلام الطلب" };
  }
  if (!requestIdSchema.safeParse(requestId).success) return { ok: false, error: "طلب غير صالح" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("receive_branch_transfer_request", { p_request_id: requestId });
  if (error) return { ok: false, error: mapInventoryDbError(error.message) };

  refresh();
  revalidatePath("/admin/products");
  return {
    ok: true,
    data: { created_variants: Number((data as { created_variants?: number } | null)?.created_variants ?? 0) },
  };
}
