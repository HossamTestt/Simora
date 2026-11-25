import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import Link from "next/link";

export const dynamic = "force-dynamic";

interface Movement {
  id: string;
  qty_delta: number;
  reason: string;
  ref_id: string | null;
  device_id: string | null;
  created_at_client: string;
  product_name_en: string;
  product_name_ar: string;
  sku: string | null;
  barcode: string | null;
}

const REASON_BADGES: Record<string, { label: string; labelAr: string; color: string }> = {
  opening_stock:  { label: "Opening Stock",  labelAr: "رصيد افتتاحي",   color: "bg-blue-100 text-blue-800 border-blue-300" },
  sale:           { label: "Sale",           labelAr: "بيع",             color: "bg-red-100 text-red-800 border-red-300" },
  return:         { label: "Return",         labelAr: "مرتجع",           color: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  adjustment:     { label: "Adjustment",     labelAr: "تسوية",           color: "bg-amber-100 text-amber-800 border-amber-300" },
  receive:        { label: "Receive",        labelAr: "استلام",          color: "bg-teal-100 text-teal-800 border-teal-300" },
  online_order:   { label: "Online Order",   labelAr: "طلب إلكتروني",   color: "bg-orange-100 text-orange-800 border-orange-300" },
  cancel_restore: { label: "Cancel Restore", labelAr: "استرجاع إلغاء",  color: "bg-green-100 text-green-800 border-green-300" },
};

const PAGE_SIZE = 50;

export default async function StockLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string; variant?: string }>;
}) {
  await requireStaff();
  const supabase = await createClient();

  const params = await searchParams;
  const offset = parseInt(params?.offset ?? "0", 10);
  const variantFilter = params?.variant ?? null;

  let movements: Movement[] = [];
  let total = 0;
  let tableExists = true;

  try {
    // Build query
    let query = supabase
      .from("stock_movements")
      .select(
        `id, qty_delta, reason, ref_id, device_id, created_at_client,
         product_variants (
           sku, barcode,
           products ( name_en, name_ar )
         )`,
        { count: "exact" }
      )
      .order("created_at_client", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (variantFilter) {
      query = query.eq("variant_id", variantFilter);
    }

    const { data, error, count } = await query;

    if (error) {
      if (error.message.includes("does not exist")) {
        tableExists = false;
      } else {
        throw error;
      }
    } else {
      total = count ?? 0;
      movements = (data ?? []).map((row: any) => {
        const pv = Array.isArray(row.product_variants)
          ? row.product_variants[0]
          : row.product_variants;
        const p = Array.isArray(pv?.products) ? pv?.products[0] : pv?.products;
        return {
          id: row.id,
          qty_delta: row.qty_delta,
          reason: row.reason,
          ref_id: row.ref_id,
          device_id: row.device_id,
          created_at_client: row.created_at_client,
          product_name_en: p?.name_en ?? "—",
          product_name_ar: p?.name_ar ?? "—",
          sku: pv?.sku ?? null,
          barcode: pv?.barcode ?? null,
        };
      });
    }
  } catch {
    tableExists = false;
  }

  const prevOffset = Math.max(0, offset - PAGE_SIZE);
  const nextOffset = offset + PAGE_SIZE;
  const hasPrev = offset > 0;
  const hasNext = nextOffset < total;

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display tracking-wider">Stock Ledger</h1>
          <p className="text-xs text-muted mt-1">
            سجل حركات المخزون المفصّل — Append-only movement history
          </p>
        </div>
        <Link
          href="/admin/inventory/discrepancies"
          className="px-4 py-2 text-xs border border-amber-400 text-amber-700 hover:bg-amber-50 transition-colors font-medium"
        >
          ⚠ Discrepancy Check
        </Link>
      </div>

      {!tableExists ? (
        <div className="p-6 bg-blue-50 border border-blue-200 text-sm text-blue-800">
          <strong>Table not yet applied:</strong> Run{" "}
          <code className="bg-blue-100 px-1">phase5_ledger.sql</code> in Supabase SQL Editor to
          create the stock_movements table.
        </div>
      ) : (
        <>
          {/* Stats bar */}
          <div className="text-xs text-muted">
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total} movements
            {variantFilter && (
              <span className="ml-3 text-amber-700">
                Filtered by variant{" "}
                <Link href="/admin/inventory/ledger" className="underline">
                  Clear filter
                </Link>
              </span>
            )}
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-line bg-sand/20">
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Date / Time
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Product (EN / AR)
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    SKU
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Reason
                  </th>
                  <th className="text-center px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Δ Qty
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Ref
                  </th>
                  <th className="text-left px-3 py-2 font-semibold text-muted uppercase tracking-wider">
                    Device
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted">
                      No movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => {
                    const badge = REASON_BADGES[m.reason] ?? {
                      label: m.reason,
                      labelAr: m.reason,
                      color: "bg-stone-100 text-stone-700 border-stone-300",
                    };
                    const isPositive = m.qty_delta > 0;
                    const date = new Date(m.created_at_client);
                    return (
                      <tr key={m.id} className="hover:bg-sand/10 transition-colors">
                        <td className="px-3 py-2 whitespace-nowrap text-muted">
                          <div>{date.toLocaleDateString("ar-EG")}</div>
                          <div className="text-[10px]">{date.toLocaleTimeString("ar-EG")}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{m.product_name_en}</div>
                          <div className="text-muted text-[11px]">{m.product_name_ar}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-muted">{m.sku ?? "—"}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block px-2 py-0.5 border text-[10px] font-semibold uppercase tracking-wider ${badge.color}`}
                          >
                            {badge.labelAr}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`font-bold text-sm ${
                              isPositive ? "text-emerald-700" : "text-red-700"
                            }`}
                          >
                            {isPositive ? "+" : ""}
                            {m.qty_delta}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[10px] text-muted max-w-[120px] truncate">
                          {m.ref_id ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-muted">{m.device_id ?? "—"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center gap-4 pt-2">
            {hasPrev && (
              <Link
                href={`/admin/inventory/ledger?offset=${prevOffset}${variantFilter ? `&variant=${variantFilter}` : ""}`}
                className="px-4 py-2 text-xs border border-line hover:bg-sand/30 transition-colors"
              >
                ← Previous
              </Link>
            )}
            {hasNext && (
              <Link
                href={`/admin/inventory/ledger?offset=${nextOffset}${variantFilter ? `&variant=${variantFilter}` : ""}`}
                className="px-4 py-2 text-xs border border-line hover:bg-sand/30 transition-colors"
              >
                Next →
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}
