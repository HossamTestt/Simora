"use client";

import Link from "next/link";
import { useWishlist } from "@/components/WishlistContext";
import { useLang } from "@/components/Providers";
import { money } from "@/lib/i18n";
import type { CatalogProduct } from "@/lib/catalog";

export default function WishlistGrid({ allProducts }: { allProducts: CatalogProduct[] }) {
  const { wishlist, toggleWishlist } = useWishlist();
  const { t, lang } = useLang();

  const savedProducts = allProducts.filter((p) => wishlist.includes(p.id) || wishlist.includes(p.slug));

  if (savedProducts.length === 0) {
    return (
      <div className="py-20 text-center space-y-4">
        <div className="w-16 h-16 mx-auto text-stone-300">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </div>
        <p className="text-stone-700 font-medium">{t.wishlist} is empty</p>
        <p className="text-xs text-muted">
          Save your favorite luxury pieces here to revisit or purchase later.
        </p>
        <div>
          <Link href="/shop" className="btn btn-dark inline-block mt-4">
            {t.shopNow}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6">
      {savedProducts.map((p) => {
        const name = lang === "ar" ? p.name_ar : p.name_en;
        const price = p.sale_price ?? p.price;

        return (
          <div key={p.id} className="group relative flex flex-col bg-white border border-line">
            <Link href={`/product/${p.slug}`} className="block relative aspect-[3/4] bg-sand/20 overflow-hidden">
              {p.images[0] ? (
                <img
                  src={p.images[0].url}
                  alt={p.images[0].alt || name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-muted">
                  SIMORA
                </div>
              )}
            </Link>

            <button
              onClick={() => toggleWishlist(p.id)}
              className="absolute top-2 end-2 p-1.5 bg-white/90 hover:bg-white text-rose-700 shadow-sm"
              title="Remove from wishlist"
            >
              ✕
            </button>

            <div className="p-4 flex-1 flex flex-col justify-between">
              <div>
                <Link href={`/product/${p.slug}`} className="font-medium text-xs hover:text-gold block mb-1">
                  {name}
                </Link>
                <div className="text-xs font-semibold text-black">
                  {money(price, lang)}
                  {p.sale_price && (
                    <span className="text-[10px] text-muted line-through ms-2">
                      {money(p.price, lang)}
                    </span>
                  )}
                </div>
              </div>

              <Link
                href={`/product/${p.slug}`}
                className="mt-4 w-full h-8 border border-line flex items-center justify-center text-[10px] uppercase tracking-wider font-semibold hover:bg-black hover:text-white transition-colors"
              >
                {t.buyNow}
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}

