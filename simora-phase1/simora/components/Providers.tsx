"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { dict, type Dict, type Lang } from "@/lib/i18n";
import { WishlistProvider } from "./WishlistContext";

/* ---------- Language ---------- */
const LangCtx = createContext<{ lang: Lang; t: Dict }>({ lang: "ar", t: dict.ar });
export const useLang = () => useContext(LangCtx);

/* ---------- Cart ---------- */
export type CartItem = {
  variantId: string;
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  size: string | null;
  color: string | null;
  price: number; // display only. The server recomputes prices.
  qty: number;
  max: number;
};

type CartCtx = {
  items: CartItem[];
  ready: boolean;
  count: number;
  subtotal: number;
  add: (i: CartItem) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
};
const CartContext = createContext<CartCtx | null>(null);
export const useCart = () => {
  const c = useContext(CartContext);
  if (!c) throw new Error("CartProvider missing");
  return c;
};

const KEY = "simora_cart_v1";

export default function Providers({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Hydrate from localStorage after mount (avoids SSR/CSR mismatch).
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setItems(JSON.parse(raw));
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {}
  }, [items, ready]);

  const add = useCallback((i: CartItem) => {
    setItems((prev) => {
      const ex = prev.find((p) => p.variantId === i.variantId);
      if (ex) {
        return prev.map((p) =>
          p.variantId === i.variantId ? { ...p, qty: Math.min(p.qty + i.qty, i.max), max: i.max, price: i.price } : p
        );
      }
      return [...prev, { ...i, qty: Math.min(i.qty, i.max) }];
    });
  }, []);
  const setQty = useCallback(
    (id: string, qty: number) =>
      setItems((p) => p.map((x) => (x.variantId === id ? { ...x, qty: Math.max(1, Math.min(qty, x.max)) } : x))),
    []
  );
  const remove = useCallback((id: string) => setItems((p) => p.filter((x) => x.variantId !== id)), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartCtx>(
    () => ({
      items,
      ready,
      count: items.reduce((s, i) => s + i.qty, 0),
      subtotal: items.reduce((s, i) => s + i.qty * i.price, 0),
      add,
      setQty,
      remove,
      clear,
    }),
    [items, ready, add, setQty, remove, clear]
  );

  return (
    <LangCtx.Provider value={{ lang, t: dict[lang] }}>
      <CartContext.Provider value={value}>
        <WishlistProvider>{children}</WishlistProvider>
      </CartContext.Provider>
    </LangCtx.Provider>
  );
}
