"use client";

import { useState } from "react";
import { useLang } from "./Providers";

export default function ReviewForm({ productId }: { productId: string }) {
  const { t } = useLang();
  const [rating, setRating] = useState(5);
  const [state, setState] = useState<"idle" | "loading" | "ok" | "err">("idle");
  if (state === "ok") return <p className="text-sm">{t.reviewPending}</p>;
  return (
    <form
      className="space-y-3 max-w-md"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setState("loading");
        try {
          const r = await fetch("/api/reviews", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              product_id: productId,
              customer_name: f.get("name"),
              rating,
              comment: f.get("comment"),
            }),
          });
          setState(r.ok ? "ok" : "err");
        } catch {
          setState("err");
        }
      }}
    >
      <div className="font-medium text-sm">{t.writeReview}</div>
      <input name="name" required minLength={2} maxLength={60} placeholder={t.yourName} className="input" />
      <div className="flex gap-1 text-2xl" aria-label={t.rating}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => setRating(n)} className={n <= rating ? "text-gold" : "text-line"}>
            ★
          </button>
        ))}
      </div>
      <textarea name="comment" maxLength={1000} rows={3} placeholder={t.comment} className="input" />
      <button className="btn btn-dark" disabled={state === "loading"}>
        {t.submitReview}
      </button>
      {state === "err" && <p className="text-sm text-red-700">{t.errGeneric}</p>}
    </form>
  );
}
