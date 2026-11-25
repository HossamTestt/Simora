"use client";

import { useState } from "react";
import { useLang } from "./Providers";

export default function Newsletter() {
  const { t } = useLang();
  const [state, setState] = useState<"idle" | "loading" | "ok" | "err">("idle");
  return (
    <section className="bg-sand">
      <div className="container-x py-16 text-center max-w-xl">
        <h2 className="font-display text-3xl md:text-4xl mb-2">{t.newsletterTitle}</h2>
        <p className="text-stone text-sm mb-6">{t.newsletterSub}</p>
        {state === "ok" ? (
          <p className="text-sm">{t.subscribed}</p>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const email = String(new FormData(e.currentTarget).get("email") || "");
              setState("loading");
              try {
                const r = await fetch("/api/newsletter", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ email }),
                });
                setState(r.ok ? "ok" : "err");
              } catch {
                setState("err");
              }
            }}
          >
            <input name="email" type="email" required dir="ltr" placeholder={t.emailPlaceholder} className="input" />
            <button className="btn btn-dark" disabled={state === "loading"}>
              {t.subscribe}
            </button>
          </form>
        )}
        {state === "err" && <p className="text-sm text-red-700 mt-3">{t.errGeneric}</p>}
      </div>
    </section>
  );
}
