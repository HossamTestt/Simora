"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart, useLang } from "./Providers";
import PayDetails from "./PayDetails";
import { fmt, money } from "@/lib/i18n";
import type { PublicSettings } from "@/lib/settings";

export type Zone = {
  id: string;
  governorate_ar: string;
  governorate_en: string;
  fee: number;
  free_shipping_threshold: number | null;
  estimated_days_min: number;
  estimated_days_max: number;
};

type Method = "cod" | "instapay" | "vodafone_cash";

export default function CheckoutForm({
  zones,
  settings,
}: {
  zones: Zone[];
  settings: Pick<PublicSettings, "payments" | "instapay" | "vodafone">;
}) {
  const { t, lang } = useLang();
  const { items, ready, subtotal, clear } = useCart();
  const router = useRouter();

  const methods = (["cod", "instapay", "vodafone_cash"] as Method[]).filter((m) => settings.payments[m]);
  const [method, setMethod] = useState<Method>(methods[0] ?? "cod");
  const [zoneId, setZoneId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Promo Code State
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount: number } | null>(null);
  const [promoError, setPromoError] = useState("");
  const [validatingPromo, setValidatingPromo] = useState(false);

  // Marketing & Abandoned Cart Consent State
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [phoneVal, setPhoneVal] = useState("");
  const [sessionId, setSessionId] = useState("");

  useEffect(() => {
    let sid = localStorage.getItem("simora_checkout_sid");
    if (!sid) {
      sid = "sid_" + Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem("simora_checkout_sid", sid);
    }
    setSessionId(sid);
  }, []);

  // Abandoned cart background capture (only when consent is explicitly checked)
  useEffect(() => {
    if (!marketingConsent || !phoneVal || phoneVal.length < 8 || items.length === 0 || !sessionId) {
      return;
    }
    const timeout = setTimeout(() => {
      fetch("/api/cart/abandoned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          phone: phoneVal,
          cart: items,
          marketing_consent: true,
        }),
      }).catch(() => {});
    }, 1500);

    return () => clearTimeout(timeout);
  }, [marketingConsent, phoneVal, items, sessionId]);

  const zone = zones.find((z) => z.id === zoneId);
  const discountAmount = appliedPromo?.discount || 0;
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);

  const shipping = useMemo(() => {
    if (!zone) return null;
    if (zone.free_shipping_threshold != null && discountedSubtotal >= zone.free_shipping_threshold) {
      return 0;
    }
    return zone.fee;
  }, [zone, discountedSubtotal]);

  const total = discountedSubtotal + (shipping ?? 0);

  if (!ready) return <div className="container-x py-20 text-center text-stone">{t.loading}</div>;
  if (items.length === 0)
    return (
      <div className="container-x py-24 text-center">
        <p className="text-stone mb-6">{t.cartEmpty}</p>
        <Link href="/shop" className="btn btn-dark">{t.continueShopping}</Link>
      </div>
    );

  async function handleApplyPromo(e: React.FormEvent) {
    e.preventDefault();
    if (!promoCodeInput.trim()) return;
    setPromoError("");
    setValidatingPromo(true);

    try {
      const res = await fetch("/api/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: promoCodeInput.trim(),
          phone: phoneVal,
          subtotal,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.valid) {
        setPromoError(data.error || "Invalid promo code");
        setAppliedPromo(null);
      } else {
        setAppliedPromo({
          code: data.code,
          discount: Number(data.discount),
        });
        setPromoError("");
      }
    } catch {
      setPromoError("Failed to validate promo code");
    } finally {
      setValidatingPromo(false);
    }
  }

  function handleRemovePromo() {
    setAppliedPromo(null);
    setPromoCodeInput("");
    setPromoError("");
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const r = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          full_name: f.get("full_name"),
          phone: f.get("phone"),
          alt_phone: f.get("alt_phone") || "",
          zone_id: zoneId,
          city: f.get("city"),
          address: f.get("address"),
          notes: f.get("notes") || "",
          payment_method: method,
          promo_code: appliedPromo?.code || undefined,
          items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(
          data.error === "phone"
            ? t.errPhone
            : data.error === "stock"
            ? t.errStock
            : data.error === "rate"
            ? t.errRate
            : data.error === "required"
            ? t.errRequired
            : t.errGeneric
        );
        setBusy(false);
        return;
      }
      clear();
      router.push(`/order/${data.order_number}/confirmed?t=${data.public_token}`);
    } catch {
      setError(t.errGeneric);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="container-x py-10 grid lg:grid-cols-[1fr_380px] gap-12">
      <div className="space-y-5">
        <h1 className="font-display text-4xl md:text-5xl mb-2">{t.checkout}</h1>
        <div>
          <label className="label">{t.fullName}</label>
          <input name="full_name" required minLength={2} maxLength={100} autoComplete="name" className="input" />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">{t.phone}</label>
            <input
              name="phone"
              required
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              value={phoneVal}
              onChange={(e) => setPhoneVal(e.target.value)}
              placeholder="01012345678"
              className="input"
            />
          </div>
          <div>
            <label className="label">
              {t.altPhone} ({t.optional})
            </label>
            <input name="alt_phone" inputMode="tel" dir="ltr" className="input" />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">{t.governorate}</label>
            <select required value={zoneId} onChange={(e) => setZoneId(e.target.value)} className="input">
              <option value="">{t.selectGovernorate}</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {lang === "ar" ? z.governorate_ar : z.governorate_en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{t.city}</label>
            <input name="city" required minLength={2} maxLength={100} className="input" />
          </div>
        </div>
        <div>
          <label className="label">{t.address}</label>
          <textarea name="address" required minLength={5} maxLength={300} rows={3} autoComplete="street-address" className="input" />
        </div>
        <div>
          <label className="label">
            {t.notes} ({t.optional})
          </label>
          <textarea name="notes" maxLength={500} rows={2} className="input" />
        </div>

        {/* Abandoned Cart Consent Checkbox */}
        <div className="pt-2">
          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-stone-700">
            <input
              type="checkbox"
              checked={marketingConsent}
              onChange={(e) => setMarketingConsent(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-black rounded-none"
            />
            <span>{t.abandonedConsent}</span>
          </label>
        </div>

        <fieldset className="pt-4">
          <legend className="font-medium mb-3">{t.paymentMethod}</legend>
          <div className="space-y-2">
            {methods.map((m) => (
              <label key={m} className={`block border p-4 cursor-pointer ${method === m ? "border-ink bg-white" : "border-line"}`}>
                <div className="flex items-center gap-3">
                  <input type="radio" name="pm" checked={method === m} onChange={() => setMethod(m)} />
                  <span className="text-sm font-medium">{t[m]}</span>
                </div>
                {method === m && m === "cod" && <p className="text-xs text-stone mt-2 ms-7">{t.codDesc}</p>}
                {method === m && m !== "cod" && <PayDetails method={m} s={settings} t={t} lang={lang} />}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <aside className="bg-white border border-line p-6 h-fit space-y-4 text-sm lg:sticky lg:top-28">
        <h2 className="font-medium">{t.orderSummary}</h2>
        <div className="space-y-3 max-h-64 overflow-auto">
          {items.map((i) => (
            <div key={i.variantId} className="flex justify-between gap-3">
              <div>
                <div>{i.name}</div>
                <div className="text-xs text-stone">
                  {[i.size, i.color].filter(Boolean).join(" · ")} × {i.qty}
                </div>
              </div>
              <div>{money(i.price * i.qty, lang)}</div>
            </div>
          ))}
        </div>

        {/* Promo Code Box */}
        <div className="border-t border-line pt-4">
          <div className="text-xs font-medium uppercase tracking-wider text-muted mb-2">
            {t.promoCode}
          </div>
          {appliedPromo ? (
            <div className="flex items-center justify-between p-2.5 bg-emerald-50 border border-emerald-200 text-xs">
              <div>
                <span className="font-mono font-bold text-emerald-800 uppercase">
                  {appliedPromo.code}
                </span>
                <span className="text-[11px] text-emerald-700 block">
                  {t.promoApplied} (-{money(appliedPromo.discount, lang)})
                </span>
              </div>
              <button
                type="button"
                onClick={handleRemovePromo}
                className="text-stone-500 hover:text-black text-xs font-semibold px-2 py-1"
              >
                ✕
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  placeholder="DISCOUNT10"
                  className="flex-1 h-9 px-3 border border-line text-xs uppercase font-mono focus:outline-none focus:border-black"
                />
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  disabled={validatingPromo || !promoCodeInput.trim()}
                  className="px-4 h-9 bg-black text-white hover:bg-gold text-xs uppercase tracking-wider font-medium disabled:opacity-50"
                >
                  {validatingPromo ? "..." : t.applyPromo}
                </button>
              </div>
              {promoError && (
                <p className="text-[11px] text-rose-700">{promoError}</p>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-line pt-3 space-y-2">
          <div className="flex justify-between">
            <span>{t.subtotal}</span>
            <span>{money(subtotal, lang)}</span>
          </div>

          {appliedPromo && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>{t.discount}</span>
              <span>- {money(discountAmount, lang)}</span>
            </div>
          )}

          <div className="flex justify-between">
            <span>{t.shipping}</span>
            <span>{shipping == null ? "—" : shipping === 0 ? t.freeShipping : money(shipping, lang)}</span>
          </div>
          {zone && <p className="text-xs text-stone">{fmt(t.estDelivery, { min: zone.estimated_days_min, max: zone.estimated_days_max })}</p>}
          <div className="flex justify-between font-medium text-base border-t border-line pt-3">
            <span>{t.total}</span>
            <span>{money(total, lang)}</span>
          </div>
        </div>
        {error && <p className="text-red-700 text-sm">{error}</p>}
        <button className="btn btn-dark w-full" disabled={busy || !zoneId}>
          {busy ? t.placing : t.placeOrder}
        </button>
      </aside>
    </form>
  );
}
