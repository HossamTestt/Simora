"use client";

import { useState } from "react";
import { useLang } from "@/components/Providers";
import { money } from "@/lib/i18n";

type Result = {
  order_number: number;
  status: string;
  payment_status: string;
  total: number;
  delivery_company: string | null;
  tracking_number: string | null;
  order_items: { name_snapshot: string; size: string | null; color: string | null; quantity: number }[];
};

export default function TrackPage() {
  const { t, lang } = useLang();
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="container-x py-14 max-w-xl">
      <h1 className="font-display text-4xl mb-2">{t.trackTitle}</h1>
      <p className="text-stone text-sm mb-8">{t.trackSub}</p>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setError("");
          setRes(null);
          const r = await fetch("/api/track", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ order_number: f.get("order_number"), phone: f.get("phone") }),
          }).catch(() => null);
          setBusy(false);
          if (r?.ok) return setRes(await r.json());
          setError(r?.status === 429 ? t.errRate : r?.status === 404 ? t.errNotFound : t.errGeneric);
        }}
      >
        <div>
          <label className="label">{t.orderNumber}</label>
          <input name="order_number" required inputMode="numeric" dir="ltr" placeholder="1001" className="input" />
        </div>
        <div>
          <label className="label">{t.phone}</label>
          <input name="phone" required inputMode="tel" dir="ltr" className="input" />
        </div>
        <button className="btn btn-dark w-full" disabled={busy}>{t.trackBtn}</button>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </form>

      {res && (
        <div className="mt-10 bg-white border border-line p-6 text-sm space-y-3">
          <div className="text-lg font-medium">#{res.order_number}</div>
          <div>{t.orderStatus}: <b>{t.statuses[res.status] ?? res.status}</b></div>
          <div>{t.paymentStatus}: <b>{t.payStatuses[res.payment_status] ?? res.payment_status}</b></div>
          {res.delivery_company && <div>{t.deliveryCompany}: {res.delivery_company}</div>}
          {res.tracking_number && <div dir="ltr" className="text-start">{t.trackingNumber}: {res.tracking_number}</div>}
          <div className="border-t border-line pt-3 space-y-1">
            {res.order_items.map((i, k) => (
              <div key={k} className="flex justify-between">
                <span>{i.name_snapshot} <span className="text-stone text-xs">{[i.size, i.color].filter(Boolean).join(" · ")}</span></span>
                <span>× {i.quantity}</span>
              </div>
            ))}
          </div>
          <div className="font-medium border-t border-line pt-3">{t.total}: {money(Number(res.total), lang)}</div>
        </div>
      )}
    </div>
  );
}
