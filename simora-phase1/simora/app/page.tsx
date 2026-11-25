import Link from "next/link";
import { dbPublic } from "@/lib/db";
import { getLang } from "@/lib/lang";
import { fmt, getDict, money } from "@/lib/i18n";
import { PRODUCT_SELECT, type Product } from "@/lib/catalog";
import { ProductGrid, SectionHead, Stars } from "@/components/ProductCard";
import { SetupNotice } from "@/components/Chrome";
import Newsletter from "@/components/Newsletter";

export const dynamic = "force-dynamic";

export default async function Home() {
  const lang = await getLang();
  const t = getDict(lang);
  const db = dbPublic();
  if (!db) return <SetupNotice t={t} />;

  const base = () => db.from("products").select(PRODUCT_SELECT).eq("status", "active");
  const [arrivals, best, offers, zones, reviews] = await Promise.all([
    base().order("created_at", { ascending: false }).limit(8),
    base().eq("is_best_seller", true).limit(4),
    base().not("sale_price", "is", null).limit(4),
    db.from("shipping_zones").select("free_shipping_threshold").eq("is_active", true).not("free_shipping_threshold", "is", null),
    db.from("reviews").select("customer_name,rating,comment").order("created_at", { ascending: false }).limit(3),
  ]);

  const thresholds = (zones.data ?? []).map((z) => Number(z.free_shipping_threshold));
  const freeFrom = thresholds.length ? Math.min(...thresholds) : null;
  const cats = [
    { g: "men", label: t.shopMen },
    { g: "women", label: t.shopWomen },
    { g: "accessories", label: t.shopAccessories },
  ];

  return (
    <>
      {/* Hero */}
      <section className="bg-sand">
        <div className="container-x grid md:grid-cols-2 items-center min-h-[78vh] gap-10 py-16">
          <div className="fade-up">
            <div className="tracked text-gold text-xs mb-5">{t.heroEyebrow}</div>
            <h1 className="font-display text-5xl md:text-7xl leading-[1.05] mb-6">{t.heroTitle}</h1>
            <p className="text-stone max-w-md mb-8">{t.heroSub}</p>
            <div className="flex gap-3">
              <Link href="/shop" className="btn btn-dark">{t.shopNow}</Link>
              <Link href="/shop?g=women" className="btn btn-light">{t.shopWomen}</Link>
            </div>
          </div>
          <div className="relative aspect-[4/5] md:aspect-auto md:h-[66vh] bg-ivory border border-line grid place-items-center">
            <span className="font-display text-[8rem] md:text-[12rem] text-sand leading-none select-none">S</span>
            <div className="absolute inset-4 border border-gold/40 pointer-events-none" />
          </div>
        </div>
      </section>

      {freeFrom && (
        <div className="bg-ink text-ivory text-center text-xs py-3 tracked">
          {fmt(t.freeShippingOver, { amount: money(freeFrom, lang) })}
        </div>
      )}

      {/* Categories */}
      <section className="container-x mt-20 grid grid-cols-1 md:grid-cols-3 gap-4">
        {cats.map((c) => (
          <Link key={c.g} href={`/shop?g=${c.g}`} className="group relative aspect-[4/3] bg-sand overflow-hidden grid place-items-center">
            <span className="font-display text-4xl group-hover:scale-110 transition-transform duration-500">{c.label}</span>
            <span className="absolute bottom-4 text-xs tracked opacity-0 group-hover:opacity-100 transition-opacity">{t.shopNow}</span>
          </Link>
        ))}
      </section>

      {/* Products */}
      {(arrivals.data?.length ?? 0) > 0 && (
        <section className="container-x mt-24">
          <SectionHead title={t.newArrivals} href="/shop?sort=newest" t={t} />
          <ProductGrid products={arrivals.data as unknown as Product[]} lang={lang} t={t} />
        </section>
      )}
      {(best.data?.length ?? 0) > 0 && (
        <section className="container-x mt-24">
          <SectionHead title={t.bestSellers} href="/shop?sort=popular" t={t} />
          <ProductGrid products={best.data as unknown as Product[]} lang={lang} t={t} />
        </section>
      )}
      {(offers.data?.length ?? 0) > 0 && (
        <section className="container-x mt-24">
          <SectionHead title={t.specialOffers} href="/shop" t={t} />
          <ProductGrid products={offers.data as unknown as Product[]} lang={lang} t={t} />
        </section>
      )}

      {/* Real reviews only */}
      {(reviews.data?.length ?? 0) > 0 && (
        <section className="container-x mt-24">
          <SectionHead title={t.customerReviews} t={t} />
          <div className="grid md:grid-cols-3 gap-6">
            {reviews.data!.map((r, i) => (
              <figure key={i} className="border border-line p-6 bg-white">
                <Stars value={r.rating} />
                {r.comment && <blockquote className="my-3 text-sm leading-relaxed">{r.comment}</blockquote>}
                <figcaption className="text-xs text-stone">{r.customer_name}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <div className="mt-24">
        <Newsletter />
      </div>
    </>
  );
}
