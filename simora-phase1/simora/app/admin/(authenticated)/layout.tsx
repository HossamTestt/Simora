import { requireStaff } from "@/lib/auth/staff";
import { getPublicSettings } from "@/lib/settings";
import { getLang } from "@/lib/lang";
import AdminNav from "./AdminNav";

export default async function AuthenticatedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireStaff();
  const s = await getPublicSettings();
  const lang = await getLang();

  return (
    <div className="min-h-screen bg-sand/20 flex flex-col lg:flex-row text-black" dir={lang === "ar" ? "rtl" : "ltr"}>
      <AdminNav
        brand={session.tenantName || s.brand}
        userEmail={session.user.email}
        role={session.profile.role}
        fullName={session.profile.full_name}
        isPlatformAdmin={session.isPlatformAdmin}
        modules={s.modules}
        lang={lang}
      />
      <div className={`flex-1 ${lang === "ar" ? "lg:me-64" : "lg:ms-64"} flex flex-col min-h-screen`}>
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
