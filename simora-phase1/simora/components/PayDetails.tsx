import type { PublicSettings } from "@/lib/settings";
import type { Dict, Lang } from "@/lib/i18n";

export default function PayDetails({
  method,
  s,
  t,
  lang,
}: {
  method: "instapay" | "vodafone_cash";
  s: Pick<PublicSettings, "instapay" | "vodafone">;
  t: Dict;
  lang: Lang;
}) {
  const d = method === "instapay" ? s.instapay : s.vodafone;
  const id = method === "instapay" ? (s.instapay.handle ?? "") : (s.vodafone.number ?? "");
  const extra = (lang === "ar" ? d.instructions_ar : d.instructions_en) || "";
  return (
    <div className="mt-3 p-4 bg-sand text-sm space-y-2">
      <p>{t.payInstructions}</p>
      {id && (
        <div className="font-medium text-base" dir="ltr">
          {id}
        </div>
      )}
      {d.account_name && (
        <div className="text-stone">
          {t.accountName}: {d.account_name}
        </div>
      )}
      {extra && <p className="whitespace-pre-line">{extra}</p>}
    </div>
  );
}
