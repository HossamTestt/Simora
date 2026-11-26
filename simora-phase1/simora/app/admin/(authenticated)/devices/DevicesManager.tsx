"use client";

import { useState } from "react";
import { createDeviceAction, toggleDeviceAction } from "./actions";

interface DeviceRow {
  id: string;
  name: string;
  prefix: string;
  last_seen: string | null;
  is_active: boolean;
}

interface StaffRow {
  user_id: string;
  full_name: string | null;
  role: string;
  created_at: string;
}

export default function DevicesManager({
  devices,
  staff,
}: {
  devices: DeviceRow[];
  staff: StaffRow[];
}) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function handleAddDevice(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("name", name);
      fd.append("prefix", prefix);
      await createDeviceAction(fd);
      setId("");
      setName("");
      setPrefix("");
      setMsg({ text: "تم تسجيل جهاز الكاشير بنجاح" });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "فشل تسجيل الجهاز", error: true });
    } finally {
      setLoading(false);
    }
  }

  async function handleToggle(device: DeviceRow) {
    try {
      await toggleDeviceAction(device.id, device.is_active);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update device");
    }
  }

  return (
    <div className="space-y-8">
      {/* Add Device Form */}
      <form
        onSubmit={handleAddDevice}
        className="bg-white border border-line p-6 space-y-4"
      >
        <h2 className="text-sm font-bold uppercase tracking-wider">
          تسجيل جهاز كاشير جديد (Register POS Device)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-muted mb-1">معرف الجهاز (Device ID)</label>
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="مثال: POS-01"
              required
              className="w-full border border-line px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">اسم الكاشير / الفرع</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: كاشير فرع الدقي 1"
              required
              className="w-full border border-line px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">بادئة الفواتير (Prefix)</label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="مثال: P1"
              required
              maxLength={6}
              className="w-full border border-line px-3 py-2 text-sm font-mono uppercase"
            />
          </div>
        </div>

        {msg && (
          <div
            className={`p-3 text-xs border ${
              msg.error
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            {msg.text}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2 bg-black text-white text-xs font-semibold uppercase tracking-wider hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
        >
          {loading ? "جاري الحفظ..." : "+ إضافة جهاز"}
        </button>
      </form>

      {/* Devices List */}
      <div className="bg-white border border-line">
        <div className="p-4 border-b border-line font-bold text-xs uppercase tracking-wider">
          الأجهزة المسجلة ({devices.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-sand/20 border-b border-line">
                <th className="text-start px-4 py-2 font-semibold text-muted">ID</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">الاسم</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">البادئة</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">آخر ظهور</th>
                <th className="text-center px-4 py-2 font-semibold text-muted">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    لا توجد أجهزة مسجلة بعد.
                  </td>
                </tr>
              ) : (
                devices.map((d) => (
                  <tr key={d.id} className="hover:bg-sand/10">
                    <td className="px-4 py-2 font-mono font-semibold">{d.id}</td>
                    <td className="px-4 py-2">{d.name}</td>
                    <td className="px-4 py-2 font-mono">{d.prefix}-00001</td>
                    <td className="px-4 py-2 text-muted">
                      {d.last_seen ? new Date(d.last_seen).toLocaleString("ar-EG") : "—"}
                    </td>
                    <td className="px-4 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggle(d)}
                        className={`px-3 py-1 text-[10px] font-bold uppercase border cursor-pointer ${
                          d.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                            : "bg-stone-100 text-stone-600 border-stone-300"
                        }`}
                      >
                        {d.is_active ? "نشط (Active)" : "معطل (Disabled)"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Profiles */}
      <div className="bg-white border border-line">
        <div className="p-4 border-b border-line font-bold text-xs uppercase tracking-wider">
          طاقم العمل والصلاحيات ({staff.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-sand/20 border-b border-line">
                <th className="text-start px-4 py-2 font-semibold text-muted">الاسم</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">الصلاحية</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">User UUID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {staff.map((s) => (
                <tr key={s.user_id} className="hover:bg-sand/10">
                  <td className="px-4 py-2 font-medium">{s.full_name || "—"}</td>
                  <td className="px-4 py-2">
                    <span className="px-2 py-0.5 border border-line bg-sand/30 font-semibold uppercase text-[10px]">
                      {s.role}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-muted text-[11px]">{s.user_id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
