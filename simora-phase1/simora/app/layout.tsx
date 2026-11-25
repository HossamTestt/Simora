import type { Metadata } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import { Footer, Header, WhatsAppFab } from "@/components/Chrome";
import { getLang } from "@/lib/lang";
import { getDict } from "@/lib/i18n";
import { getPublicSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getPublicSettings();
  return { title: { default: s.brand, template: `%s | ${s.brand}` }, description: s.brand };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const t = getDict(lang);
  const s = await getPublicSettings();
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;500;600;700&family=Cormorant+Garamond:wght@400;500;600&family=Inter:wght@300;400;500;600&display=swap"
        />
      </head>
      <body className="min-h-screen flex flex-col">
        <Providers lang={lang}>
          <Header s={s} t={t} />
          <main className="flex-1">{children}</main>
          <Footer s={s} t={t} />
          <WhatsAppFab s={s} />
        </Providers>
      </body>
    </html>
  );
}
