import { getPublicSettings } from "@/lib/settings";
import LoginForm from "./LoginForm";
import { getStaffSession } from "@/lib/auth/staff";
import { redirect } from "next/navigation";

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

  return (
    <div className="min-h-screen bg-sand/30 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-line p-8 md:p-10 shadow-sm">
        <div className="text-center mb-8">
          <span className="text-xs uppercase tracking-[0.3em] text-muted block mb-2">
            Control Center
          </span>
          <h1 className="font-display text-3xl tracking-[0.2em]">{s.brand}</h1>
          <p className="text-xs text-muted mt-2">
            Restricted access for authorized personnel only
          </p>
        </div>

        <LoginForm next={next} />

        <div className="mt-8 pt-6 border-t border-line text-center text-[11px] text-muted leading-relaxed">
          Public signup is disabled. Contact your store owner to provision staff credentials.
        </div>
      </div>
    </div>
  );
}

