"use client";

import { useState } from "react";
import { updateStoreSettingsAction } from "./actions";
import type { EnabledModules } from "@/lib/settings";
import type { BrandTheme } from "@/lib/brand-theme";
import BrandThemeFields from "./BrandThemeFields";

interface SettingsProps {
  brand: string;
  receiptHeader?: string;
  receiptFooter?: string;
  returnPolicy?: string;
  paperWidth?: number;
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
  modules?: EnabledModules;
  brandTheme: BrandTheme;
}

export default function SettingsManager({
  brand,
  receiptHeader = "",
  receiptFooter = "شكراً لتسوقكم معنا",
  returnPolicy = "الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة",
  paperWidth = 80,
  whatsapp,
  stockPolicy,
  lowStockThreshold,
  social,
  payments,
  instapay,
  vodafone,
  modules = { storefront: true, pos: true, shipping: true, promotions: true, reviews: true },
  brandTheme,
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

      <BrandThemeFields initial={brandTheme} />

      {/* Enabled Modules & White-Label Configuration */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-muted border-b border-line pb-2">
          System Modules & White-Label Feature Toggles
        </h2>
        <p className="text-xs text-muted">
          Enable or disable specific features per shop instance. When a module is turned off, its navigation links,
          pages, and customer-facing interfaces are hidden automatically.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          <label className="flex items-start gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="module_storefront"
              value="true"
              defaultChecked={modules.storefront}
              className="w-4 h-4 mt-0.5 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Customer Storefront</span>
              <span className="text-[10px] text-stone-500">Public e-commerce catalog, cart, and online orders</span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="module_pos"
              value="true"
              defaultChecked={modules.pos}
              className="w-4 h-4 mt-0.5 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Offline POS & Retail</span>
              <span className="text-[10px] text-stone-500">Physical shop cashier, barcode scanning, and thermal receipts</span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="module_shipping"
              value="true"
              defaultChecked={modules.shipping}
              className="w-4 h-4 mt-0.5 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Shipping & Delivery Rates</span>
              <span className="text-[10px] text-stone-500">Governorate delivery rates and tracking numbers</span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="module_promotions"
              value="true"
              defaultChecked={modules.promotions}
              className="w-4 h-4 mt-0.5 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Promotions & Coupons</span>
              <span className="text-[10px] text-stone-500">Discount codes and scheduled promotional campaigns</span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 border border-line bg-sand/10 cursor-pointer">
            <input
              type="checkbox"
              name="module_reviews"
              value="true"
              defaultChecked={modules.reviews}
              className="w-4 h-4 mt-0.5 accent-black"
            />
            <div>
              <span className="text-xs font-semibold block">Customer Reviews</span>
              <span className="text-[10px] text-stone-500">Public rating moderation and review display</span>
            </div>
          </label>
        </div>
      </div>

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
              Receipt Header Note (ترويسة الفاتورة)
            </label>
            <input
              type="text"
              name="receipt_header"
              defaultValue={receiptHeader}
              placeholder="أهلاً بكم في فرعنا"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Receipt Footer Note (أسفل الفاتورة)
            </label>
            <input
              type="text"
              name="receipt_footer"
              defaultValue={receiptFooter}
              placeholder="شكراً لزيارتكم"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Return & Exchange Policy (سياسة الاستبدال)
            </label>
            <input
              type="text"
              name="return_policy"
              defaultValue={returnPolicy}
              placeholder="الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Printer Paper Width (عرض ورق الطابعة)
            </label>
            <select
              name="paper_width"
              defaultValue={paperWidth}
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black bg-white"
            >
              <option value="80">80 mm (Standard Thermal)</option>
              <option value="58">58 mm (Compact Thermal)</option>
            </select>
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

      {/* Warehouse & Stock Policies */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-muted border-b border-line pb-2">
          Warehouse & Inventory Policy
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
              <option value="on_confirm">On Order Confirmation (Staff Confirms Order)</option>
              <option value="on_order">On Placement (Immediately at Checkout)</option>
            </select>
            <span className="text-[10px] text-muted mt-1 block">
              on_confirm is strongly recommended for Egyptian COD to prevent hold-ups on unconfirmed orders
            </span>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Low Stock Alert Threshold
            </label>
            <input
              type="number"
              name="low_stock_threshold"
              min="1"
              max="500"
              defaultValue={lowStockThreshold}
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none"
            />
            <span className="text-[10px] text-muted mt-1 block">
              Triggers visual low-stock warning indicators across catalog and admin inventory screens
            </span>
          </div>
        </div>
      </div>

      {/* Payment Gateways & Accounts */}
      <div className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-xs uppercase tracking-wider font-semibold text-muted border-b border-line pb-2">
          Payment Methods & Electronic Accounts
        </h2>

        {/* Enabled Methods Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <span className="text-[10px] text-stone-500">Pay cash upon delivery</span>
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
          className="h-11 px-8 bg-black text-white hover:bg-gold text-xs uppercase tracking-widest font-medium transition-colors disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Saving Settings..." : "Save All Store Settings"}
        </button>
      </div>
    </form>
  );
}
