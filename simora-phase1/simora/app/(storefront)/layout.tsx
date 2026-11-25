import { Header, Footer, WhatsAppFab } from "@/components/Chrome";
import { getLang } from "@/lib/lang";
import { getDict } from "@/lib/i18n";
import { getPublicSettings } from "@/lib/settings";

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const t = getDict(lang);
  const s = await getPublicSettings();

  return (
    <>
      <Header s={s} t={t} />
      <main className="flex-1">{children}</main>
      <Footer s={s} t={t} />
      <WhatsAppFab s={s} />
    </>
  );
}
