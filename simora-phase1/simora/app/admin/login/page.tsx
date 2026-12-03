import { getPublicSettings } from "@/lib/settings";
import LoginForm from "./LoginForm";
import { getStaffSession } from "@/lib/auth/staff";
import { getLang } from "@/lib/lang";
import { redirect } from "next/navigation";
import Brand911Logo from "@/components/Brand911Logo";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getStaffSession();
  const params = await searchParams;
  const next = params.next || "/admin";

  if (session) {
    redirect(next);
  }

  const s = await getPublicSettings();
  const lang = await getLang();
  const isAr = lang === "ar";

  return (
    <div className="min-h-screen bg-sand/30 flex items-center justify-center p-4" dir={isAr ? "rtl" : "ltr"}>
      <div className="w-full max-w-md bg-white border border-line p-8 md:p-10 shadow-sm">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <Brand911Logo variant="horizontal" theme="light" showDescriptor />
          </div>
          <h1 className="font-display text-3xl tracking-[0.2em]">{s.brand}</h1>
          <p className="text-xs text-muted mt-2">
            {isAr ? "دخول مقصور على الموظفين المصرح لهم فقط" : "Restricted access for authorized personnel only"}
          </p>
        </div>

        <LoginForm next={next} lang={lang} />

        <div className="mt-8 pt-6 border-t border-line text-center text-[11px] text-muted leading-relaxed">
          {isAr
            ? "التسجيل العام معطل. تواصل مع مالك المتجر للحصول على بيانات الدخول."
            : "Public signup is disabled. Contact your store owner to provision staff credentials."}
          <div className="mt-2 text-[10px] text-stone-400">
            © 2026 911 Systems. All rights reserved.
          </div>
        </div>
      </div>
    </div>
  );
}

