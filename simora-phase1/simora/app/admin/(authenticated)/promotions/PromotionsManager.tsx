"use client";

import { useState } from "react";
import {
  savePromoCodeAction,
  deletePromoCodeAction,
  saveCampaignAction,
  deleteCampaignAction,
} from "./actions";

interface PromoItem {
  id: string;
  code: string;
  type: "percent" | "fixed";
  value: number;
  min_order_value: number | null;
  max_discount: number | null;
  starts_at: string | null;
  expires_at: string | null;
  max_total_uses: number | null;
  max_uses_per_customer: number | null;
  used_count: number | null;
  is_active: boolean | null;
  performance?: {
    totalDiscount: number;
    totalRevenue: number;
  };
}

interface CampaignItem {
  id: string;
  name: string;
  type: "percent" | "fixed";
  value: number;
  applies_to: "all" | "category" | "product";
  target_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean | null;
}

export default function PromotionsManager({
  promos,
  campaigns,
}: {
  promos: PromoItem[];
  campaigns: CampaignItem[];
}) {
  const [activeTab, setActiveTab] = useState<"codes" | "campaigns">("codes");
  const [promoList, setPromoList] = useState<PromoItem[]>(promos);
  const [campaignList, setCampaignList] = useState<CampaignItem[]>(campaigns);

  const [editingPromo, setEditingPromo] = useState<PromoItem | null>(null);
  const [creatingPromo, setCreatingPromo] = useState(false);

  const [editingCampaign, setEditingCampaign] = useState<CampaignItem | null>(null);
  const [creatingCampaign, setCreatingCampaign] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePromoSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    if (editingPromo) fd.append("id", editingPromo.id);

    try {
      const res = await savePromoCodeAction(fd);
      if (res?.error) {
        setError(res.error);
      } else {
        window.location.reload();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeletePromo(id: string) {
    if (!confirm("Are you sure you want to delete this promo code?")) return;
    try {
      const res = await deletePromoCodeAction(id);
      if (res?.error) setError(res.error);
      else setPromoList((prev) => prev.filter((p) => p.id !== id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleCampaignSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    if (editingCampaign) fd.append("id", editingCampaign.id);

    try {
      const res = await saveCampaignAction(fd);
      if (res?.error) {
        setError(res.error);
      } else {
        window.location.reload();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteCampaign(id: string) {
    if (!confirm("Are you sure you want to delete this campaign?")) return;
    try {
      const res = await deleteCampaignAction(id);
      if (res?.error) setError(res.error);
      else setCampaignList((prev) => prev.filter((c) => c.id !== id));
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

      {/* Tabs */}
      <div className="flex border-b border-line text-xs font-medium justify-between items-center">
        <div className="flex">
          <button
            onClick={() => setActiveTab("codes")}
            className={`pb-3 px-4 border-b-2 uppercase tracking-wider transition-colors ${
              activeTab === "codes"
                ? "border-black text-black font-semibold"
                : "border-transparent text-muted hover:text-black"
            }`}
          >
            Promo Coupon Codes ({promoList.length})
          </button>
          <button
            onClick={() => setActiveTab("campaigns")}
            className={`pb-3 px-4 border-b-2 uppercase tracking-wider transition-colors ${
              activeTab === "campaigns"
                ? "border-black text-black font-semibold"
                : "border-transparent text-muted hover:text-black"
            }`}
          >
            Automatic Discount Campaigns ({campaignList.length})
          </button>
        </div>

        {activeTab === "codes" ? (
          <button
            onClick={() => {
              setEditingPromo(null);
              setCreatingPromo(!creatingPromo);
            }}
            className="mb-2 px-3 py-1.5 bg-black text-white hover:bg-gold text-xs uppercase tracking-wider font-medium"
          >
            {creatingPromo ? "Cancel" : "+ New Promo Code"}
          </button>
        ) : (
          <button
            onClick={() => {
              setEditingCampaign(null);
              setCreatingCampaign(!creatingCampaign);
            }}
            className="mb-2 px-3 py-1.5 bg-black text-white hover:bg-gold text-xs uppercase tracking-wider font-medium"
          >
            {creatingCampaign ? "Cancel" : "+ New Campaign"}
          </button>
        )}
      </div>

      {/* PROMO CODES SECTION */}
      {activeTab === "codes" && (
        <div className="space-y-6">
          {(creatingPromo || editingPromo) && (
            <form onSubmit={handlePromoSubmit} className="bg-sand/15 border border-line p-5 space-y-4">
              <div className="font-semibold text-xs uppercase tracking-wider text-black">
                {editingPromo ? `Edit Code: ${editingPromo.code}` : "Create Promo Code"}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1 font-mono">
                    Coupon Code *
                  </label>
                  <input
                    type="text"
                    name="code"
                    required
                    defaultValue={editingPromo?.code || ""}
                    placeholder="WINTER20"
                    className="w-full h-9 px-3 border border-line text-xs font-mono uppercase bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Discount Type
                  </label>
                  <select
                    name="type"
                    defaultValue={editingPromo?.type || "percent"}
                    className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (EGP)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Value *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    name="value"
                    required
                    defaultValue={editingPromo?.value || 10}
                    placeholder="e.g. 15 for 15% or 100 EGP"
                    className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Min Order (EGP)
                  </label>
                  <input
                    type="number"
                    name="min_order_value"
                    defaultValue={editingPromo?.min_order_value ?? 0}
                    className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Max Discount Cap (EGP)
                  </label>
                  <input
                    type="number"
                    name="max_discount"
                    defaultValue={editingPromo?.max_discount || ""}
                    placeholder="Optional cap"
                    className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Max Total Uses
                  </label>
                  <input
                    type="number"
                    name="max_total_uses"
                    defaultValue={editingPromo?.max_total_uses || ""}
                    placeholder="Unlimited if empty"
                    className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Uses Per Customer (Phone)
                  </label>
                  <input
                    type="number"
                    name="max_uses_per_customer"
                    defaultValue={editingPromo?.max_uses_per_customer ?? 1}
                    className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 pt-4">
                  <label className="flex items-center gap-2 cursor-pointer text-xs uppercase font-medium">
                    <input
                      type="checkbox"
                      name="is_active"
                      value="true"
                      defaultChecked={editingPromo ? !!editingPromo.is_active : true}
                      className="w-4 h-4 accent-black"
                    />
                    <span>Active</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setEditingPromo(null);
                    setCreatingPromo(false);
                  }}
                  className="px-4 py-2 border border-line text-xs uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-black text-white hover:bg-gold text-xs uppercase font-medium tracking-wider"
                >
                  {loading ? "Saving..." : "Save Code"}
                </button>
              </div>
            </form>
          )}

          {/* Promo Codes Table */}
          <div className="bg-white border border-line overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
                  <th className="py-3 px-4 text-start">Code</th>
                  <th className="py-3 px-4 text-start">Discount</th>
                  <th className="py-3 px-4 text-center">Min Order</th>
                  <th className="py-3 px-4 text-center">Cap</th>
                  <th className="py-3 px-4 text-center">Uses</th>
                  <th className="py-3 px-4 text-end">Discount Given</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {promoList.map((p) => (
                  <tr key={p.id} className="hover:bg-sand/10">
                    <td className="py-3 px-4 font-mono font-bold text-black">{p.code}</td>
                    <td className="py-3 px-4">
                      {p.type === "percent" ? `${p.value}% OFF` : `${p.value} EGP OFF`}
                    </td>
                    <td className="py-3 px-4 text-center font-mono">
                      {p.min_order_value ? `${p.min_order_value} EGP` : "None"}
                    </td>
                    <td className="py-3 px-4 text-center font-mono">
                      {p.max_discount ? `${p.max_discount} EGP` : "No Cap"}
                    </td>
                    <td className="py-3 px-4 text-center font-mono">
                      {p.used_count || 0}
                      {p.max_total_uses ? ` / ${p.max_total_uses}` : " (unlimited)"}
                    </td>
                    <td className="py-3 px-4 text-end font-mono text-emerald-700 font-semibold">
                      {Number(p.performance?.totalDiscount || 0).toLocaleString()} EGP
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-block text-[9px] px-2 py-0.5 font-bold uppercase border ${
                          p.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-stone-100 text-stone-500 border-stone-200"
                        }`}
                      >
                        {p.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setEditingPromo(p);
                            setCreatingPromo(false);
                          }}
                          className="px-2.5 py-1 bg-black text-white hover:bg-gold text-[11px]"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeletePromo(p.id)}
                          className="px-2.5 py-1 border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px]"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CAMPAIGNS SECTION */}
      {activeTab === "campaigns" && (
        <div className="space-y-6">
          {(creatingCampaign || editingCampaign) && (
            <form onSubmit={handleCampaignSubmit} className="bg-sand/15 border border-line p-5 space-y-4">
              <div className="font-semibold text-xs uppercase tracking-wider text-black">
                {editingCampaign ? `Edit Campaign: ${editingCampaign.name}` : "Create Campaign"}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Campaign Name *
                  </label>
                  <input
                    type="text"
                    name="name"
                    required
                    defaultValue={editingCampaign?.name || ""}
                    placeholder="e.g. Flash 10% Storewide"
                    className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Discount Type
                  </label>
                  <select
                    name="type"
                    defaultValue={editingCampaign?.type || "percent"}
                    className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (EGP)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Value *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    name="value"
                    required
                    defaultValue={editingCampaign?.value || 10}
                    className="w-full h-9 px-2 border border-line text-xs font-mono bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                    Applies To
                  </label>
                  <select
                    name="applies_to"
                    defaultValue={editingCampaign?.applies_to || "all"}
                    className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none"
                  >
                    <option value="all">Entire Store (All Products)</option>
                    <option value="category">Specific Category</option>
                    <option value="product">Specific Product</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-4">
                  <label className="flex items-center gap-2 cursor-pointer text-xs uppercase font-medium">
                    <input
                      type="checkbox"
                      name="is_active"
                      value="true"
                      defaultChecked={editingCampaign ? !!editingCampaign.is_active : true}
                      className="w-4 h-4 accent-black"
                    />
                    <span>Active</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCampaign(null);
                    setCreatingCampaign(false);
                  }}
                  className="px-4 py-2 border border-line text-xs uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-black text-white hover:bg-gold text-xs uppercase font-medium tracking-wider"
                >
                  {loading ? "Saving..." : "Save Campaign"}
                </button>
              </div>
            </form>
          )}

          {/* Campaigns Table */}
          <div className="bg-white border border-line overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
                  <th className="py-3 px-4 text-start">Campaign</th>
                  <th className="py-3 px-4 text-start">Scope</th>
                  <th className="py-3 px-4 text-start">Discount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {campaignList.map((c) => (
                  <tr key={c.id} className="hover:bg-sand/10">
                    <td className="py-3 px-4 font-semibold text-black">{c.name}</td>
                    <td className="py-3 px-4 uppercase text-[11px] text-muted">{c.applies_to}</td>
                    <td className="py-3 px-4 font-mono font-medium">
                      {c.type === "percent" ? `${c.value}%` : `${c.value} EGP`}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-block text-[9px] px-2 py-0.5 font-bold uppercase border ${
                          c.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-stone-100 text-stone-500 border-stone-200"
                        }`}
                      >
                        {c.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setEditingCampaign(c);
                            setCreatingCampaign(false);
                          }}
                          className="px-2.5 py-1 bg-black text-white hover:bg-gold text-[11px]"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteCampaign(c.id)}
                          className="px-2.5 py-1 border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px]"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

