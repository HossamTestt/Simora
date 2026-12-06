"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  setTenantStatusAction,
  updateClientProfileAction,
  updateSubscriptionAction,
  generateLicenseAction,
  revokeLicenseAction,
} from "../../actions";

interface LicenseRow {
  id: string;
  activation_code: string;
  device_id: string | null;
  device_name: string;
  device_prefix: string;
  status: string;
  last_validated_at: string | null;
}

export default function ClientDetailControls({
  tenant,
  subscription,
  licenses,
}: {
  tenant: {
    id: string;
    name: string;
    owner_name: string | null;
    phone: string | null;
    business_type: string | null;
    status: string;
  };
  subscription: {
    plan_id: string;
    status: string;
    branch_limit: number;
    device_limit: number;
    expires_at: string;
  };
  licenses: LicenseRow[];
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Profile edit
  const [name, setName] = useState(tenant.name);
  const [ownerName, setOwnerName] = useState(tenant.owner_name || "");
  const [phone, setPhone] = useState(tenant.phone || "");

  // Subscription edit
  const [planId, setPlanId] = useState(subscription.plan_id);
  const [subStatus, setSubStatus] = useState(subscription.status);
  const [branchLimit, setBranchLimit] = useState(String(subscription.branch_limit));
  const [deviceLimit, setDeviceLimit] = useState(String(subscription.device_limit));
  const [expiresAt, setExpiresAt] = useState(subscription.expires_at);

  async function handleStatusChange(next: "active" | "suspended") {
    const reason = window.prompt(
      next === "suspended"
        ? `Confirm SUSPENDING "${tenant.name}". Historical sales & inventory are preserved. Reason:`
        : `Confirm ACTIVATING "${tenant.name}". Reason:`
    );
    if (reason === null) return;
    setBusy(true);
    setMsg(null);
    try {
      await setTenantStatusAction(tenant.id, next, reason);
      setMsg({ text: `Status updated to ${next}` });
      router.refresh();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Failed", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await updateClientProfileAction({
        tenantId: tenant.id,
        name,
        owner_name: ownerName,
        phone,
        business_type: tenant.business_type || "retail",
      });
      setMsg({ text: "Client profile updated." });
      router.refresh();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Failed", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await updateSubscriptionAction({
        tenantId: tenant.id,
        plan_id: planId,
        status: subStatus as "trial" | "active" | "suspended" | "expired" | "cancelled",
        branch_limit: Number(branchLimit) || 1,
        device_limit: Number(deviceLimit) || 1,
        expires_at: expiresAt || null,
      });
      setMsg({ text: "Subscription updated." });
      router.refresh();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Failed", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDevice() {
    const devName = window.prompt("New POS Device Name:", "POS-02");
    if (!devName) return;
    const prefix = window.prompt("Receipt Prefix (e.g. P2):", "P2") || "P2";
    setBusy(true);
    setMsg(null);
    try {
      const res = await generateLicenseAction({
        tenantId: tenant.id,
        device_name: devName,
        device_prefix: prefix,
      });
      setMsg({ text: `Generated activation code: ${res.activation_code}` });
      router.refresh();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Failed", error: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(licId: string) {
    if (!confirm("Revoke this POS device license?")) return;
    setBusy(true);
    try {
      await revokeLicenseAction(licId, "Revoked from Client Control Panel");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`p-3 text-xs border ${
            msg.error
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Quick Action Bar */}
      <div className="bg-white border border-stone-200 p-4 flex flex-wrap gap-3 items-center justify-between">
        <div className="text-xs font-semibold">Client Lifecycle Controls</div>
        <div className="flex flex-wrap gap-2">
          {tenant.status !== "active" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleStatusChange("active")}
              className="px-4 py-2 bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              {tenant.status === "suspended" ? "Reactivate Client" : "Activate Client"}
            </button>
          )}
          {tenant.status !== "suspended" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleStatusChange("suspended")}
              className="px-4 py-2 bg-rose-700 text-white text-xs font-bold cursor-pointer"
            >
              Suspend Client
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleAddDevice}
            className="px-4 py-2 bg-[#0A0A0A] text-[#D4AF37] border border-[#D4AF37] text-xs font-bold cursor-pointer"
          >
            + Add POS Device License
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Edit Profile */}
        <form onSubmit={handleProfileSave} className="bg-white border border-stone-200 p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Business Profile</h2>
          <div>
            <label className="block font-semibold mb-1">Store Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full h-9 px-3 border border-stone-300" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Owner Name</label>
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="w-full h-9 px-3 border border-stone-300" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Phone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-9 px-3 border border-stone-300" />
          </div>
          <button type="submit" disabled={busy} className="px-4 py-2 bg-black text-white font-semibold cursor-pointer">
            Save Profile
          </button>
        </form>

        {/* Edit Subscription */}
        <form onSubmit={handleSubSave} className="bg-white border border-stone-200 p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Subscription & Limits</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Plan</label>
              <select value={planId} onChange={(e) => setPlanId(e.target.value)} className="w-full h-9 px-2 border border-stone-300 bg-white">
                <option value="basic">Basic</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
                <option value="starter">Starter</option>
                <option value="growth">Growth</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Status</label>
              <select value={subStatus} onChange={(e) => setSubStatus(e.target.value)} className="w-full h-9 px-2 border border-stone-300 bg-white">
                <option value="trial">Trial</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Max Branches</label>
              <input type="number" min={1} value={branchLimit} onChange={(e) => setBranchLimit(e.target.value)} className="w-full h-9 px-3 border border-stone-300 font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Max Devices</label>
              <input type="number" min={1} value={deviceLimit} onChange={(e) => setDeviceLimit(e.target.value)} className="w-full h-9 px-3 border border-stone-300 font-mono" />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold mb-1">Expiration Date</label>
              <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="w-full h-9 px-3 border border-stone-300 font-mono" />
            </div>
          </div>
          <button type="submit" disabled={busy} className="px-4 py-2 bg-black text-white font-semibold cursor-pointer">
            Update Subscription
          </button>
        </form>
      </div>

      {/* Devices Table */}
      <div className="bg-white border border-stone-200 p-5 space-y-3">
        <h2 className="text-sm font-bold border-b border-stone-200 pb-2">Registered Licenses & POS Devices</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-stone-100 border-b border-stone-200">
              <tr>
                <th className="p-2 text-start">Device</th>
                <th className="p-2 text-start">Activation Code</th>
                <th className="p-2 text-start">Bound Hardware ID</th>
                <th className="p-2 text-start">Status</th>
                <th className="p-2 text-start">Last Check-In</th>
                <th className="p-2 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {licenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-stone-500">No licenses issued yet.</td>
                </tr>
              ) : (
                licenses.map((l) => (
                  <tr key={l.id}>
                    <td className="p-2 font-semibold">{l.device_name} ({l.device_prefix})</td>
                    <td className="p-2 font-mono">{l.activation_code}</td>
                    <td className="p-2 font-mono text-stone-500">{l.device_id || "Unpaired"}</td>
                    <td className="p-2 uppercase font-bold">{l.status}</td>
                    <td className="p-2 font-mono">{l.last_validated_at ? new Date(l.last_validated_at).toLocaleString("en-EG") : "Never"}</td>
                    <td className="p-2 text-end">
                      {l.status !== "revoked" && (
                        <button onClick={() => handleRevoke(l.id)} className="text-rose-700 underline cursor-pointer">
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
