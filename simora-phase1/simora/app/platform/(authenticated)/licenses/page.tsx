import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth/super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { revokeLicenseAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function LicensesDevicesPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  let licenses: Array<{
    id: string;
    tenant_id: string;
    tenant_name: string;
    activation_code: string;
    device_id: string | null;
    device_name: string;
    device_prefix: string;
    status: string;
    last_validated_at: string | null;
  }> = [];

  if (admin) {
    const [{ data: licRows }, { data: tenantRows }] = await Promise.all([
      admin.from("licenses").select("*").order("created_at", { ascending: false }),
      admin.from("tenants").select("id, name"),
    ]);
    const tMap = new Map((tenantRows || []).map((t) => [t.id, t.name]));
    licenses = (licRows || []).map((l) => ({
      ...l,
      tenant_name: tMap.get(l.tenant_id) || "Unknown",
    }));
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-2xl font-bold">Licenses & POS Devices</h1>
        <p className="text-xs text-stone-600 mt-1">
          Offline-aware licensing with 14-day offline grace period and automatic server revalidation on reconnect.
        </p>
      </div>

      <div className="bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900">
        <strong>Offline Enforcement Policy:</strong> When a client or device is suspended/revoked, the POS blocks new sales immediately upon next online check-in (`validate_pos_license`) or once the 14-day offline grace period expires.
      </div>

      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-stone-100 border-b border-stone-200 uppercase text-[10px] text-stone-600">
            <tr>
              <th className="p-3 text-start">Client</th>
              <th className="p-3 text-start">Device</th>
              <th className="p-3 text-start">Activation Code</th>
              <th className="p-3 text-start">Hardware ID</th>
              <th className="p-3 text-start">Status</th>
              <th className="p-3 text-start">Last Check-in</th>
              <th className="p-3 text-end">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {licenses.map((l) => (
              <tr key={l.id} className="hover:bg-stone-50">
                <td className="p-3 font-semibold">
                  <Link href={`/platform/clients/${l.tenant_id}`} className="hover:underline">
                    {l.tenant_name}
                  </Link>
                </td>
                <td className="p-3">{l.device_name} ({l.device_prefix})</td>
                <td className="p-3 font-mono">{l.activation_code}</td>
                <td className="p-3 font-mono text-stone-500">{l.device_id || "Unpaired"}</td>
                <td className="p-3 uppercase font-bold">{l.status}</td>
                <td className="p-3 font-mono">{l.last_validated_at ? new Date(l.last_validated_at).toLocaleString("en-EG") : "Never"}</td>
                <td className="p-3 text-end">
                  {l.status !== "revoked" && (
                    <form
                      action={async () => {
                        "use server";
                        await revokeLicenseAction(l.id, "Revoked from Licenses console");
                      }}
                    >
                      <button type="submit" className="text-rose-700 underline cursor-pointer">
                        Revoke
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
