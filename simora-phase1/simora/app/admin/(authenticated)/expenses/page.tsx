import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/staff";
import ExpensesManager from "./ExpensesManager";

export default async function AdminExpensesPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data: expenses } = await supabase
    .from("expenses")
    .select("*")
    .order("spent_on", { ascending: false });

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Business Expenses</h1>
        <p className="text-xs text-muted mt-1">
          Track operating overheads, packaging, ads, and logistics costs to ensure accurate net profit accounting
        </p>
      </div>

      <ExpensesManager expenses={expenses || []} />
    </div>
  );
}

