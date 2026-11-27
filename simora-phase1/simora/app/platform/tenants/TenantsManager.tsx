"use client";

import { useState } from "react";
import Link from "next/link";
import {
  createTenantAction,
  toggleTenantStatusAction,
  generateTenantLicenseAction,
  revokeTenantLicenseAction,
} from "./actions";

interface LicenseRow {
  id: string;
  tenant_id: string;
  activation_code: string;
  device_id: string | null;
  device_name: string;
  device_prefix: string;
  status: string;
  last_validated_at: string | null;
}

interface TenantRow {
  id: string;
  slug: string;
  name: string;
  status: string;
  created_at: string;
  plan_id: string;
  device_limit: number;
  licenses: LicenseRow[];
}

export default function TenantsManager({
  tenants,
  schemaReady,
}: {
  tenants: TenantRow[];
  schemaReady: boolean;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [planId, setPlanId] = useState<"starter" | "growth" | "enterprise">("growth");
  const [status, setStatus] = useState<"active" | "trial">("active");
  const [deviceLimit, setDeviceLimit] = useState("3");
  const [initialDeviceName, setInitialDeviceName] = useState("كاشير 1");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const res = await createTenantAction({
        name,
        slug,
        plan_id: planId,
        status,
        device_limit: Number(deviceLimit) || 1,
        initial_device_name: initialDeviceName,
        owner_email: ownerEmail,
      });
      setMsg({
        text: res.activation_code
          ? `✅ تم إنشاء المتجر بنجاح! كود التفعيل الأول: ${res.activation_code}`
          : "✅ تم إنشاء المتجر بنجاح",
      });
      setName("");
      setSlug("");
      setOwnerEmail("");
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "خطأ", error: true });
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateCode(tenantId: string) {
    const devName = window.prompt("اسم جهاز الكاشير (مثال: كاشير الفرع الرئيسي):", "POS-01");
    if (!devName) return;
    const prefix = window.prompt("بادئة الفواتير (مثال: P1):", "P1") || "P1";
    try {
      const res = await generateTenantLicenseAction({
        tenant_id: tenantId,
        device_name: devName,
        device_prefix: prefix,
      });
      setMsg({ text: `✅ كود التفعيل الجديد: ${res.activation_code}` });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "خطأ", error: true });
    }
  }

  return (
    <div className="min-h-screen bg-sand/20 p-6 md:p-10 text-black" dir="rtl">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/10 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              منصة SIMORA — إدارة المتاجر والتراخيص (Super Admin)
            </h1>
            <p className="text-sm text-black/60">
              إنشاء حسابات المتاجر، إدارة الباقات، وتوليد أكواد تفعيل أجهزة الكاشير
            </p>
          </div>
          <Link
            href="/admin"
            className="px-4 py-2 text-sm border border-black/20 hover:bg-black hover:text-white transition"
          >
            ← العودة للوحة التحكم
          </Link>
        </div>

        {!schemaReady && (
          <div className="p-4 bg-amber-50 border border-amber-300 text-amber-900 text-sm">
            ⚠ جداول Multi-Tenant SaaS غير مفعّلة بعد في Supabase. يرجى تشغيل ملف{" "}
            <code className="font-mono bg-amber-100 px-1">phase9_multi_tenant_saas.sql</code>{" "}
            في Supabase SQL Editor أولاً.
          </div>
        )}

        {msg && (
          <div
            className={`p-4 text-sm border ${
              msg.error
                ? "bg-red-50 border-red-300 text-red-800"
                : "bg-emerald-50 border-emerald-300 text-emerald-900"
            }`}
          >
            {msg.text}
          </div>
        )}

        {/* Create New Tenant */}
        <form
          onSubmit={handleCreateTenant}
          className="bg-white border border-black/10 p-6 space-y-4"
        >
          <h2 className="font-bold text-lg">إضافة متجر جديد (Provision Tenant)</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-black/60 mb-1">اسم المتجر</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="مثال: الباشا للملابس"
                className="w-full border border-black/20 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-black/60 mb-1">المعرف (Slug)</label>
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
                placeholder="al-basha"
                className="w-full border border-black/20 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-black/60 mb-1">إيميل المالك (اختياري)</label>
              <input
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@shop.com"
                className="w-full border border-black/20 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-black/60 mb-1">الباقة</label>
              <select
                value={planId}
                onChange={(e) => {
                  const p = e.target.value as "starter" | "growth" | "enterprise";
                  setPlanId(p);
                  setDeviceLimit(p === "starter" ? "1" : p === "growth" ? "3" : "50");
                }}
                className="w-full border border-black/20 px-3 py-2 text-sm"
              >
                <option value="starter">Starter (1 جهاز)</option>
                <option value="growth">Growth (3 أجهزة)</option>
                <option value="enterprise">Enterprise (50 جهاز)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-black/60 mb-1">الحد الأقصى للأجهزة</label>
              <input
                type="number"
                min="1"
                value={deviceLimit}
                onChange={(e) => setDeviceLimit(e.target.value)}
                className="w-full border border-black/20 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-black/60 mb-1">الحالة الأولية</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "trial")}
                className="w-full border border-black/20 px-3 py-2 text-sm"
              >
                <option value="active">نشط (Active)</option>
                <option value="trial">تجريبي 14 يوم (Trial)</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
            <div className="w-full md:w-72">
              <label className="block text-xs text-black/60 mb-1">
                توليد كود تفعيل أولي لجهاز:
              </label>
              <input
                value={initialDeviceName}
                onChange={(e) => setInitialDeviceName(e.target.value)}
                placeholder="كاشير 1"
                className="w-full border border-black/20 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !schemaReady}
              className="px-6 py-2.5 bg-black text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
            >
              {loading ? "جاري الإنشاء..." : "+ إنشاء متجر جديد"}
            </button>
          </div>
        </form>

        {/* Tenants List */}
        <div className="space-y-4">
          {tenants.map((t) => (
            <div key={t.id} className="bg-white border border-black/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-lg">{t.name}</span>
                    <span className="text-xs font-mono px-2 py-0.5 bg-black/5 text-black/70">
                      {t.slug}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 font-semibold ${
                        t.status === "active"
                          ? "bg-emerald-100 text-emerald-800"
                          : t.status === "trial"
                          ? "bg-blue-100 text-blue-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {t.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-xs text-black/50 mt-1">
                    الباقة: <strong>{t.plan_id}</strong> · حد الأجهزة:{" "}
                    <strong>{t.device_limit}</strong> · التراخيص النشطة:{" "}
                    <strong>
                      {t.licenses.filter((l) => l.status === "active").length}
                    </strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateCode(t.id)}
                    className="px-3 py-1.5 text-xs bg-black text-white cursor-pointer"
                  >
                    + توليد كود تفعيل POS
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleTenantStatusAction(t.id, t.status)}
                    className="px-3 py-1.5 text-xs border border-black/20 hover:bg-black/5 cursor-pointer"
                  >
                    {t.status === "suspended" ? "تفعيل المتجر" : "إيقاف مؤقت"}
                  </button>
                </div>
              </div>

              {t.licenses.length > 0 && (
                <div className="overflow-x-auto border-t border-black/10 pt-3">
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="text-black/50 border-b border-black/10">
                        <th className="py-1.5">كود التفعيل</th>
                        <th className="py-1.5">اسم الجهاز</th>
                        <th className="py-1.5">Device ID</th>
                        <th className="py-1.5">البادئة</th>
                        <th className="py-1.5">الحالة</th>
                        <th className="py-1.5">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.licenses.map((lic) => (
                        <tr key={lic.id} className="border-b border-black/5">
                          <td className="py-2 font-mono font-semibold select-all">
                            {lic.activation_code}
                          </td>
                          <td className="py-2">{lic.device_name}</td>
                          <td className="py-2 font-mono">{lic.device_id || "—"}</td>
                          <td className="py-2 font-mono">{lic.device_prefix}</td>
                          <td className="py-2">{lic.status}</td>
                          <td className="py-2">
                            {lic.status !== "revoked" && (
                              <button
                                type="button"
                                onClick={() => revokeTenantLicenseAction(lic.id)}
                                className="text-red-600 hover:underline cursor-pointer"
                              >
                                إلغاء الترخيص
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
