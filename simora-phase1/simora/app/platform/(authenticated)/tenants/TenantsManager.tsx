"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClientWithOwnerAction, setTenantStatusAction } from "../actions";

interface ClientRow {
  id: string;
  slug: string;
  name: string;
  owner_name: string | null;
  owner_email: string | null;
  phone: string | null;
  business_type: string | null;
  status: string;
  created_at: string;
  plan_id: string;
  branch_limit: number;
  device_limit: number;
  expires_at: string | null;
  device_count: number;
}

const PAGE_SIZE = 10;

export default function TenantsManager({ tenants }: { tenants: ClientRow[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [businessType, setBusinessType] = useState("fashion_retail");
  const [planId, setPlanId] = useState<"basic" | "pro" | "enterprise">("pro");
  const [status, setStatus] = useState<"active" | "trial">("active");
  const [branchLimit, setBranchLimit] = useState("1");
  const [deviceLimit, setDeviceLimit] = useState("3");
  const [expiresDays, setExpiresDays] = useState("365");
  const [initialDeviceName, setInitialDeviceName] = useState("POS-01");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const filtered = tenants.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      (t.owner_email || "").toLowerCase().includes(q) ||
      (t.owner_name || "").toLowerCase().includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const res = await createClientWithOwnerAction({
        name,
        slug,
        owner_name: ownerName,
        owner_email: ownerEmail,
        owner_password: ownerPassword || undefined,
        phone: phone || undefined,
        business_type: businessType,
        plan_id: planId,
        status,
        branch_limit: Number(branchLimit) || 1,
        device_limit: Number(deviceLimit) || 3,
        expires_days: Number(expiresDays) || 365,
        initial_device_name: initialDeviceName || undefined,
      });
      setMsg({
        text: `✅ Client "${res.tenant.name}" created (${res.ownerAccountStatus} owner account)${
          res.activation_code ? ` · Initial POS Code: ${res.activation_code}` : ""
        }`,
      });
      setShowAdd(false);
      setName("");
      setSlug("");
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPassword("");
      setPhone("");
      router.refresh();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error creating client", error: true });
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickToggle(t: ClientRow) {
    const next = t.status === "suspended" ? "active" : "suspended";
    const reason = window.prompt(
      next === "suspended"
        ? `Enter reason to SUSPEND "${t.name}":`
        : `Enter reason to REACTIVATE "${t.name}":`
    );
    if (reason === null) return;
    try {
      await setTenantStatusAction(t.id, next, reason);
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clients & Tenant Accounts</h1>
          <p className="text-xs text-stone-600 mt-1">
            Manage store tenants, Owner onboarding, subscriptions, and access isolation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-4 py-2.5 bg-[#0A0A0A] text-[#D4AF37] border border-[#D4AF37] text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          {showAdd ? "Close Form" : "+ Add New Client & Owner"}
        </button>
      </div>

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

      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white border border-stone-200 p-6 space-y-4">
          <h2 className="text-sm font-bold border-b border-stone-200 pb-2">
            Client & Owner Onboarding Workflow
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1">Business / Store Name *</label>
              <input
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slug) {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
                  }
                }}
                placeholder="e.g. Cairo Menswear"
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Unique Tenant Slug *</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="cairo-menswear"
                className="w-full h-10 px-3 border border-stone-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Business Type</label>
              <input
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Owner Full Name *</label>
              <input
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Ahmed Hassan"
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Owner Email *</label>
              <input
                required
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="Enter owner email"
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Initial Password (min 8 chars, or leave blank to invite)</label>
              <input
                type="password"
                minLength={8}
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Phone Number</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+20 10..."
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Subscription Plan</label>
              <select
                value={planId}
                onChange={(e) => setPlanId(e.target.value as "basic" | "pro" | "enterprise")}
                className="w-full h-10 px-2 border border-stone-300 bg-white"
              >
                <option value="basic">Basic</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Initial Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "trial")}
                className="w-full h-10 px-2 border border-stone-300 bg-white"
              >
                <option value="active">Active</option>
                <option value="trial">Trial</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Max Branches</label>
              <input
                type="number"
                min={1}
                value={branchLimit}
                onChange={(e) => setBranchLimit(e.target.value)}
                className="w-full h-10 px-3 border border-stone-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Max POS Devices</label>
              <input
                type="number"
                min={1}
                value={deviceLimit}
                onChange={(e) => setDeviceLimit(e.target.value)}
                className="w-full h-10 px-3 border border-stone-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Subscription Duration (Days)</label>
              <input
                type="number"
                min={1}
                value={expiresDays}
                onChange={(e) => setExpiresDays(e.target.value)}
                className="w-full h-10 px-3 border border-stone-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Initial POS Device Name</label>
              <input
                value={initialDeviceName}
                onChange={(e) => setInitialDeviceName(e.target.value)}
                className="w-full h-10 px-3 border border-stone-300"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 bg-[#0A0A0A] text-[#D4AF37] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {loading ? "Provisioning Tenant & Owner..." : "Create Tenant & Owner Account"}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-stone-200 p-4 flex flex-wrap gap-3 items-center justify-between">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search by store name, slug, owner name, or email..."
          className="h-9 px-3 border border-stone-300 text-xs flex-1 min-w-[220px]"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 border border-stone-300 text-xs bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {/* Clients Table */}
      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-stone-100 border-b border-stone-200 text-stone-600 uppercase text-[10px]">
            <tr>
              <th className="p-3 text-start">Client / Slug</th>
              <th className="p-3 text-start">Owner</th>
              <th className="p-3 text-start">Plan</th>
              <th className="p-3 text-center">Devices</th>
              <th className="p-3 text-start">Status</th>
              <th className="p-3 text-start">Expires</th>
              <th className="p-3 text-end">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-stone-500">
                  No matching clients found.
                </td>
              </tr>
            ) : (
              paged.map((t) => (
                <tr key={t.id} className="hover:bg-stone-50">
                  <td className="p-3">
                    <Link href={`/platform/clients/${t.id}`} className="font-bold text-black hover:underline">
                      {t.name}
                    </Link>
                    <div className="text-[11px] font-mono text-stone-500">{t.slug}</div>
                  </td>
                  <td className="p-3">
                    <div>{t.owner_name || "—"}</div>
                    <div className="text-[11px] text-stone-500">{t.owner_email || "—"}</div>
                  </td>
                  <td className="p-3 uppercase font-semibold">{t.plan_id}</td>
                  <td className="p-3 text-center font-mono">
                    {t.device_count} / {t.device_limit}
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                        t.status === "active"
                          ? "bg-emerald-100 text-emerald-800"
                          : t.status === "suspended"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-blue-100 text-blue-800"
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-[11px]">
                    {t.expires_at ? new Date(t.expires_at).toLocaleDateString("en-EG") : "—"}
                  </td>
                  <td className="p-3 text-end space-x-2 whitespace-nowrap">
                    <Link
                      href={`/platform/clients/${t.id}`}
                      className="px-2.5 py-1 border border-stone-300 hover:border-black text-[11px] font-semibold"
                    >
                      Control Panel
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleQuickToggle(t)}
                      className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        t.status === "suspended"
                          ? "bg-emerald-700 text-white"
                          : "bg-rose-700 text-white"
                      }`}
                    >
                      {t.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 border border-stone-300 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 border border-stone-300 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
