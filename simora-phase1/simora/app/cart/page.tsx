"use client";

import Link from "next/link";
import { useCart, useLang } from "@/components/Providers";
import { money } from "@/lib/i18n";
import { Placeholder } from "@/components/ProductCard";

export default function CartPage() {
  const { items, ready, subtotal, setQty, remove } = useCart();
  const { t, lang } = useLang();

  if (!ready) return <div className="container-x py-20 text-center text-stone">{t.loading}</div>;

  if (items.length === 0)
    return (
      <div className="container-x py-24 text-center">
        <h1 className="font-display text-4xl mb-3">{t.cartTitle}</h1>
        <p className="text-stone mb-8">{t.cartEmpty}</p>
        <Link href="/shop" className="btn btn-dark">{t.continueShopping}</Link>
      </div>
    );

  return (
    <div className="container-x py-10">
      <h1 className="font-display text-4xl md:text-5xl mb-8">{t.cartTitle}</h1>
      <div className="grid lg:grid-cols-[1fr_360px] gap-12">
        <div className="divide-y divide-line border-y border-line">
          {items.map((i) => (
            <div key={i.variantId} className="flex gap-4 py-5">
              <Link href={`/product/${i.slug}`} className="w-24 shrink-0 aspect-[3/4] bg-sand overflow-hidden">
                {i.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={i.image} alt={i.name} className="w-full h-full object-cover" />
                ) : (
                  <Placeholder label={i.name} />
                )}
              </Link>
              <div className="flex-1 flex flex-col justify-between text-sm">
                <div>
                  <Link href={`/product/${i.slug}`} className="font-medium">{i.name}</Link>
                  <div className="text-stone text-xs mt-1">{[i.size, i.color].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center border border-line">
                    <button className="w-8 h-8" onClick={() => setQty(i.variantId, i.qty - 1)}>−</button>
                    <span className="w-8 text-center">{i.qty}</span>
                    <button className="w-8 h-8" onClick={() => setQty(i.variantId, i.qty + 1)} disabled={i.qty >= i.max}>+</button>
                  </div>
                  <button className="text-xs text-stone underline" onClick={() => remove(i.variantId)}>{t.remove}</button>
                </div>
              </div>
              <div className="text-sm">{money(i.price * i.qty, lang)}</div>
            </div>
          ))}
        </div>
        <aside className="bg-white border border-line p-6 h-fit space-y-4 text-sm">
          <div className="flex justify-between">
            <span>{t.subtotal}</span>
            <span>{money(subtotal, lang)}</span>
          </div>
          <p className="text-xs text-stone">{t.shippingAtCheckout}</p>
          <Link href="/checkout" className="btn btn-dark w-full">{t.checkout}</Link>
          <Link href="/shop" className="block text-center text-xs underline text-stone">{t.continueShopping}</Link>
        </aside>
      </div>
    </div>
  );
}
