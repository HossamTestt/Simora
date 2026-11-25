import Link from "next/link";
import { getLang } from "@/lib/lang";
import { getDict } from "@/lib/i18n";
import { getPublicSettings } from "@/lib/settings";

export default async function NotFound() {
  const lang = await getLang();
  const t = getDict(lang);
  const settings = await getPublicSettings();

  return (
    <div className="min-h-[70vh] flex items-center justify-center container-x py-20">
      <div className="max-w-md w-full text-center space-y-6">
        <span className="text-xs uppercase tracking-[0.3em] text-gold font-medium">
          Error 404
        </span>
        <h1 className="font-display text-5xl md:text-6xl text-ink tracking-tight">
          {lang === "ar" ? "الصفحة غير موجودة" : "Page Not Found"}
        </h1>
        <p className="text-stone text-sm leading-relaxed">
          {lang === "ar"
            ? `عذراً، لم نتمكن من العثور على الصفحة التي تبحث عنها في ${settings.brand}. ربما تم نقلها أو حذفها.`
            : `We couldn't find the page you are looking for at ${settings.brand}. It might have been moved or removed.`}
        </p>

        <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link href="/" className="btn btn-dark w-full sm:w-auto px-8">
            {lang === "ar" ? "الرئيسية" : "Home"}
          </Link>
          <Link href="/shop" className="btn btn-light w-full sm:w-auto px-8">
            {t.navShop}
          </Link>
        </div>
      </div>
    </div>
  );
}
