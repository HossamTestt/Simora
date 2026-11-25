"use client";

import { useState } from "react";
import { updateStoreSettingsAction } from "./actions";

interface SettingsProps {
  brand: string;
  whatsapp: string;
  stockPolicy: string;
  lowStockThreshold: number;
  social: {
    instagram?: string;
    facebook?: string;
    tiktok?: string;
  };
  payments: {
    cod?: boolean;
    instapay?: boolean;
    vodafone_cash?: boolean;
  };
  instapay: {
    handle?: string;
    account_name?: string;
    instructions_ar?: string;
    instructions_en?: string;
  };
  vodafone: {
    number?: string;
    account_name?: string;
    instructions_ar?: string;
    instructions_en?: string;
  };
}

export default function SettingsManager({
  brand,
  whatsapp,
  stockPolicy,
  lowStockThreshold,
  social,
  payments,
  instapay,
  vodafone,
}: SettingsProps) {
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await updateStoreSettingsAction(fd);
      if (res?.error) {
        setMsg({ text: res.error, error: true });
      } else {
        setMsg({ text: "Store settings saved successfully." });
      }
    } catch (err: unknown) {
      setMsg({ text: err instanceof Error ? err.message : "Failed to save", error: true });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-4xl">
      {msg && (
        <div
          className={`p-4 text-xs border ${
            msg.error
              ? "bg-rose-50 border-rose-200 text-rose-700"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Brand & Identity */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-muted border-b border-line pb-2">
          Brand Identity & Contact
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Brand Name *
            </label>
            <input
              type="text"
              name="brand_name"
              required
              defaultValue={brand}
              placeholder="SIMORA"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-semibold"
            />
            <span className="text-[10px] text-muted mt-1 block">
              Centralized brand name — switches SIMORA ↔ J&O across all headers, titles, invoices, and emails
            </span>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              WhatsApp Support Number
            </label>
            <input
              type="text"
              name="whatsapp_number"
              defaultValue={whatsapp}
              placeholder="+201012345678"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-mono"
            />
            <span className="text-[10px] text-muted mt-1 block">
              Powers the storefront floating WhatsApp chat bubble
            </span>
          </div>
        </div>

        {/* Social Media Links */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-line">
          <div>
            <label className="block text-[11px] text-muted mb-1">Instagram URL</label>
            <input
              type="url"
              name="social_instagram"
              defaultValue={social.instagram || ""}
              placeholder="https://instagram.com/simora"
              className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted mb-1">Facebook URL</label>
            <input
              type="url"
              name="social_facebook"
              defaultValue={social.facebook || ""}
              placeholder="https://facebook.com/simora"
              className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted mb-1">TikTok URL</label>
            <input
              type="url"
              name="social_tiktok"
              defaultValue={social.tiktok || ""}
              placeholder="https://tiktok.com/@simora"
              className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Stock Engine Policies */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-muted border-b border-line pb-2">
          Warehouse & Inventory Engine Policies
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Stock Deduction Policy
            </label>
            <select
              name="stock_policy"
              defaultValue={stockPolicy}
              className="w-full h-10 px-3 border border-line text-sm bg-white focus:outline-none"
            >
              <option value="on_confirm">on_confirm (Deduct upon staff confirmation)</option>
              <option value="on_order">on_order (Deduct immediately upon order placement)</option>
            </select>
            <span className="text-[10px] text-muted mt-1 block">
              Enforced idempotently by Postgres database triggers
            </span>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Low Stock Alert Threshold
            </label>
            <input
              type="number"
              min="1"
              name="low_stock_threshold"
              defaultValue={lowStockThreshold}
              className="w-full h-10 px-3 border border-line text-sm font-mono focus:outline-none"
            />
            <span className="text-[10px] text-muted mt-1 block">
              Triggers warning banner in inventory dashboard when SKU units fall below this number
            </span>
          </div>
        </div>
      </div>

      {/* Payment Gateways Toggle */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-muted border-b border-line pb-2">
          Payment Methods & Gateways
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex items-center gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="pm_cod"
              value="true"
              defaultChecked={payments.cod}
              className="w-4 h-4 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Cash on Delivery (COD)</span>
              <span className="text-[10px] text-stone-500">Collect payment upon courier delivery</span>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="pm_instapay"
              value="true"
              defaultChecked={payments.instapay}
              className="w-4 h-4 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">InstaPay (IPN)</span>
              <span className="text-[10px] text-stone-500">Instant bank transfer with proof receipt</span>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="pm_vodafone_cash"
              value="true"
              defaultChecked={payments.vodafone_cash}
              className="w-4 h-4 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Vodafone Cash</span>
              <span className="text-[10px] text-stone-500">Mobile wallet transfer with receipt</span>
            </div>
          </label>

          {/* Stubs clearly marked disabled */}
          <div className="p-3 border border-dashed border-line bg-stone-50 opacity-60">
            <span className="text-xs font-medium text-stone-500 block">Credit Card (Visa / MC)</span>
            <span className="text-[10px] text-stone-400 block mt-0.5">Not integrated / Adapter ready</span>
          </div>

          <div className="p-3 border border-dashed border-line bg-stone-50 opacity-60">
            <span className="text-xs font-medium text-stone-500 block">BNPL (ValU / Sympl)</span>
            <span className="text-[10px] text-stone-400 block mt-0.5">Not integrated / Adapter ready</span>
          </div>

          <div className="p-3 border border-dashed border-line bg-stone-50 opacity-60">
            <span className="text-xs font-medium text-stone-500 block">Bank Installments</span>
            <span className="text-[10px] text-stone-400 block mt-0.5">Not integrated / Adapter ready</span>
          </div>
        </div>

        {/* InstaPay Details */}
        <div className="pt-4 border-t border-line space-y-3">
          <h3 className="text-xs uppercase font-semibold text-black">InstaPay Account Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-muted mb-1">IPA Handle / Username</label>
              <input
                type="text"
                name="instapay_handle"
                defaultValue={instapay.handle || ""}
                placeholder="simora@instapay"
                className="w-full h-9 px-3 border border-line text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted mb-1">Account Holder Full Name</label>
              <input
                type="text"
                name="instapay_account_name"
                defaultValue={instapay.account_name || ""}
                placeholder="Simora Fashion LLC"
                className="w-full h-9 px-3 border border-line text-xs"
              />
            </div>
          </div>
        </div>

        {/* Vodafone Cash Details */}
        <div className="pt-4 border-t border-line space-y-3">
          <h3 className="text-xs uppercase font-semibold text-black">Vodafone Cash Wallet Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-muted mb-1">Wallet Mobile Number</label>
              <input
                type="text"
                name="vodafone_number"
                defaultValue={vodafone.number || ""}
                placeholder="010XXXXXXXX"
                className="w-full h-9 px-3 border border-line text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted mb-1">Wallet Name</label>
              <input
                type="text"
                name="vodafone_account_name"
                defaultValue={vodafone.account_name || ""}
                placeholder="Simora Store Wallet"
                className="w-full h-9 px-3 border border-line text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={loading}
          className="h-11 px-8 bg-black text-white hover:bg-gold text-xs uppercase tracking-widest font-medium transition-colors disabled:opacity-50"
        >
          {loading ? "Saving Settings..." : "Save All Store Settings"}
        </button>
      </div>
    </form>
  );
}

