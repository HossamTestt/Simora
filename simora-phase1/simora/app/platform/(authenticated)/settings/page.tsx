import { requireSuperAdmin } from "@/lib/auth/super-admin";

export const dynamic = "force-dynamic";

export default async function PlatformSettingsPage() {
  const session = await requireSuperAdmin();
  const hasBootstrapEnv = Boolean(process.env.SUPER_ADMIN_EMAILS);

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-2xl font-bold">911 Systems — Platform Settings</h1>
        <p className="text-xs text-stone-600 mt-1">
          Security, bootstrap configuration, and offline licensing policy.
        </p>
      </div>

      <div className="bg-white border border-stone-200 p-6 space-y-4 text-xs">
        <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Super Admin Bootstrap</h2>
        <div>
          Current Session: <span className="font-mono font-bold">{session.email}</span>
        </div>
        <div>
          <code>SUPER_ADMIN_EMAILS</code> Env Var:{" "}
          <span className={hasBootstrapEnv ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"}>
            {hasBootstrapEnv ? "Configured" : "Not Set (using platform_admins table)"}
          </span>
        </div>
        <div className="p-3 bg-stone-50 border border-stone-200 text-stone-700 leading-relaxed">
          To bootstrap a new Super Admin without touching SQL, add their email to{" "}
          <code>SUPER_ADMIN_EMAILS</code> in Vercel Environment Variables and sign in at{" "}
          <code>/platform/login</code>.
        </div>
      </div>

      <div className="bg-white border border-stone-200 p-6 space-y-2 text-xs">
        <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Offline Licensing Policy</h2>
        <p className="text-stone-700">
          • Default Offline Grace Period: <strong>14 days</strong> (`apps/pos/src/lib/license.ts`).
        </p>
        <p className="text-stone-700">
          • On internet reconnect, POS automatically calls `validate_pos_license` and suspends checkout if the tenant or device was suspended/revoked.
        </p>
      </div>
    </div>
  );
}
