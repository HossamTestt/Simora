"use client";

import { useState } from "react";
import { adjustStockAction } from "../products/actions";

interface VariantRow {
  id: string;
  sku: string | null;
  size: string | null;
  color: string | null;
  stock: number;
  product: {
    id: string;
    name_en: string;
    name_ar: string;
    slug: string;
  };
}

interface InventoryLog {
  id: string;
  delta: number;
  reason: string;
  previous_stock: number;
  new_stock: number;
  created_at: string;
  variant_id: string;
}

export default function InventoryManager({
  variants,
  lowStockThreshold,
  recentLogs = [],
}: {
  variants: VariantRow[];
  lowStockThreshold: number;
  recentLogs?: InventoryLog[];
}) {
  const [filterLow, setFilterLow] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedVariant, setSelectedVariant] = useState<VariantRow | null>(null);
  const [newStockVal, setNewStockVal] = useState<number>(0);
  const [reasonVal, setReasonVal] = useState("");
  const [loading, setLoading] = useState(false);

  const filtered = variants.filter((v) => {
    if (filterLow && v.stock > lowStockThreshold) return false;
    if (search) {
      const q = search.toLowerCase();
      const pName = v.product.name_en.toLowerCase();
      const pNameAr = v.product.name_ar.toLowerCase();
      const sku = (v.sku || "").toLowerCase();
      if (!pName.includes(q) && !pNameAr.includes(q) && !sku.includes(q)) {
        return false;
      }
    }
    return true;
  });

  const lowStockCount = variants.filter((v) => v.stock <= lowStockThreshold).length;

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedVariant) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("variant_id", selectedVariant.id);
      fd.append("new_stock", String(newStockVal));
      fd.append("reason", reasonVal || "Manual warehouse count");

      await adjustStockAction(fd);
      window.location.reload();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to adjust stock");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Low stock alert badge banner */}
      {lowStockCount > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-amber-800 font-bold text-lg">⚠</span>
            <div>
              <div className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Low Stock Warning: {lowStockCount} Variant(s) Need Reordering
              </div>
              <div className="text-[11px] text-amber-700">
                Stock is at or below the alert threshold of {lowStockThreshold} units.
              </div>
            </div>
          </div>
          <button
            onClick={() => setFilterLow(!filterLow)}
            className={`px-3 py-1.5 text-xs font-semibold uppercase border transition-colors ${
              filterLow
                ? "bg-amber-800 text-white border-amber-800"
                : "bg-white text-amber-800 border-amber-300 hover:bg-amber-100"
            }`}
          >
            {filterLow ? "Show All Items" : "View Low Stock Only"}
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white border border-line p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="w-full sm:w-72">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search variant by SKU or product name..."
            className="w-full h-9 px-3 border border-line text-xs bg-transparent focus:outline-none focus:border-black"
          />
        </div>
        <div className="flex items-center gap-4 text-xs">
          <label className="flex items-center gap-2 cursor-pointer font-medium">
            <input
              type="checkbox"
              checked={filterLow}
              onChange={(e) => setFilterLow(e.target.checked)}
              className="w-4 h-4 accent-black"
            />
            <span>Filter Low Stock (≤ {lowStockThreshold} units)</span>
          </label>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-line overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
              <th className="py-3 px-4 text-start font-semibold">Product</th>
              <th className="py-3 px-4 text-start font-semibold">SKU</th>
              <th className="py-3 px-4 text-center font-semibold">Size</th>
              <th className="py-3 px-4 text-center font-semibold">Color</th>
              <th className="py-3 px-4 text-center font-semibold">On-Hand Stock</th>
              <th className="py-3 px-4 text-center font-semibold">Status</th>
              <th className="py-3 px-4 text-end font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map((v) => {
              const isOut = v.stock === 0;
              const isLow = v.stock <= lowStockThreshold;

              return (
                <tr key={v.id} className="hover:bg-sand/10">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-black">{v.product.name_en}</div>
                    <div className="text-[11px] text-stone-600 font-arabic">
                      {v.product.name_ar}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-muted">{v.sku || "—"}</td>
                  <td className="py-3 px-4 text-center">{v.size || "Standard"}</td>
                  <td className="py-3 px-4 text-center">{v.color || "Standard"}</td>
                  <td className="py-3 px-4 text-center font-mono font-bold text-sm">
                    {v.stock}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`inline-block text-[9px] px-2 py-0.5 font-bold uppercase border ${
                        isOut
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : isLow
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {isOut ? "Out of Stock" : isLow ? "Low Stock" : "In Stock"}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-end">
                    <button
                      onClick={() => {
                        setSelectedVariant(v);
                        setNewStockVal(v.stock);
                        setReasonVal("");
                      }}
                      className="px-2.5 py-1 bg-black text-white hover:bg-gold text-[11px] font-medium"
                    >
                      Adjust Stock
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Stock Adjustment Modal */}
      {selectedVariant && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAdjust}
            className="bg-white border border-line max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex justify-between items-start border-b border-line pb-3">
              <div>
                <h3 className="font-semibold text-sm">Adjust Stock Level</h3>
                <p className="text-xs text-muted mt-0.5">
                  {selectedVariant.product.name_en} ({selectedVariant.size} / {selectedVariant.color})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVariant(null)}
                className="text-muted hover:text-black"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-xs uppercase tracking-wider text-muted mb-1">
                New Stock Quantity
              </label>
              <input
                type="number"
                min="0"
                required
                value={newStockVal}
                onChange={(e) => setNewStockVal(parseInt(e.target.value || "0", 10))}
                className="w-full h-10 px-3 border border-line text-sm font-mono focus:outline-none focus:border-black"
              />
              <span className="text-[11px] text-muted block mt-1">
                Current: {selectedVariant.stock} pcs → Difference:{" "}
                {newStockVal - selectedVariant.stock >= 0 ? "+" : ""}
                {newStockVal - selectedVariant.stock} pcs
              </span>
            </div>

            <div>
              <label className="block text-xs uppercase tracking-wider text-muted mb-1">
                Reason for Adjustment *
              </label>
              <select
                value={reasonVal}
                onChange={(e) => setReasonVal(e.target.value)}
                required
                className="w-full h-10 px-2 border border-line text-xs bg-white focus:outline-none mb-2"
              >
                <option value="">-- Select Reason --</option>
                <option value="Supplier restock shipment">Supplier restock shipment</option>
                <option value="Physical warehouse audit count">Physical warehouse audit count</option>
                <option value="Damaged / defective merchandise">Damaged / defective merchandise</option>
                <option value="Customer showroom sample">Customer showroom sample</option>
                <option value="Return to vendor">Return to vendor</option>
                <option value="Other">Other (custom)</option>
              </select>
              {reasonVal === "Other" && (
                <input
                  type="text"
                  placeholder="Specify custom reason..."
                  required
                  onChange={(e) => setReasonVal(e.target.value)}
                  className="w-full h-9 px-3 border border-line text-xs focus:outline-none"
                />
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setSelectedVariant(null)}
                className="px-4 py-2 border border-line text-xs uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 bg-black text-white hover:bg-gold text-xs uppercase font-medium tracking-wider"
              >
                {loading ? "Recording..." : "Save Audit & Adjust"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Recent Stock Audit Trail */}
      {recentLogs.length > 0 && (
        <div className="bg-white border border-line p-5">
          <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-3">
            Recent Stock Audit Logs
          </h3>
          <div className="divide-y divide-line">
            {recentLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold">{log.reason}</span>
                  <div className="text-[11px] text-muted">
                    {new Date(log.created_at).toLocaleString("en-EG")}
                  </div>
                </div>
                <div className="text-end font-mono">
                  <span
                    className={
                      log.delta >= 0 ? "text-emerald-700 font-bold" : "text-rose-700 font-bold"
                    }
                  >
                    {log.delta >= 0 ? `+${log.delta}` : log.delta} pcs
                  </span>
                  <div className="text-[10px] text-muted">
                    ({log.previous_stock} → {log.new_stock})
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

