"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const expenseSchema = z.object({
  category: z.string().min(2),
  amount: z.number().min(0.01),
  note: z.string().optional(),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format"),
});

export async function saveExpenseAction(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();

  const id = formData.get("id")?.toString();
  const raw = {
    category: formData.get("category")?.toString()?.trim() || "Miscellaneous",
    amount: Number(formData.get("amount") || 0),
    note: formData.get("note")?.toString()?.trim() || "",
    spent_on: formData.get("spent_on")?.toString() || new Date().toISOString().slice(0, 10),
  };

  const parsed = expenseSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    if (id) {
      const { error } = await supabase.from("expenses").update(parsed.data).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("expenses").insert(parsed.data);
      if (error) throw error;
    }

    revalidatePath("/admin/expenses");
    revalidatePath("/admin/reports");
    revalidatePath("/admin");
    return { success: true };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Failed to record expense" };
  }
}

export async function deleteExpenseAction(id: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase.from("expenses").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/admin/expenses");
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  return { success: true };
}

