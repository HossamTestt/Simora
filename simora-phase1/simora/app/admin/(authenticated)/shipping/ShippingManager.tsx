"use client";

import { useState } from "react";
import { saveShippingZoneAction } from "./actions";

interface ZoneItem {
  id: string;
  governorate_ar: string;
  governorate_en: string;
  area: string | null;
  fee: number;
  free_shipping_threshold: number | null;
  estimated_days_min: number;
  estimated_days_max: number;
  is_active: boolean;
}

export default function ShippingManager({ zones }: { zones: ZoneItem[] }) {
  const [list, setList] = useState<ZoneItem[]>(zones);
  const [editing, setEditing] = useState<ZoneItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    if (editing) fd.append("id", editing.id);

    try {
      const res = await saveShippingZoneAction(fd);
      if (res?.error) setError(res.error);
      else window.location.reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 text-xs bg-rose-50 border border-rose-200 text-rose-700">
          {error}
        </div>
      )}

      {/* Edit Form Modal/Drawer */}
      {editing && (
        <form onSubmit={handleSubmit} className="bg-sand/15 border border-line p-5 space-y-4">
          <div className="font-semibold text-xs uppercase tracking-wider text-black">
            Edit Shipping Zone: {editing.governorate_en} ({editing.governorate_ar})
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Governorate (EN) *
              </label>
              <input
                type="text"
                name="governorate_en"
                required
                defaultValue={editing.governorate_en}
                className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1 font-arabic">
                المحافظة (عربي) *
              </label>
              <input
                type="text"
                name="governorate_ar"
                required
                dir="rtl"
                defaultValue={editing.governorate_ar}
                className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none font-arabic"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Delivery Fee (EGP) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                name="fee"
                required
                defaultValue={editing.fee}
                className="w-full h-9 px-3 border border-line text-xs font-mono bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Free Shipping Threshold (EGP)
              </label>
              <input
                type="number"
                name="free_shipping_threshold"
                defaultValue={editing.free_shipping_threshold || ""}
                placeholder="e.g. 1500"
                className="w-full h-9 px-3 border border-line text-xs font-mono bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Min Days ETA
              </label>
              <input
                type="number"
                name="estimated_days_min"
                defaultValue={editing.estimated_days_min}
                className="w-full h-9 px-2 border border-line text-xs font-mono bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Max Days ETA
              </label>
              <input
                type="number"
                name="estimated_days_max"
                defaultValue={editing.estimated_days_max}
                className="w-full h-9 px-2 border border-line text-xs font-mono bg-white"
              />
            </div>

            <div className="flex items-center gap-2 pt-4">
              <label className="flex items-center gap-2 cursor-pointer text-xs uppercase font-medium">
                <input
                  type="checkbox"
                  name="is_active"
                  value="true"
                  defaultChecked={editing.is_active}
                  className="w-4 h-4 accent-black"
                />
                <span>Active Delivery Zone</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 border border-line text-xs uppercase"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-black text-white hover:bg-gold text-xs uppercase font-medium tracking-wider"
            >
              {loading ? "Saving..." : "Update Shipping Rate"}
            </button>
          </div>
        </form>
      )}

      {/* Shipping Zones Table */}
      <div className="bg-white border border-line overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
              <th className="py-3 px-4 text-start font-semibold">Governorate</th>
              <th className="py-3 px-4 text-end font-semibold">Courier Fee</th>
              <th className="py-3 px-4 text-end font-semibold">Free Delivery Above</th>
              <th className="py-3 px-4 text-center font-semibold">Delivery Timeframe</th>
              <th className="py-3 px-4 text-center font-semibold">Status</th>
              <th className="py-3 px-4 text-end font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((z) => (
              <tr key={z.id} className="hover:bg-sand/10">
                <td className="py-3 px-4">
                  <span className="font-semibold text-black">{z.governorate_en}</span>
                  <span className="text-[11px] text-stone-600 block font-arabic">
                    {z.governorate_ar}
                  </span>
                </td>
                <td className="py-3 px-4 text-end font-mono font-bold text-black">
                  {z.fee} EGP
                </td>
                <td className="py-3 px-4 text-end font-mono text-muted">
                  {z.free_shipping_threshold ? `${z.free_shipping_threshold} EGP` : "—"}
                </td>
                <td className="py-3 px-4 text-center font-mono">
                  {z.estimated_days_min} – {z.estimated_days_max} days
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`inline-block text-[9px] px-2 py-0.5 font-bold uppercase border ${
                      z.is_active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-stone-100 text-stone-500 border-stone-200"
                    }`}
                  >
                    {z.is_active ? "Active" : "Disabled"}
                  </span>
                </td>
                <td className="py-3 px-4 text-end">
                  <button
                    onClick={() => setEditing(z)}
                    className="px-3 py-1 bg-black text-white hover:bg-gold text-[11px] font-medium"
                  >
                    Edit Rates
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

