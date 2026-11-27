"use client";

import { useState } from "react";
import {
  createDeviceAction,
  toggleDeviceAction,
  updateDevicePinAction,
  createPosStaffAction,
  updatePosStaffAction,
  deletePosStaffAction,
  updateWebStaffPermissionsAction,
  createLicenseAction,
  revokeLicenseAction,
} from "./actions";
import {
  PERMISSION_DEFINITIONS,
  defaultPermissionsForRole,
  resolvePermissions,
  type PermissionsMap,
  type StaffRole,
} from "@/lib/auth/permissions";

interface DeviceRow {
  id: string;
  name: string;
  prefix: string;
  last_seen: string | null;
  is_active: boolean;
  has_pin?: boolean;
}

interface WebStaffRow {
  user_id: string;
  full_name: string | null;
  role: string;
  permissions?: Record<string, boolean>;
  created_at: string;
}

interface PosStaffRow {
  id: string;
  full_name: string;
  role: string;
  permissions: Record<string, boolean>;
  is_active: boolean;
  created_at: string;
}

interface ShiftRow {
  id: string;
  device_id: string | null;
  cashier_name: string | null;
  opening_cash: number;
  expected_cash: number | null;
  counted_cash: number | null;
  cash_sales_total?: number | null;
  cash_refunds_total?: number | null;
  card_total?: number | null;
  handover_to?: string | null;
  handover_notes?: string | null;
  status: string;
  opened_at: string;
  closed_at: string | null;
}

interface LicenseRow {
  id: string;
  activation_code: string;
  device_id: string | null;
  device_name: string;
  device_prefix: string;
  status: string;
  last_validated_at: string | null;
}

export default function DevicesManager({
  currentRole,
  devices,
  webStaff,
  posStaff,
  shifts,
  licenses = [],
}: {
  currentRole: StaffRole;
  devices: DeviceRow[];
  webStaff: WebStaffRow[];
  posStaff: PosStaffRow[];
  shifts: ShiftRow[];
  licenses?: LicenseRow[];
}) {
  const isOwner = currentRole === "owner";

  // License / Activation Code state
  const [licDeviceName, setLicDeviceName] = useState("");
  const [licPrefix, setLicPrefix] = useState("P1");
  const [licLoading, setLicLoading] = useState(false);
  const [licMsg, setLicMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Device form state
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("");
  const [devicePassword, setDevicePassword] = useState("");
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [deviceMsg, setDeviceMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Add POS Staff form state
  const [staffName, setStaffName] = useState("");
  const [staffRole, setStaffRole] = useState<StaffRole>("staff");
  const [staffPin, setStaffPin] = useState("");
  const [staffPerms, setStaffPerms] = useState<PermissionsMap>(() =>
    defaultPermissionsForRole("staff")
  );
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffMsg, setStaffMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Editing existing POS staff
  const [editingPosId, setEditingPosId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<StaffRole>("staff");
  const [editPin, setEditPin] = useState("");
  const [editPerms, setEditPerms] = useState<PermissionsMap>({});
  const [editActive, setEditActive] = useState(true);

  // Editing Web Staff permissions
  const [editingWebId, setEditingWebId] = useState<string | null>(null);
  const [editWebRole, setEditWebRole] = useState<StaffRole>("admin");
  const [editWebPerms, setEditWebPerms] = useState<PermissionsMap>({});

  async function handleAddDevice(e: React.FormEvent) {
    e.preventDefault();
    setDeviceLoading(true);
    setDeviceMsg(null);
    try {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("name", name);
      fd.append("prefix", prefix);
      fd.append("device_password", devicePassword);
      await createDeviceAction(fd);
      setId("");
      setName("");
      setPrefix("");
      setDevicePassword("");
      setDeviceMsg({ text: "تم تسجيل جهاز الكاشير بنجاح" });
    } catch (err) {
      setDeviceMsg({ text: err instanceof Error ? err.message : "فشل تسجيل الجهاز", error: true });
    } finally {
      setDeviceLoading(false);
    }
  }

  async function handleChangeDevicePassword(deviceId: string) {
    const newPass = window.prompt(
      `أدخل كلمة مرور جديدة للجهاز ${deviceId} (أو اتركه فارغاً لإلغاء القفل):`
    );
    if (newPass === null) return;
    try {
      await updateDevicePinAction(deviceId, newPass);
      setDeviceMsg({ text: `تم تحديث كلمة مرور الجهاز ${deviceId}` });
    } catch (err) {
      setDeviceMsg({ text: err instanceof Error ? err.message : "فشل تحديث كلمة المرور", error: true });
    }
  }

  async function handleToggleDevice(device: DeviceRow) {
    try {
      await toggleDeviceAction(device.id, device.is_active);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update device");
    }
  }

  async function handleAddPosStaff(e: React.FormEvent) {
    e.preventDefault();
    setStaffLoading(true);
    setStaffMsg(null);
    try {
      await createPosStaffAction({
        full_name: staffName,
        role: staffRole,
        pin: staffPin,
        permissions: staffPerms,
      });
      setStaffName("");
      setStaffPin("");
      setStaffRole("staff");
      setStaffPerms(defaultPermissionsForRole("staff"));
      setStaffMsg({ text: "تم إضافة الموظف برقم الوردية والصلاحيات بنجاح" });
    } catch (err) {
      setStaffMsg({ text: err instanceof Error ? err.message : "فشل إضافة الموظف", error: true });
    } finally {
      setStaffLoading(false);
    }
  }

  function startEditPosStaff(row: PosStaffRow) {
    const role = (row.role as StaffRole) || "staff";
    setEditingPosId(row.id);
    setEditRole(role);
    setEditPin("");
    setEditActive(row.is_active);
    setEditPerms(resolvePermissions(role, row.permissions));
  }

  async function saveEditPosStaff(idToSave: string) {
    setStaffLoading(true);
    setStaffMsg(null);
    try {
      await updatePosStaffAction({
        id: idToSave,
        role: editRole,
        pin: editPin || undefined,
        permissions: editPerms,
        is_active: editActive,
      });
      setEditingPosId(null);
      setStaffMsg({ text: "تم تحديث صلاحيات وبيانات الموظف" });
    } catch (err) {
      setStaffMsg({ text: err instanceof Error ? err.message : "فشل التحديث", error: true });
    } finally {
      setStaffLoading(false);
    }
  }

  async function handleDeletePosStaff(row: PosStaffRow) {
    if (!window.confirm(`حذف الموظف "${row.full_name}" نهائياً؟`)) return;
    try {
      await deletePosStaffAction(row.id);
      setStaffMsg({ text: `تم حذف ${row.full_name}` });
    } catch (err) {
      setStaffMsg({ text: err instanceof Error ? err.message : "فشل الحذف", error: true });
    }
  }

  function startEditWebStaff(row: WebStaffRow) {
    const role = (row.role as StaffRole) || "staff";
    setEditingWebId(row.user_id);
    setEditWebRole(role);
    setEditWebPerms(resolvePermissions(role, row.permissions));
  }

  async function saveEditWebStaff(userId: string) {
    try {
      await updateWebStaffPermissionsAction({
        user_id: userId,
        role: editWebRole,
        permissions: editWebPerms,
      });
      setEditingWebId(null);
      setStaffMsg({ text: "تم تحديث صلاحيات حساب الإدارة بنجاح" });
    } catch (err) {
      setStaffMsg({ text: err instanceof Error ? err.message : "فشل تحديث الصلاحيات", error: true });
    }
  }

  return (
    <div className="space-y-8" dir="rtl">
      {/* 1. Register POS Device Form */}
      <form onSubmit={handleAddDevice} className="bg-white border border-line p-6 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider">
          تسجيل جهاز كاشير جديد بكلمة مرور (Register POS Device)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-muted mb-1">معرف الجهاز (Device ID)</label>
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="مثال: POS-02"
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
              placeholder="مثال: فرع الدقي - جهاز 2"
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
              placeholder="مثال: P2"
              required
              maxLength={6}
              className="w-full border border-line px-3 py-2 text-sm font-mono uppercase"
            />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">كلمة مرور الجهاز (Device Password)</label>
            <input
              type="password"
              value={devicePassword}
              onChange={(e) => setDevicePassword(e.target.value)}
              placeholder="4+ أحرف أو أرقام"
              className="w-full border border-line px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        {deviceMsg && (
          <div
            className={`p-3 text-xs border ${
              deviceMsg.error
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            {deviceMsg.text}
          </div>
        )}

        <button
          type="submit"
          disabled={deviceLoading}
          className="px-6 py-2 bg-black text-white text-xs font-semibold uppercase tracking-wider hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
        >
          {deviceLoading ? "جاري الحفظ..." : "+ إضافة جهاز POS"}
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
                <th className="text-start px-4 py-2 font-semibold text-muted">الاسم / الفرع</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">البادئة</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">كلمة مرور الجهاز</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">آخر ظهور</th>
                <th className="text-center px-4 py-2 font-semibold text-muted">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    لا توجد أجهزة مسجلة بعد.
                  </td>
                </tr>
              ) : (
                devices.map((d) => (
                  <tr key={d.id} className="hover:bg-sand/10">
                    <td className="px-4 py-2 font-mono font-semibold">{d.id}</td>
                    <td className="px-4 py-2">{d.name}</td>
                    <td className="px-4 py-2 font-mono">{d.prefix}-00001</td>
                    <td className="px-4 py-2">
                      <span className="text-muted me-2">
                        {d.has_pin ? "🔒 محمي بكلمة مرور" : "مفتوح"}
                      </span>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => handleChangeDevicePassword(d.id)}
                          className="text-blue-700 underline cursor-pointer"
                        >
                          تعيين/تغيير
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-2 text-muted">
                      {d.last_seen ? new Date(d.last_seen).toLocaleString("ar-EG") : "—"}
                    </td>
                    <td className="px-4 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleDevice(d)}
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

      {/* 2. Owner-Only: Add POS Staff with PIN & Granular Permissions */}
      {isOwner ? (
        <form onSubmit={handleAddPosStaff} className="bg-white border border-line p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider">
              إضافة موظف كاشير / مدير فرع برقم وردية خاص (Owner Only)
            </h2>
            <span className="text-[11px] px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-800">
              تحكم المالك الكامل في الصلاحيات
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-muted mb-1">اسم الموظف</label>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="مثال: أحمد محمد"
                required
                className="w-full border border-line px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">الدور الوظيفي</label>
              <select
                value={staffRole}
                onChange={(e) => {
                  const nextRole = e.target.value as StaffRole;
                  setStaffRole(nextRole);
                  setStaffPerms(defaultPermissionsForRole(nextRole));
                }}
                className="w-full border border-line px-3 py-2 text-sm bg-white"
              >
                <option value="staff">كاشير (Cashier)</option>
                <option value="admin">مدير فرع (Branch Manager)</option>
                <option value="owner">مالك / مدير نظام (Owner)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">الرقم السري لبدء الوردية (PIN: 4-8 أرقام)</label>
              <input
                type="password"
                inputMode="numeric"
                value={staffPin}
                onChange={(e) => setStaffPin(e.target.value)}
                placeholder="مثال: 1234"
                required
                minLength={4}
                maxLength={8}
                className="w-full border border-line px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-muted mb-2">صلاحيات الموظف:</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {PERMISSION_DEFINITIONS.filter((p) => !p.ownerOnly || staffRole === "owner").map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center gap-2 text-xs p-2 border border-line bg-sand/10 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(staffPerms[perm.key])}
                    disabled={staffRole === "owner"}
                    onChange={(e) =>
                      setStaffPerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                    }
                  />
                  <span>{perm.labelAr}</span>
                </label>
              ))}
            </div>
          </div>

          {staffMsg && (
            <div
              className={`p-3 text-xs border ${
                staffMsg.error
                  ? "bg-red-50 border-red-200 text-red-700"
                  : "bg-emerald-50 border-emerald-200 text-emerald-700"
              }`}
            >
              {staffMsg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={staffLoading}
            className="px-6 py-2 bg-black text-white text-xs font-semibold uppercase tracking-wider hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            {staffLoading ? "جاري الإضافة..." : "+ إضافة موظف POS"}
          </button>
        </form>
      ) : (
        <div className="p-4 bg-amber-50 border border-amber-200 text-amber-800 text-xs">
          إضافة الموظفين وتعديل الصلاحيات متاح لحساب المالك (Owner / System Admin) فقط.
        </div>
      )}

      {/* 3. POS Staff & Permissions Table */}
      <div className="bg-white border border-line">
        <div className="p-4 border-b border-line font-bold text-xs uppercase tracking-wider">
          موظفو نقاط البيع والصلاحيات ({posStaff.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-sand/20 border-b border-line">
                <th className="text-start px-4 py-2 font-semibold text-muted">الاسم</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">الدور</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">الصلاحيات المفعلة</th>
                <th className="text-center px-4 py-2 font-semibold text-muted">الحالة</th>
                {isOwner && <th className="text-center px-4 py-2 font-semibold text-muted">إجراءات</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {posStaff.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 5 : 4} className="px-4 py-6 text-center text-muted">
                    لم يتم إضافة موظفي POS بعد. أضف أول موظف من النموذج أعلاه.
                  </td>
                </tr>
              ) : (
                posStaff.map((s) => {
                  const isEditing = editingPosId === s.id;
                  const resolved = resolvePermissions(s.role as StaffRole, s.permissions);
                  const activeLabels = PERMISSION_DEFINITIONS.filter((d) => resolved[d.key]).map(
                    (d) => d.labelAr
                  );

                  return (
                    <tr key={s.id} className="hover:bg-sand/10 align-top">
                      <td className="px-4 py-3 font-medium">{s.full_name}</td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <select
                            value={editRole}
                            onChange={(e) => {
                              const r = e.target.value as StaffRole;
                              setEditRole(r);
                              setEditPerms(defaultPermissionsForRole(r));
                            }}
                            className="border border-line px-2 py-1 text-xs bg-white"
                          >
                            <option value="staff">كاشير</option>
                            <option value="admin">مدير فرع</option>
                            <option value="owner">مالك</option>
                          </select>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase border border-line bg-sand/20">
                            {s.role === "owner" ? "مالك" : s.role === "admin" ? "مدير فرع" : "كاشير"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-1">
                              {PERMISSION_DEFINITIONS.filter((p) => !p.ownerOnly || editRole === "owner").map(
                                (perm) => (
                                  <label key={perm.key} className="flex items-center gap-1 text-[11px]">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(editPerms[perm.key])}
                                      disabled={editRole === "owner"}
                                      onChange={(e) =>
                                        setEditPerms((prev) => ({
                                          ...prev,
                                          [perm.key]: e.target.checked,
                                        }))
                                      }
                                    />
                                    <span>{perm.labelAr}</span>
                                  </label>
                                )
                              )}
                            </div>
                            <input
                              type="password"
                              placeholder="PIN جديد (اتركه فارغاً للإبقاء)"
                              value={editPin}
                              onChange={(e) => setEditPin(e.target.value)}
                              className="border border-line px-2 py-1 text-xs font-mono w-56"
                            />
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {activeLabels.map((lbl) => (
                              <span
                                key={lbl}
                                className="px-1.5 py-0.5 bg-stone-100 border border-stone-200 text-[10px]"
                              >
                                {lbl}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isEditing ? (
                          <label className="flex items-center justify-center gap-1 text-xs">
                            <input
                              type="checkbox"
                              checked={editActive}
                              onChange={(e) => setEditActive(e.target.checked)}
                            />
                            نشط
                          </label>
                        ) : (
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold border ${
                              s.is_active
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-stone-100 text-stone-500 border-stone-200"
                            }`}
                          >
                            {s.is_active ? "نشط" : "معطل"}
                          </span>
                        )}
                      </td>
                      {isOwner && (
                        <td className="px-4 py-3 text-center space-x-2 space-x-reverse whitespace-nowrap">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => saveEditPosStaff(s.id)}
                                className="px-2 py-1 bg-black text-white text-[11px] cursor-pointer"
                              >
                                حفظ
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPosId(null)}
                                className="px-2 py-1 border border-line text-[11px] cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditPosStaff(s)}
                                className="text-blue-700 underline cursor-pointer"
                              >
                                تعديل
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePosStaff(s)}
                                className="text-red-700 underline cursor-pointer"
                              >
                                حذف
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Web Admin Staff List */}
      <div className="bg-white border border-line">
        <div className="p-4 border-b border-line font-bold text-xs uppercase tracking-wider">
          طاقم لوحة التحكم والصلاحيات ({webStaff.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-sand/20 border-b border-line">
                <th className="text-start px-4 py-2 font-semibold text-muted">الاسم</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">الصلاحية</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">الصلاحيات المخصصة</th>
                <th className="text-start px-4 py-2 font-semibold text-muted">User UUID</th>
                {isOwner && <th className="text-center px-4 py-2 font-semibold text-muted">تعديل</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {webStaff.map((s) => {
                const isEditing = editingWebId === s.user_id;
                const resolved = resolvePermissions(s.role as StaffRole, s.permissions);
                return (
                  <tr key={s.user_id} className="hover:bg-sand/10 align-top">
                    <td className="px-4 py-2 font-medium">{s.full_name || "—"}</td>
                    <td className="px-4 py-2">
                      {isEditing ? (
                        <select
                          value={editWebRole}
                          onChange={(e) => {
                            const r = e.target.value as StaffRole;
                            setEditWebRole(r);
                            setEditWebPerms(defaultPermissionsForRole(r));
                          }}
                          className="border border-line px-2 py-1 text-xs bg-white"
                        >
                          <option value="owner">OWNER</option>
                          <option value="admin">ADMIN (مدير فرع)</option>
                          <option value="staff">STAFF (كاشير)</option>
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase border border-line bg-sand/20">
                          {s.role}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {isEditing ? (
                        <div className="grid grid-cols-2 gap-1">
                          {PERMISSION_DEFINITIONS.filter((p) => !p.ownerOnly || editWebRole === "owner").map(
                            (perm) => (
                              <label key={perm.key} className="flex items-center gap-1 text-[11px]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(editWebPerms[perm.key])}
                                  disabled={editWebRole === "owner"}
                                  onChange={(e) =>
                                    setEditWebPerms((prev) => ({
                                      ...prev,
                                      [perm.key]: e.target.checked,
                                    }))
                                  }
                                />
                                <span>{perm.labelAr}</span>
                              </label>
                            )
                          )}
                        </div>
                      ) : (
                        <span className="text-muted">
                          {PERMISSION_DEFINITIONS.filter((d) => resolved[d.key])
                            .map((d) => d.labelAr)
                            .join(" · ")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono text-muted">{s.user_id}</td>
                    {isOwner && (
                      <td className="px-4 py-2 text-center">
                        {isEditing ? (
                          <div className="space-x-2 space-x-reverse">
                            <button
                              type="button"
                              onClick={() => saveEditWebStaff(s.user_id)}
                              className="px-2 py-1 bg-black text-white text-[11px] cursor-pointer"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingWebId(null)}
                              className="px-2 py-1 border border-line text-[11px] cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditWebStaff(s)}
                            className="text-blue-700 underline cursor-pointer"
                          >
                            تعديل الصلاحيات
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Shift Handover Audit Log */}
      <div className="bg-white border border-line">
        <div className="p-4 border-b border-line font-bold text-xs uppercase tracking-wider">
          سجل استلام وتسليم الورديات (Shift Handover Audit Log)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-sand/20 border-b border-line">
                <th className="text-start px-3 py-2 font-semibold text-muted">الجهاز</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">المسؤول</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">المُستلِم</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">افتتاحي</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">المتوقع</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">المعدود</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">الفرق</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">الحالة</th>
                <th className="text-start px-3 py-2 font-semibold text-muted">التوقيت / ملاحظات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shifts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-muted">
                    لا توجد ورديات مسجلة بعد.
                  </td>
                </tr>
              ) : (
                shifts.map((sh) => {
                  const variance =
                    sh.counted_cash != null && sh.expected_cash != null
                      ? sh.counted_cash - sh.expected_cash
                      : null;
                  return (
                    <tr key={sh.id} className="hover:bg-sand/10">
                      <td className="px-3 py-2 font-mono">{sh.device_id || "—"}</td>
                      <td className="px-3 py-2">{sh.cashier_name || "—"}</td>
                      <td className="px-3 py-2 font-semibold">{sh.handover_to || "—"}</td>
                      <td className="px-3 py-2">{Number(sh.opening_cash || 0).toFixed(0)}</td>
                      <td className="px-3 py-2">
                        {sh.expected_cash != null ? Number(sh.expected_cash).toFixed(0) : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {sh.counted_cash != null ? Number(sh.counted_cash).toFixed(0) : "—"}
                      </td>
                      <td className="px-3 py-2 font-bold">
                        {variance === null ? (
                          "—"
                        ) : (
                          <span
                            className={
                              variance === 0
                                ? "text-emerald-700"
                                : variance > 0
                                ? "text-amber-600"
                                : "text-red-700"
                            }
                          >
                            {variance >= 0 ? `+${variance.toFixed(0)}` : variance.toFixed(0)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold border ${
                            sh.status === "open"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {sh.status === "open" ? "مفتوحة" : "مغلقة"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-muted">
                        <div>{new Date(sh.opened_at).toLocaleString("ar-EG")}</div>
                        {sh.handover_notes && (
                          <div className="text-[11px] text-stone-700">{sh.handover_notes}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* Section 7: Universal POS Activation Codes & Licenses */}
      <div className="bg-white border border-line p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-base">أكواد تفعيل وتراخيص الكاشير (Universal POS Activation)</h2>
            <p className="text-xs text-muted">
              أنشئ كود تفعيل لتسجيل أي جهاز جديد عند تثبيت برنامج SIMORA POS.exe
            </p>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLicLoading(true);
            setLicMsg(null);
            try {
              const res = await createLicenseAction({
                device_name: licDeviceName,
                device_prefix: licPrefix,
              });
              setLicMsg({ text: `✅ كود التفعيل الجديد: ${res.activation_code}` });
              setLicDeviceName("");
            } catch (err) {
              setLicMsg({ text: err instanceof Error ? err.message : "خطأ", error: true });
            } finally {
              setLicLoading(false);
            }
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs text-muted mb-1">اسم الجهاز / الفرع</label>
            <input
              value={licDeviceName}
              onChange={(e) => setLicDeviceName(e.target.value)}
              required
              placeholder="مثال: كاشير فرع المعادي 1"
              className="w-full border border-line px-3 py-2 text-sm"
            />
          </div>
          <div className="w-32">
            <label className="block text-xs text-muted mb-1">بادئة الفواتير</label>
            <input
              value={licPrefix}
              onChange={(e) => setLicPrefix(e.target.value)}
              required
              placeholder="P1"
              className="w-full border border-line px-3 py-2 text-sm font-mono uppercase"
            />
          </div>
          <button
            type="submit"
            disabled={licLoading}
            className="px-4 py-2 bg-black text-white text-sm font-medium cursor-pointer disabled:opacity-50"
          >
            {licLoading ? "جاري التوليد..." : "+ توليد كود تفعيل"}
          </button>
        </form>

        {licMsg && (
          <div
            className={`p-3 text-sm border ${
              licMsg.error
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-800"
            }`}
          >
            {licMsg.text}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-t border-line">
            <thead>
              <tr className="text-muted border-b border-line">
                <th className="px-3 py-2">كود التفعيل</th>
                <th className="px-3 py-2">اسم الجهاز</th>
                <th className="px-3 py-2">البادئة</th>
                <th className="px-3 py-2">Device ID</th>
                <th className="px-3 py-2">الحالة</th>
                <th className="px-3 py-2">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {licenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-muted">
                    لا توجد أكواد تفعيل مسجلة بعد
                  </td>
                </tr>
              ) : (
                licenses.map((lic) => (
                  <tr key={lic.id} className="border-b border-line/50">
                    <td className="px-3 py-2 font-mono font-semibold select-all">
                      {lic.activation_code}
                    </td>
                    <td className="px-3 py-2">{lic.device_name}</td>
                    <td className="px-3 py-2 font-mono">{lic.device_prefix}</td>
                    <td className="px-3 py-2 font-mono">{lic.device_id || "—"}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          lic.status === "active"
                            ? "bg-emerald-100 text-emerald-800"
                            : lic.status === "unpaired"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {lic.status}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {lic.status !== "revoked" && (
                        <button
                          type="button"
                          onClick={() => revokeLicenseAction(lic.id)}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          إلغاء الترخيص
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
