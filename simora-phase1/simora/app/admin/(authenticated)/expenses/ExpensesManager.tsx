"use client";

import { useState } from "react";
import { saveExpenseAction, deleteExpenseAction } from "./actions";

interface ExpenseItem {
  id: string;
  category: string;
  amount: number;
  note: string | null;
  spent_on: string;
}

const CATEGORIES = [
  "Marketing & Ads",
  "Packaging & Bags",
  "Fabric & Tailoring",
  "Courier & Shipping",
  "Rent & Showroom",
  "Salaries & Labor",
  "Photography & Models",
  "Utilities & Software",
  "Miscellaneous",
];

export default function ExpensesManager({ expenses }: { expenses: ExpenseItem[] }) {
  const [list, setList] = useState<ExpenseItem[]>(expenses);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalAmount = list.reduce((acc, e) => acc + Number(e.amount || 0), 0);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await saveExpenseAction(fd);
      if (res?.error) setError(res.error);
      else window.location.reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this expense entry?")) return;
    try {
      const res = await deleteExpenseAction(id);
      if (res?.error) setError(res.error);
      else setList((prev) => prev.filter((e) => e.id !== id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 text-xs bg-rose-50 border border-rose-200 text-rose-700">
          {error}
        </div>
      )}

      {/* Top Banner with Total */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center bg-white border border-line p-5 gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider text-muted font-semibold block">
            Total Operational Expenses Recorded
          </span>
          <div className="text-2xl font-mono font-bold text-black mt-1">
            {totalAmount.toLocaleString()} <span className="text-sm font-normal">EGP</span>
          </div>
          <span className="text-[11px] text-muted">
            Directly subtracted from Net Sales to compute store Net Profit
          </span>
        </div>
        <button
          onClick={() => setCreating(!creating)}
          className="h-10 px-5 bg-black text-white hover:bg-gold text-xs uppercase tracking-wider font-medium"
        >
          {creating ? "Cancel" : "+ Record New Expense"}
        </button>
      </div>

      {/* Create Expense Form */}
      {creating && (
        <form onSubmit={handleSubmit} className="bg-sand/15 border border-line p-5 space-y-4">
          <div className="font-semibold text-xs uppercase tracking-wider text-black">
            Record Operational Expense
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Category *
              </label>
              <select
                name="category"
                required
                className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Amount (EGP) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                name="amount"
                required
                placeholder="1500"
                className="w-full h-9 px-3 border border-line text-xs font-mono bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Date Spent *
              </label>
              <input
                type="date"
                name="spent_on"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
                className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Notes / Vendor
              </label>
              <input
                type="text"
                name="note"
                placeholder="e.g. Meta Ads invoice, Packaging boxes"
                className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-4 py-2 border border-line text-xs uppercase"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-black text-white hover:bg-gold text-xs uppercase font-medium tracking-wider"
            >
              {loading ? "Recording..." : "Save Expense"}
            </button>
          </div>
        </form>
      )}

      {/* Expenses Table */}
      <div className="bg-white border border-line overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
              <th className="py-3 px-4 text-start">Date</th>
              <th className="py-3 px-4 text-start">Category</th>
              <th className="py-3 px-4 text-start">Description / Note</th>
              <th className="py-3 px-4 text-end">Amount</th>
              <th className="py-3 px-4 text-end">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((ex) => (
              <tr key={ex.id} className="hover:bg-sand/10">
                <td className="py-3 px-4 font-mono text-muted whitespace-nowrap">{ex.spent_on}</td>
                <td className="py-3 px-4 font-medium text-black">{ex.category}</td>
                <td className="py-3 px-4 text-stone-600">{ex.note || "—"}</td>
                <td className="py-3 px-4 text-end font-mono font-bold text-rose-700 whitespace-nowrap">
                  - {Number(ex.amount).toLocaleString()} EGP
                </td>
                <td className="py-3 px-4 text-end whitespace-nowrap">
                  <button
                    onClick={() => handleDelete(ex.id)}
                    className="text-rose-700 hover:underline text-[11px]"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

