import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { dbPublic } from "@/lib/db";
import { getLang } from "@/lib/lang";
import { getDict, loc, money } from "@/lib/i18n";
import { PRODUCT_SELECT, avgRating, discountPct, effPrice, images, type Product } from "@/lib/catalog";
import { getPublicSettings } from "@/lib/settings";
import { ProductGrid, SectionHead, Stars } from "@/components/ProductCard";
import { SetupNotice } from "@/components/Chrome";
import Gallery from "@/components/Gallery";
import ProductBuy from "@/components/ProductBuy";
import ReviewForm from "@/components/ReviewForm";
import WishlistButton from "@/components/WishlistButton";
import RecentlyViewed from "@/components/RecentlyViewed";
import { getProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const db = dbPublic();
  if (!db) return {};
  const lang = await getLang();
  const { data } = await db.from("products").select("name_ar,name_en").eq("slug", slug).eq("status", "active").maybeSingle();
  return data ? { title: loc(data, "name", lang) } : {};
}

const SIZE_GUIDE = [
  ["S", "88-94", "74-80", "94-100"],
  ["M", "94-100", "80-86", "100-106"],
  ["L", "100-106", "86-92", "106-112"],
  ["XL", "106-112", "92-98", "112-118"],
  ["XXL", "112-118", "98-104", "118-124"],
];

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  const lang = await getLang();
  const t = getDict(lang);
  const db = dbPublic();
  if (!db) return <SetupNotice t={t} />;

  const { data } = await db.from("products").select(PRODUCT_SELECT).eq("slug", slug).eq("status", "active").maybeSingle();
  if (!data) notFound();
  const p = data as unknown as Product;
  const rec = p as unknown as Record<string, unknown>;

  const [settings, related, reviews, allProducts] = await Promise.all([
    getPublicSettings(),
    p.category_id
      ? db.from("products").select(PRODUCT_SELECT).eq("status", "active").eq("category_id", p.category_id).neq("id", p.id).limit(4)
      : Promise.resolve({ data: [] as unknown[] }),
    db.from("reviews").select("customer_name,rating,comment,created_at").eq("product_id", p.id).order("created_at", { ascending: false }).limit(20),
    getProducts(),
  ]);

  const name = loc(rec, "name", lang);
  const imgs = images(p);
  const pct = discountPct(p);

  return (
    <div className="container-x py-10">
      <div className="grid md:grid-cols-2 gap-10 lg:gap-16">
        <Gallery images={imgs} name={name} />
        <div className="space-y-6 md:sticky md:top-28 self-start">
          <div>
            <div className="flex items-start justify-between gap-4">
              <h1 className="font-display text-4xl mb-2">{name}</h1>
              <WishlistButton productId={p.id} className="border border-line rounded-full" />
            </div>
            <Stars value={avgRating(p)} count={p.reviews.length} />
          </div>
          <div className="flex items-baseline gap-3">
            <span className={`text-2xl ${pct ? "text-gold" : ""}`}>{money(effPrice(p), lang)}</span>
            {p.sale_price && (
              <>
                <span className="text-stone line-through">{money(Number(p.price), lang)}</span>
                <span className="bg-ink text-ivory text-xs px-2 py-1">-{pct}%</span>
              </>
            )}
          </div>
          <p className="text-sm leading-relaxed text-stone whitespace-pre-line">{loc(rec, "description", lang)}</p>

          <ProductBuy
            productId={p.id}
            slug={p.slug}
            name={name}
            image={imgs[0] ?? null}
            price={effPrice(p)}
            variants={p.product_variants}
            lowStock={settings.lowStock}
          />

          <details className="border-t border-line pt-4 text-sm">
            <summary className="cursor-pointer font-medium">{t.sizeGuide}</summary>
            <div className="overflow-x-auto mt-3">
              <table className="w-full text-center border border-line" dir="ltr">
                <thead className="bg-sand">
                  <tr>
                    <th className="p-2">{t.size}</th>
                    <th className="p-2">{lang === "ar" ? "الصدر" : "Chest"}</th>
                    <th className="p-2">{lang === "ar" ? "الوسط" : "Waist"}</th>
                    <th className="p-2">{lang === "ar" ? "الأرداف" : "Hips"}</th>
                  </tr>
                </thead>
                <tbody>
                  {SIZE_GUIDE.map((r) => (
                    <tr key={r[0]} className="border-t border-line">
                      {r.map((c) => (
                        <td key={c} className="p-2">
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-stone mt-2">{t.sizeGuideNote}</p>
          </details>
        </div>
      </div>

      <section className="mt-20 grid md:grid-cols-2 gap-12">
        <div>
          <h2 className="font-display text-3xl mb-6">{t.reviews}</h2>
          {(reviews.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-stone">{t.noReviews}</p>
          ) : (
            <div className="space-y-5">
              {reviews.data!.map((r, i) => (
                <div key={i} className="border-b border-line pb-4">
                  <Stars value={r.rating} />
                  {r.comment && <p className="text-sm my-2">{r.comment}</p>}
                  <div className="text-xs text-stone">{r.customer_name}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <ReviewForm productId={p.id} />
      </section>

      {(related.data?.length ?? 0) > 0 && (
        <section className="mt-20">
          <SectionHead title={t.relatedProducts} t={t} />
          <ProductGrid products={related.data as unknown as Product[]} lang={lang} t={t} />
        </section>
      )}

      <RecentlyViewed currentSlug={slug} allProducts={allProducts} />
    </div>
  );
}
