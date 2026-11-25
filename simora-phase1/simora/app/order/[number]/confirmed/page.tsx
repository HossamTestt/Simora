import Link from "next/link";
import { notFound } from "next/navigation";
import { dbAdmin } from "@/lib/db";
import { getLang } from "@/lib/lang";
import { getDict, money } from "@/lib/i18n";
import { getPublicSettings } from "@/lib/settings";
import PayDetails from "@/components/PayDetails";
import ProofForm from "@/components/ProofForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Order confirmed", robots: { index: false } };

export default async function Confirmed({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { number } = await params;
  const { t: token } = await searchParams;
  const lang = await getLang();
  const t = getDict(lang);
  const db = dbAdmin();
  const n = Number(number);
  if (!db || !Number.isInteger(n) || !token || !/^[0-9a-f-]{36}$/i.test(token)) notFound();

  const { data: o } = await db
    .from("orders")
    .select("order_number,status,payment_method,payment_status,subtotal,discount,shipping_fee,total,order_items(name_snapshot,size,color,quantity,unit_price)")
    .eq("order_number", n)
    .eq("public_token", token)
    .maybeSingle();
  if (!o) notFound();

  const s = await getPublicSettings();
  const needsProof = o.payment_method !== "cod" && ["unpaid", "pending_verification"].includes(o.payment_status);

  return (
    <div className="container-x py-14 max-w-2xl">
      <div className="text-center mb-10">
        <div className="w-14 h-14 mx-auto rounded-full bg-ink text-ivory grid place-items-center text-2xl mb-5">✓</div>
        <h1 className="font-display text-4xl mb-2">{t.orderPlaced}</h1>
        <p className="text-stone text-sm">{t.thanks}</p>
        <p className="mt-4 text-lg">
          {t.orderNumber}: <span className="font-medium">#{o.order_number}</span>
        </p>
      </div>

      {needsProof && o.payment_method !== "cod" && (
        <div className="bg-white border border-line p-6 mb-6 space-y-4">
          <PayDetails method={o.payment_method as "instapay" | "vodafone_cash"} s={s} t={t} lang={lang} />
          <div className="text-sm">
            {t.total}: <b>{money(Number(o.total), lang)}</b>
          </div>
          <ProofForm orderNumber={o.order_number} token={token} alreadySent={o.payment_status === "pending_verification"} />
        </div>
      )}

      <div className="bg-white border border-line p-6 text-sm space-y-3">
        {(o.order_items as { name_snapshot: string; size: string | null; color: string | null; quantity: number; unit_price: number }[]).map((i, k) => (
          <div key={k} className="flex justify-between">
            <span>
              {i.name_snapshot} <span className="text-stone text-xs">{[i.size, i.color].filter(Boolean).join(" · ")} × {i.quantity}</span>
            </span>
            <span>{money(Number(i.unit_price) * i.quantity, lang)}</span>
          </div>
        ))}
        <div className="border-t border-line pt-3 space-y-1">
          <div className="flex justify-between"><span>{t.subtotal}</span><span>{money(Number(o.subtotal), lang)}</span></div>
          <div className="flex justify-between"><span>{t.shipping}</span><span>{Number(o.shipping_fee) === 0 ? t.freeShipping : money(Number(o.shipping_fee), lang)}</span></div>
          <div className="flex justify-between font-medium text-base"><span>{t.total}</span><span>{money(Number(o.total), lang)}</span></div>
        </div>
        <div className="text-xs text-stone pt-2">
          {t.orderStatus}: {t.statuses[o.status]} · {t.paymentStatus}: {t.payStatuses[o.payment_status]}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 justify-center mt-8">
        <Link href="/track" className="btn btn-light">{t.navTrack}</Link>
        <Link href="/shop" className="btn btn-dark">{t.continueShopping}</Link>
        {s.whatsapp && (
          <a href={`https://wa.me/${s.whatsapp}?text=${encodeURIComponent(`#${o.order_number}`)}`} target="_blank" rel="noopener noreferrer" className="btn btn-light">
            {t.whatsappUs}
          </a>
        )}
      </div>
    </div>
  );
}
