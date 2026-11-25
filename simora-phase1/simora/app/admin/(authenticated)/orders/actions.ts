"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaff } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { VALID_STATUS_TRANSITIONS } from "@/lib/orders/constants";

export async function updateOrderStatus(orderId: string, nextStatus: string) {
  const session = await requireStaff();
  const supabase = await createClient();

  const { data: order, error: fetchError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .single();

  if (fetchError || !order) {
    throw new Error("Order not found");
  }

  const currentStatus = order.status;
  const allowed = VALID_STATUS_TRANSITIONS[currentStatus] || [];

  if (session.profile.role !== "owner" && !allowed.includes(nextStatus)) {
    throw new Error(`Cannot transition order from "${currentStatus}" to "${nextStatus}".`);
  }

  const { error: updateError } = await supabase
    .from("orders")
    .update({ status: nextStatus })
    .eq("id", orderId);

  if (updateError) {
    throw new Error(updateError.message);
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    actor: session.user.id,
    event: "status_change",
    meta: {
      from: currentStatus,
      to: nextStatus,
      changed_by: session.profile.full_name || session.user.email,
    },
  });

  revalidatePath(`/admin/orders`);
  revalidatePath(`/admin/orders/${orderId}`);
  return { success: true };
}

export async function updatePaymentStatus(orderId: string, paymentStatus: string, reason?: string) {
  const session = await requireStaff();
  const supabase = await createClient();

  const { data: order, error: fetchError } = await supabase
    .from("orders")
    .select("id, payment_status")
    .eq("id", orderId)
    .single();

  if (fetchError || !order) {
    throw new Error("Order not found");
  }

  const { error: updateError } = await supabase
    .from("orders")
    .update({ payment_status: paymentStatus })
    .eq("id", orderId);

  if (updateError) {
    throw new Error(updateError.message);
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    actor: session.user.id,
    event: "payment_status_change",
    meta: {
      from: order.payment_status,
      to: paymentStatus,
      reason: reason || null,
      verified_by: session.profile.full_name || session.user.email,
    },
  });

  revalidatePath(`/admin/orders`);
  revalidatePath(`/admin/orders/${orderId}`);
  return { success: true };
}

export async function updateDeliveryInfo(orderId: string, deliveryCompany: string, trackingNumber: string) {
  const session = await requireStaff();
  const supabase = await createClient();

  const { error } = await supabase
    .from("orders")
    .update({
      delivery_company: deliveryCompany.trim() || null,
      tracking_number: trackingNumber.trim() || null,
    })
    .eq("id", orderId);

  if (error) {
    throw new Error(error.message);
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    actor: session.user.id,
    event: "delivery_info_updated",
    meta: {
      delivery_company: deliveryCompany.trim(),
      tracking_number: trackingNumber.trim(),
    },
  });

  revalidatePath(`/admin/orders/${orderId}`);
  return { success: true };
}

export async function updateInternalNotes(orderId: string, notes: string) {
  const session = await requireStaff();
  const supabase = await createClient();

  const { error } = await supabase
    .from("orders")
    .update({
      internal_notes: notes.trim() || null,
    })
    .eq("id", orderId);

  if (error) {
    throw new Error(error.message);
  }

  await supabase.from("order_events").insert({
    order_id: orderId,
    actor: session.user.id,
    event: "notes_updated",
    meta: { notes },
  });

  revalidatePath(`/admin/orders/${orderId}`);
  return { success: true };
}

export async function getPaymentProofSignedUrl(path: string): Promise<string | null> {
  await requireStaff();
  const adminClient = createAdminClient();
  if (!adminClient) return null;

  const { data, error } = await adminClient.storage
    .from("payment-proofs")
    .createSignedUrl(path, 900);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

