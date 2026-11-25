"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart, useLang } from "./Providers";
import { fmt } from "@/lib/i18n";
import type { Variant } from "@/lib/catalog";

type Props = {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  price: number;
  variants: Variant[];
  lowStock: number;
};

export default function ProductBuy({ productId, slug, name, image, price, variants, lowStock }: Props) {
  const { t } = useLang();
  const { add } = useCart();
  const router = useRouter();

  const sizes = useMemo(() => [...new Set(variants.map((v) => v.size).filter(Boolean))] as string[], [variants]);
  const colors = useMemo(
    () => [...new Map(variants.filter((v) => v.color).map((v) => [v.color!, v.color_hex])).entries()],
    [variants]
  );
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0] : null);
  const [color, setColor] = useState<string | null>(colors.length === 1 ? colors[0][0] : null);
  const [qty, setQty] = useState(1);
  const [flash, setFlash] = useState(false);

  const variant = variants.find(
    (v) => (sizes.length === 0 || v.size === size) && (colors.length === 0 || v.color === color)
  );
  const ready = sizes.length + colors.length === 0 ? variants[0] : variant;
  const stock = ready?.stock ?? 0;
  const sel = !!(ready && (sizes.length === 0 || size) && (colors.length === 0 || color));

  const sizeOk = (s: string) => variants.some((v) => v.size === s && v.stock > 0 && (!color || v.color === color));
  const colorOk = (c: string) => variants.some((v) => v.color === c && v.stock > 0 && (!size || v.size === size));

  function addToCart() {
    if (!ready || !sel || stock < 1) return false;
    add({
      variantId: ready.id,
      productId,
      slug,
      name,
      image,
      size: ready.size,
      color: ready.color,
      price,
      qty,
      max: stock,
    });
    return true;
  }

  return (
    <div className="space-y-6">
      {sizes.length > 0 && (
        <div>
          <div className="label">{t.size}</div>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSize(s)}
                className={`min-w-12 px-4 py-2 border text-sm transition-colors ${
                  size === s ? "bg-ink text-ivory border-ink" : "border-line hover:border-ink"
                } ${sizeOk(s) ? "" : "opacity-40 line-through"}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      {colors.length > 0 && (
        <div>
          <div className="label">
            {t.color}
            {color ? `: ${color}` : ""}
          </div>
          <div className="flex flex-wrap gap-2">
            {colors.map(([c, hex]) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => setColor(c)}
                className={`px-3 py-2 border text-sm flex items-center gap-2 transition-colors ${
                  color === c ? "border-ink" : "border-line hover:border-ink"
                } ${colorOk(c) ? "" : "opacity-40 line-through"}`}
              >
                {hex && <span className="w-4 h-4 rounded-full border border-line" style={{ background: hex }} />}
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="text-sm">
        {!sel ? (
          <span className="text-stone">{t.selectOptions}</span>
        ) : stock < 1 ? (
          <span className="text-red-700">{t.soldOut}</span>
        ) : stock <= lowStock ? (
          <span className="text-gold">{fmt(t.onlyLeft, { n: stock })}</span>
        ) : (
          <span className="text-green-800">{t.inStock}</span>
        )}
      </div>

      <div>
        <div className="label">{t.quantity}</div>
        <div className="inline-flex items-center border border-line">
          <button type="button" className="w-10 h-10" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
          <span className="w-10 text-center text-sm">{qty}</span>
          <button type="button" className="w-10 h-10" onClick={() => setQty((q) => Math.min(Math.max(stock, 1), q + 1))}>+</button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          className="btn btn-dark flex-1"
          disabled={!sel || stock < 1}
          onClick={() => {
            if (addToCart()) {
              setFlash(true);
              setTimeout(() => setFlash(false), 1800);
            }
          }}
        >
          {flash ? t.added : t.addToCart}
        </button>
        <button
          className="btn btn-light flex-1"
          disabled={!sel || stock < 1}
          onClick={() => {
            if (addToCart()) router.push("/checkout");
          }}
        >
          {t.buyNow}
        </button>
      </div>
    </div>
  );
}
