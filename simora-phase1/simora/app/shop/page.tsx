import Link from "next/link";
import { dbPublic } from "@/lib/db";
import { getLang } from "@/lib/lang";
import { getDict, loc } from "@/lib/i18n";
import { PRODUCT_SELECT, effPrice, totalStock, type Product } from "@/lib/catalog";
import { ProductGrid } from "@/components/ProductCard";
import { SetupNotice } from "@/components/Chrome";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Shop({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = getDict(lang);
  const db = dbPublic();
  if (!db) return <SetupNotice t={t} />;

  const q = one(sp.q).replace(/[%,()*\\]/g, " ").trim().slice(0, 60);
  const g = one(sp.g);
  const cat = one(sp.cat);
  const size = one(sp.size);
  const color = one(sp.color);
  const sort = one(sp.sort) || "newest";
  const min = Number(one(sp.min)) || 0;
  const max = Number(one(sp.max)) || 0;
  const stockOnly = one(sp.stock) === "1";

  const { data: cats } = await db.from("categories").select("id,slug,name_ar,name_en,gender").eq("is_active", true).order("sort_order");
  const catList = (cats ?? []) as { id: string; slug: string; name_ar: string; name_en: string; gender: string | null }[];

  let query = db.from("products").select(PRODUCT_SELECT).eq("status", "active").limit(300);
  if (q) query = query.or(`name_ar.ilike.%${q}%,name_en.ilike.%${q}%`);
  const catIds = cat
    ? catList.filter((c) => c.slug === cat).map((c) => c.id)
    : g
      ? catList.filter((c) => c.gender === g || c.gender === "unisex").map((c) => c.id)
      : null;
  if (catIds) query = query.in("category_id", catIds.length ? catIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data } = await query;
  let list = (data ?? []) as unknown as Product[];

  // facets from the (category/search-filtered) set
  const sizes = [...new Set(list.flatMap((p) => p.product_variants.map((v) => v.size).filter(Boolean)))] as string[];
  const colors = [...new Set(list.flatMap((p) => p.product_variants.map((v) => v.color).filter(Boolean)))] as string[];

  list = list.filter((p) => {
    const price = effPrice(p);
    if (min && price < min) return false;
    if (max && price > max) return false;
    if (stockOnly && totalStock(p) === 0) return false;
    if (size && !p.product_variants.some((v) => v.size === size && v.stock > 0)) return false;
    if (color && !p.product_variants.some((v) => v.color === color && v.stock > 0)) return false;
    return true;
  });
  list.sort((a, b) =>
    sort === "popular"
      ? b.sales_count - a.sales_count
      : sort === "price_asc"
        ? effPrice(a) - effPrice(b)
        : sort === "price_desc"
          ? effPrice(b) - effPrice(a)
          : +new Date(b.created_at) - +new Date(a.created_at)
  );

  const visibleCats = g ? catList.filter((c) => c.gender === g || c.gender === "unisex") : catList;

  return (
    <div className="container-x py-10">
      <h1 className="font-display text-4xl md:text-5xl mb-8">
        {g === "men" ? t.navMen : g === "women" ? t.navWomen : g === "accessories" ? t.navAccessories : t.navShop}
      </h1>

      <div className="flex flex-wrap gap-2 mb-8 text-sm">
        <Link href={g ? `/shop?g=${g}` : "/shop"} className={`px-4 py-1.5 border ${!cat ? "bg-ink text-ivory border-ink" : "border-line"}`}>
          {t.all}
        </Link>
        {visibleCats.map((c) => (
          <Link
            key={c.id}
            href={`/shop?${g ? `g=${g}&` : ""}cat=${c.slug}`}
            className={`px-4 py-1.5 border ${cat === c.slug ? "bg-ink text-ivory border-ink" : "border-line hover:border-ink"}`}
          >
            {loc(c as unknown as Record<string, unknown>, "name", lang)}
          </Link>
        ))}
      </div>

      <div className="grid lg:grid-cols-[240px_1fr] gap-10">
        <form className="space-y-5 text-sm lg:sticky lg:top-28 self-start" method="get">
          {g && <input type="hidden" name="g" value={g} />}
          {cat && <input type="hidden" name="cat" value={cat} />}
          <div>
            <label className="label">{t.searchPlaceholder}</label>
            <input name="q" defaultValue={q} className="input" />
          </div>
          <div>
            <label className="label">{t.sortBy}</label>
            <select name="sort" defaultValue={sort} className="input">
              <option value="newest">{t.sortNewest}</option>
              <option value="popular">{t.sortPopular}</option>
              <option value="price_asc">{t.sortPriceAsc}</option>
              <option value="price_desc">{t.sortPriceDesc}</option>
            </select>
          </div>
          <div>
            <label className="label">{t.price}</label>
            <div className="flex gap-2">
              <input name="min" type="number" min={0} defaultValue={min || ""} placeholder={t.min} className="input" />
              <input name="max" type="number" min={0} defaultValue={max || ""} placeholder={t.max} className="input" />
            </div>
          </div>
          {sizes.length > 0 && (
            <div>
              <label className="label">{t.size}</label>
              <select name="size" defaultValue={size} className="input">
                <option value="">{t.all}</option>
                {sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          )}
          {colors.length > 0 && (
            <div>
              <label className="label">{t.color}</label>
              <select name="color" defaultValue={color} className="input">
                <option value="">{t.all}</option>
                {colors.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="stock" value="1" defaultChecked={stockOnly} />
            {t.inStockOnly}
          </label>
          <div className="flex gap-2">
            <button className="btn btn-dark flex-1">{t.apply}</button>
            <Link href="/shop" className="btn btn-light">{t.reset}</Link>
          </div>
        </form>

        <div>
          {list.length === 0 ? (
            <p className="text-stone py-20 text-center">{t.noProducts}</p>
          ) : (
            <ProductGrid products={list} lang={lang} t={t} />
          )}
        </div>
      </div>
    </div>
  );
}
