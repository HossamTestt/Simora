import Link from "next/link";
import type { PublicSettings } from "@/lib/settings";
import type { Dict } from "@/lib/i18n";
import { CartButton, LangSwitch, SearchBox, WishlistNavButton } from "./HeaderBits";

export function Logo({ brand, className = "" }: { brand: string; className?: string }) {
  // Wordmark placeholder. Swap for an <img src="/logo.svg"> when the logo is ready.
  return (
    <Link href="/" className={`font-display text-2xl md:text-3xl tracking-[0.3em] ${className}`}>
      {brand}
    </Link>
  );
}

export function Header({ s, t }: { s: PublicSettings; t: Dict }) {
  const links = [
    { href: "/shop", label: t.navShop },
    { href: "/shop?g=men", label: t.navMen },
    { href: "/shop?g=women", label: t.navWomen },
    { href: "/shop?g=accessories", label: t.navAccessories },
  ];
  return (
    <header className="sticky top-0 z-40 bg-ivory/90 backdrop-blur border-b border-line">
      <div className="container-x h-16 md:h-20 flex items-center justify-between gap-6">
        <details className="md:hidden relative">
          <summary className="list-none cursor-pointer p-1" aria-label="menu">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </summary>
          <nav className="absolute top-10 start-0 w-56 bg-ivory border border-line p-4 flex flex-col gap-3 text-sm shadow-lg">
            {links.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.label}
              </Link>
            ))}
            <Link href="/track">{t.navTrack}</Link>
          </nav>
        </details>
        <nav className="hidden md:flex items-center gap-8 text-sm tracked">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-gold transition-colors">
              {l.label}
            </Link>
          ))}
        </nav>
        <Logo brand={s.brand} />
        <div className="flex items-center gap-5">
          <SearchBox />
          <Link href="/track" className="hidden md:block text-sm hover:text-gold transition-colors">
            {t.navTrack}
          </Link>
          <WishlistNavButton />
          <Link href="/account" className="text-sm hover:text-gold transition-colors" title="My Account">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </Link>
          <LangSwitch />
          <CartButton />
        </div>
      </div>
    </header>
  );
}

export function Footer({ s, t }: { s: PublicSettings; t: Dict }) {
  const socials = Object.entries(s.social).filter(([, v]) => v) as [string, string][];
  return (
    <footer className="mt-24 bg-ink text-ivory">
      <div className="container-x py-14 grid gap-10 md:grid-cols-3">
        <div>
          <div className="font-display text-3xl tracking-[0.3em]">{s.brand}</div>
        </div>
        <div className="text-sm space-y-2">
          <div className="tracked text-gold mb-3">{t.footerShop}</div>
          <Link className="block hover:text-gold" href="/shop?g=men">{t.navMen}</Link>
          <Link className="block hover:text-gold" href="/shop?g=women">{t.navWomen}</Link>
          <Link className="block hover:text-gold" href="/shop?g=accessories">{t.navAccessories}</Link>
          <Link className="block hover:text-gold" href="/track">{t.navTrack}</Link>
        </div>
        <div className="text-sm space-y-2">
          <div className="tracked text-gold mb-3">{t.footerContact}</div>
          {s.whatsapp && (
            <a className="block hover:text-gold" href={`https://wa.me/${s.whatsapp}`} target="_blank" rel="noopener noreferrer" dir="ltr">
              WhatsApp +{s.whatsapp}
            </a>
          )}
          {socials.length > 0 && (
            <div className="pt-4">
              <div className="tracked text-gold mb-3">{t.footerFollow}</div>
              <div className="flex gap-4 capitalize">
                {socials.map(([k, v]) => (
                  <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="hover:text-gold">
                    {k}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-white/50">
        © {new Date().getFullYear()} {s.brand}
      </div>
    </footer>
  );
}

export function WhatsAppFab({ s }: { s: PublicSettings }) {
  if (!s.whatsapp) return null;
  return (
    <a
      href={`https://wa.me/${s.whatsapp}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp"
      className="fixed bottom-5 end-5 z-40 w-12 h-12 rounded-full bg-[#25D366] text-white grid place-items-center shadow-lg hover:scale-105 transition-transform"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.8-.1 1.4Z" />
      </svg>
    </a>
  );
}

export function SetupNotice({ t }: { t: Dict }) {
  return (
    <div className="container-x py-24 text-center">
      <h1 className="font-display text-3xl mb-3">{t.setupTitle}</h1>
      <p className="text-stone">{t.setupBody}</p>
    </div>
  );
}
