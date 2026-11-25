"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart, useLang } from "./Providers";
import { useWishlist } from "./WishlistContext";

export function WishlistNavButton() {
  const { count } = useWishlist();
  const { t } = useLang();
  return (
    <Link
      href="/wishlist"
      aria-label={t.wishlist}
      className="relative flex items-center gap-1 text-sm hover:text-gold transition-colors"
      title={t.wishlist}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
      </svg>
      {count > 0 && (
        <span className="absolute -top-2 -end-2 min-w-4 h-4 px-1 rounded-full bg-gold text-white text-[10px] grid place-items-center">
          {count}
        </span>
      )}
    </Link>
  );
}

export function CartButton() {
  const { count, ready } = useCart();
  const { t } = useLang();
  return (
    <Link href="/cart" aria-label={t.cart} className="relative flex items-center gap-2 text-sm hover:text-gold transition-colors">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M6 7h12l-1 13H7L6 7Z" />
        <path d="M9 7a3 3 0 0 1 6 0" />
      </svg>
      {ready && count > 0 && (
        <span className="absolute -top-2 -end-3 min-w-4 h-4 px-1 rounded-full bg-ink text-ivory text-[10px] grid place-items-center">
          {count}
        </span>
      )}
    </Link>
  );
}

export function LangSwitch() {
  const { lang, t } = useLang();
  const router = useRouter();
  return (
    <button
      className="text-sm hover:text-gold transition-colors"
      onClick={() => {
        document.cookie = `lang=${lang === "ar" ? "en" : "ar"}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
    >
      {t.otherLang}
    </button>
  );
}

export function SearchBox() {
  const { t } = useLang();
  const router = useRouter();
  return (
    <form
      className="hidden md:block"
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get("q") || "").trim();
        router.push(q ? `/shop?q=${encodeURIComponent(q)}` : "/shop");
      }}
    >
      <input
        name="q"
        placeholder={t.searchPlaceholder}
        className="bg-transparent border-b border-line focus:border-ink outline-none text-sm py-1 w-40 focus:w-56 transition-all"
      />
    </form>
  );
}
