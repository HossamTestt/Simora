"use client";

import { useState } from "react";
import { useLang } from "./Providers";

export default function ProofForm({ orderNumber, token, alreadySent }: { orderNumber: number; token: string; alreadySent: boolean }) {
  const { t } = useLang();
  const [state, setState] = useState<"idle" | "loading" | "ok">(alreadySent ? "ok" : "idle");
  const [error, setError] = useState("");

  if (state === "ok") return <p className="text-sm bg-sand p-4">{t.proofSent}</p>;

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const f = new FormData(e.currentTarget);
        f.set("order_number", String(orderNumber));
        f.set("token", token);
        setState("loading");
        const r = await fetch("/api/orders/proof", { method: "POST", body: f }).catch(() => null);
        if (r?.ok) return setState("ok");
        const d = await r?.json().catch(() => ({}));
        setError(d?.error === "proof" ? t.proofNeeded : t.errGeneric);
        setState("idle");
      }}
    >
      <div className="font-medium">{t.sendProof}</div>
      <p className="text-xs text-stone">{t.sendProofNote}</p>
      <div>
        <label className="label">{t.paymentRef}</label>
        <input name="reference" maxLength={100} dir="ltr" className="input" />
      </div>
      <div>
        <label className="label">{t.uploadScreenshot}</label>
        <input name="file" type="file" accept="image/jpeg,image/png,image/webp" className="input" />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn btn-dark" disabled={state === "loading"}>
        {t.submitProof}
      </button>
    </form>
  );
}
