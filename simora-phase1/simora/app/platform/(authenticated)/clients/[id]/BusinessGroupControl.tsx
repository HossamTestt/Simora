"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { setTenantBusinessAction } from "../../actions";

export default function BusinessGroupControl({
  tenantId,
  currentBusinessId,
  businesses,
  siblings,
}: {
  tenantId: string;
  currentBusinessId: string | null;
  businesses: Array<{ id: string; name: string }>;
  siblings: Array<{ id: string; name: string; status: string }>;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string>(currentBusinessId ?? "");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const creatingNew = selected === "__new__";
  const unchanged = !creatingNew && (selected || null) === currentBusinessId;

  async function save() {
    if (creatingNew && newName.trim().length < 2) {
      setMsg({ text: "Enter a business name (2+ characters)", error: true });
      return;
    }
    if (!creatingNew && !selected && currentBusinessId) {
      if (!confirm("Unlink this branch? It will no longer be able to send or receive transfer requests.")) return;
    }
    setBusy(true);
    setMsg(null);
    const res = await setTenantBusinessAction({
      tenantId,
      businessId: creatingNew ? null : selected || null,
      newBusinessName: creatingNew ? newName.trim() : undefined,
    });
    setBusy(false);
    if (!res.success) {
      setMsg({ text: res.error, error: true });
      return;
    }
    setSelected(res.businessId ?? "");
    setNewName("");
    setMsg({ text: res.businessId ? "Branch linked to business" : "Branch unlinked" });
    router.refresh();
  }

  return (
    <div className="bg-white border border-stone-200 p-5 space-y-3">
      <div className="border-b border-stone-200 pb-2">
        <h2 className="text-sm font-bold">Business Group (Branch Network)</h2>
        <p className="text-xs text-stone-500 mt-1">
          Each branch is an isolated tenant. Branches in the same business can request stock from each other;
          nothing else is shared.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-stone-500">Business</span>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="h-9 min-w-56 px-2 border border-stone-300 bg-white"
          >
            <option value="">— Not linked —</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
            <option value="__new__">+ New business…</option>
          </select>
        </label>
        {creatingNew && (
          <label className="flex flex-col gap-1">
            <span className="text-stone-500">New business name</span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={120}
              placeholder="e.g. Giza Fashion"
              className="h-9 min-w-56 px-2 border border-stone-300"
            />
          </label>
        )}
        <button
          type="button"
          onClick={save}
          disabled={busy || unchanged}
          className="h-9 px-4 bg-[#0A0A0A] text-white font-semibold disabled:opacity-40 cursor-pointer"
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      {msg && (
        <div className={`p-2 text-xs border ${msg.error ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-emerald-50 border-emerald-200 text-emerald-800"}`}>
          {msg.text}
        </div>
      )}
      {currentBusinessId && (
        <div className="text-xs">
          <div className="text-stone-500 mb-1">Sibling branches ({siblings.length})</div>
          {siblings.length === 0 ? (
            <p className="text-stone-500">No other branches linked yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {siblings.map((s) => (
                <li key={s.id}>
                  <Link href={`/platform/clients/${s.id}`} className="px-2 py-1 border border-stone-200 hover:border-[#1677FF] inline-block">
                    {s.name} <span className="text-stone-400">({s.status})</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
