import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import Link from "next/link";

export const dynamic = "force-dynamic";

interface DiscrepancyRow {
  variant_id: string;
  cached_stock: number;
  ledger_sum: number;
  discrepancy: number;
  product_name_en: string;
  product_name_ar: string;
  sku: string | null;
}

export default async function DiscrepanciesPage() {
  await requireStaff();
  const supabase = await createClient();

  let discrepancies: DiscrepancyRow[] = [];
  let rpcExists = true;
  let errorMsg: string | null = null;

  try {
    const { data, error } = await supabase.rpc("verify_stock_ledger_integrity");

    if (error) {
      if (error.message.includes("does not exist")) {
        rpcExists = false;
      } else {
        errorMsg = error.message;
      }
    } else if (data && data.length > 0) {
      // Enrich with product info
      const variantIds = data.map((d: { variant_id: string }) => d.variant_id);
      const { data: varData } = await supabase
        .from("product_variants")
        .select("id, sku, products (name_en, name_ar)")
        .in("id", variantIds);

      const varMap = new Map(
        (varData ?? []).map((v: any) => {
          const p = Array.isArray(v.products) ? v.products[0] : v.products;
          return [v.id, { sku: v.sku, name_en: p?.name_en ?? "—", name_ar: p?.name_ar ?? "—" }];
        })
      );

      discrepancies = data.map((row: { variant_id: string; cached_stock: number; ledger_sum: number; discrepancy: number }) => {
        const info = varMap.get(row.variant_id) ?? {
          sku: null,
          name_en: "Unknown",
          name_ar: "غير معروف",
        };
        return {
          variant_id: row.variant_id,
          cached_stock: row.cached_stock,
          ledger_sum: Number(row.ledger_sum),
          discrepancy: Number(row.discrepancy),
          product_name_en: info.name_en,
          product_name_ar: info.name_ar,
          sku: info.sku,
        };
      });
    }
  } catch (e) {
    errorMsg = e instanceof Error ? e.message : "Unknown error";
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display tracking-wider">Stock Discrepancies</h1>
          <p className="text-xs text-muted mt-1">
            يقارن المخزون المحفوظ بحاصل جمع حركات السجل — Cached stock vs. ledger SUM
          </p>
        </div>
        <Link
          href="/admin/inventory/ledger"
          className="px-4 py-2 text-xs border border-line hover:bg-sand/30 transition-colors"
        >
          ← Stock Ledger
        </Link>
      </div>

      {!rpcExists && (
        <div className="p-6 bg-blue-50 border border-blue-200 text-sm text-blue-800">
          <strong>Function not yet applied:</strong> Run{" "}
          <code className="bg-blue-100 px-1">phase5_ledger.sql</code> in Supabase SQL Editor to
          create the <code>verify_stock_ledger_integrity()</code> RPC.
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 text-sm text-red-800">
          Error: {errorMsg}
        </div>
      )}

      {rpcExists && !errorMsg && discrepancies.length === 0 && (
        <div className="p-6 bg-emerald-50 border border-emerald-200 flex items-center gap-3">
          <span className="text-2xl">✓</span>
          <div>
            <div className="font-semibold text-emerald-800">All stock balances verified</div>
            <div className="text-sm text-emerald-700 mt-0.5">
              Every variant&apos;s cached stock matches the sum of its ledger movements exactly.
            </div>
          </div>
        </div>
      )}

      {rpcExists && discrepancies.length > 0 && (
        <>
          <div className="p-4 bg-amber-50 border border-amber-300 text-sm text-amber-900">
            <strong>⚠ {discrepancies.length} variant(s) have stock discrepancies.</strong> This may
            indicate a migration issue or a sync conflict. Review each row and use the adjustment
            button to reconcile.
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-line bg-sand/20">
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Product
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    SKU
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Cached Stock
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Ledger SUM
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Discrepancy
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {discrepancies.map((row) => (
                  <tr key={row.variant_id} className="hover:bg-sand/10 transition-colors">
                    <td className="px-3 py-2">
                      <div className="font-medium">{row.product_name_en}</div>
                      <div className="text-muted text-[11px]">{row.product_name_ar}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-muted">{row.sku ?? "—"}</td>
                    <td className="px-3 py-2 text-center font-semibold">{row.cached_stock}</td>
                    <td className="px-3 py-2 text-center font-semibold">{row.ledger_sum}</td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`font-bold ${
                          row.discrepancy > 0
                            ? "text-amber-700"
                            : row.discrepancy < 0
                            ? "text-red-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {row.discrepancy > 0 ? "+" : ""}
                        {row.discrepancy}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <Link
                        href={`/admin/inventory?fix=${row.variant_id}`}
                        className="px-3 py-1 text-[10px] font-semibold uppercase border border-amber-400 text-amber-700 hover:bg-amber-50 transition-colors"
                      >
                        Fix Adjustment
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 bg-stone-50 border border-line text-xs text-muted">
            <strong>Tip:</strong> After fixing, re-run this page to confirm all discrepancies are
            resolved. Use the{" "}
            <Link href="/admin/inventory/ledger" className="underline">
              Stock Ledger
            </Link>{" "}
            to trace each variant&apos;s full movement history.
          </div>
        </>
      )}
    </div>
  );
}
