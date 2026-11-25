"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLang } from "./Providers";
import { money } from "@/lib/i18n";
import type { CatalogProduct } from "@/lib/catalog";

export default function RecentlyViewed({
  currentSlug,
  allProducts,
}: {
  currentSlug?: string;
  allProducts: CatalogProduct[];
}) {
  const { t, lang } = useLang();
  const [items, setItems] = useState<CatalogProduct[]>([]);

  useEffect(() => {
    try {
      const KEY = "simora_recently_viewed";
      const raw = localStorage.getItem(KEY);
      let list: string[] = raw ? JSON.parse(raw) : [];

      // Add current slug if present
      if (currentSlug) {
        list = [currentSlug, ...list.filter((s) => s !== currentSlug)].slice(0, 8);
        localStorage.setItem(KEY, JSON.stringify(list));
      }

      // Filter products (excluding current one if viewing its page)
      const matches = allProducts.filter(
        (p) => list.includes(p.slug) && (currentSlug ? p.slug !== currentSlug : true)
      );

      setItems(matches.slice(0, 4));
    } catch {
      // ignore
    }
  }, [currentSlug, allProducts]);

  if (items.length === 0) return null;

  return (
    <div className="pt-12 mt-12 border-t border-line space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-2xl tracking-wider">{t.recentlyViewed}</h3>
        <Link href="/shop" className="text-xs text-muted hover:text-black">
          {t.viewAll} ↗
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
        {items.map((p) => {
          const name = lang === "ar" ? p.name_ar : p.name_en;
          const price = p.sale_price ?? p.price;

          return (
            <Link key={p.id} href={`/product/${p.slug}`} className="group block">
              <div className="aspect-[3/4] bg-sand/20 overflow-hidden mb-2">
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
              </div>
              <div className="text-xs font-medium group-hover:text-gold transition-colors truncate">
                {name}
              </div>
              <div className="text-xs font-semibold text-black mt-0.5">
                {money(price, lang)}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

