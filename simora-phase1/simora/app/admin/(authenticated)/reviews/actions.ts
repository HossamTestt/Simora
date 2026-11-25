"use server";

import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";

export async function approveReviewAction(reviewId: string) {
  await requireStaff();
  const supabase = await createClient();

  const { error } = await supabase
    .from("reviews")
    .update({ is_approved: true })
    .eq("id", reviewId);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/reviews");
  return { success: true };
}

export async function deleteReviewAction(reviewId: string) {
  await requireStaff();
  const supabase = await createClient();

  const { error } = await supabase.from("reviews").delete().eq("id", reviewId);
  if (error) throw new Error(error.message);

  revalidatePath("/admin/reviews");
  return { success: true };
}

