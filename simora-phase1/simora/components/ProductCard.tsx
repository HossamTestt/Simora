import Link from "next/link";
import { avgRating, discountPct, effPrice, images, totalStock, type Product } from "@/lib/catalog";
import { loc, money, type Dict, type Lang } from "@/lib/i18n";

export function Stars({ value, count }: { value: number; count?: number }) {
  if (!value) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-stone">
      <span className="text-gold">★</span>
      {value.toFixed(1)}
      {count ? <span>({count})</span> : null}
    </span>
  );
}

export function Placeholder({ label }: { label: string }) {
  return (
    <div className="w-full h-full grid place-items-center bg-sand text-stone font-display text-4xl select-none">
      {label.slice(0, 1)}
    </div>
  );
}

export default function ProductCard({ p, lang, t }: { p: Product; lang: Lang; t: Dict }) {
  const imgs = images(p);
  const name = loc(p as unknown as Record<string, unknown>, "name", lang);
  const pct = discountPct(p);
  const out = totalStock(p) === 0;
  return (
    <Link href={`/product/${p.slug}`} className="group block">
      <div className="relative aspect-[3/4] overflow-hidden bg-sand">
        {imgs[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgs[0]}
            alt={name}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500 group-hover:opacity-0"
          />
        ) : (
          <Placeholder label={name} />
        )}
        {imgs[1] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgs[1]}
            alt=""
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          />
        )}
        <div className="absolute top-3 start-3 flex flex-col gap-1">
          {pct > 0 && !out && <span className="bg-ink text-ivory text-[11px] px-2 py-1">-{pct}%</span>}
          {out && <span className="bg-white text-ink text-[11px] px-2 py-1">{t.soldOut}</span>}
        </div>
      </div>
      <div className="pt-3 space-y-1">
        <div className="text-sm leading-snug">{name}</div>
        <div className="flex items-center gap-2 text-sm">
          <span className={pct ? "text-gold font-medium" : ""}>{money(effPrice(p), lang)}</span>
          {p.sale_price && <span className="text-stone line-through text-xs">{money(Number(p.price), lang)}</span>}
        </div>
        <Stars value={avgRating(p)} count={p.reviews.length} />
      </div>
    </Link>
  );
}

export function ProductGrid({ products, lang, t }: { products: Product[]; lang: Lang; t: Dict }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-10 md:gap-x-6">
      {products.map((p) => (
        <ProductCard key={p.id} p={p} lang={lang} t={t} />
      ))}
    </div>
  );
}

export function SectionHead({ title, href, t }: { title: string; href?: string; t: Dict }) {
  return (
    <div className="flex items-end justify-between mb-8">
      <h2 className="font-display text-3xl md:text-4xl">{title}</h2>
      {href && (
        <Link href={href} className="text-sm border-b border-ink pb-0.5 hover:text-gold hover:border-gold transition-colors">
          {t.viewAll}
        </Link>
      )}
    </div>
  );
}
