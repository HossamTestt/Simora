import { redirect } from "next/navigation";
import { getSuperAdminSession } from "@/lib/auth/super-admin";
import SuperAdminLoginForm from "./SuperAdminLoginForm";
import Brand911Logo from "@/components/Brand911Logo";

export const metadata = {
  title: "911 Systems | Super Admin Portal Login",
};

export default async function SuperAdminLoginPage() {
  const session = await getSuperAdminSession();
  if (session) {
    redirect("/platform");
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#151515] border border-[#2A2A2E] p-8 md:p-10 shadow-2xl">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <Brand911Logo variant="horizontal" theme="dark" showDescriptor />
          </div>
          <div className="inline-block px-2.5 py-0.5 border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F2D675] text-[10px] tracking-[0.2em] uppercase font-bold mb-3">
            Super Admin Portal
          </div>
          <h1 className="text-xl font-semibold tracking-wide text-white">
            Simora POS SaaS Control Center
          </h1>
          <p className="text-xs text-stone-400 mt-2">
            دخول مقصور على مسؤولي منصة 911 Systems فقط
          </p>
        </div>

        <SuperAdminLoginForm />

        <div className="mt-8 pt-5 border-t border-[#2A2A2E] text-center text-[11px] text-stone-500">
          Public registration is disabled. Privileged access only.
          <div className="mt-1 text-[10px] text-stone-600">
            © 2026 911 Systems. All rights reserved.
          </div>
        </div>
      </div>
    </div>
  );
}
