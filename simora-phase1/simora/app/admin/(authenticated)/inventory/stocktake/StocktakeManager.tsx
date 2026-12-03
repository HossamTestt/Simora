"use client";

import { useState, useRef } from "react";
import { reconcileStocktakeAction } from "./actions";

interface VariantRow {
  id: string;
  sku: string | null;
  barcode: string | null;
  size: string | null;
  color: string | null;
  stock: number;
  product_name_ar: string;
  product_name_en: string;
}

export default function StocktakeManager({ variants }: { variants: VariantRow[] }) {
  const [sessionName, setSessionName] = useState(`جرد ${new Date().toLocaleDateString("ar-EG")}`);
  const [scanCode, setScanCode] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [lastMsg, setLastMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleScan(e: React.FormEvent) {
    e.preventDefault();
    const q = scanCode.trim().toLowerCase();
    if (!q) return;
    const match = variants.find(
      (v) => (v.barcode || "").toLowerCase() === q || (v.sku || "").toLowerCase() === q
    );
    if (!match) {
      setLastMsg(`✗ لم يتم العثور على باركود / SKU: ${scanCode}`);
    } else {
      setCounts((prev) => ({ ...prev, [match.id]: (prev[match.id] ?? 0) + 1 }));
      setLastMsg(`✓ ${match.product_name_ar || match.product_name_en} (${match.sku}) — المعدود: ${(counts[match.id] ?? 0) + 1}`);
    }
    setScanCode("");
    inputRef.current?.focus();
  }

  const countedVariants = variants.filter((v) => counts[v.id] !== undefined);
  const discrepancies = countedVariants.filter((v) => (counts[v.id] ?? 0) !== v.stock);

  async function handleReconcile() {
    if (countedVariants.length === 0) return;
    if (!confirm(`سيتم اعتماد الجرد وتحديث رصيد ${discrepancies.length} صنف عبر سجل حركات المخزون. هل أنت متأكد؟`)) {
      return;
    }
    setSaving(true);
    try {
      const payload = countedVariants.map((v) => ({
        variant_id: v.id,
        expected_qty: v.stock,
        counted_qty: counts[v.id] ?? 0,
      }));
      const res = await reconcileStocktakeAction(payload, sessionName);
      if (res.ok) {
        setLastMsg(`✓ تم اعتماد الجرد وتسوية ${res.adjusted} صنف في سجل المخزون.`);
        setCounts({});
      } else {
        setLastMsg(`✗ خطأ: ${res.error}`);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display tracking-wider">الجرد بالباركود (Stocktake)</h1>
          <p className="text-xs text-muted mt-1">
            امسح الباركود أو أدخل كود SKU لمقارنة الرصيد الفعلي بالرصيد المسجل واعتماد التسوية في سجل الحركات.
          </p>
        </div>
        <button
          type="button"
          disabled={saving || countedVariants.length === 0}
          onClick={handleReconcile}
          className="px-5 py-2.5 bg-black text-white text-xs font-semibold hover:bg-gold disabled:opacity-50 cursor-pointer"
        >
          {saving ? "جارٍ الاعتماد..." : `اعتماد الجرد (${discrepancies.length} فروقات)`}
        </button>
      </div>

      <div className="bg-white border border-line p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-[11px] text-muted mb-1">اسم جلسة الجرد</label>
          <input
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            className="w-full h-10 px-3 border border-line text-xs"
          />
        </div>
        <form onSubmit={handleScan} className="md:col-span-2 flex gap-2 items-end">
          <div className="flex-1">
            <label className="block text-[11px] text-muted mb-1">مسح الباركود أو كتابة SKU</label>
            <input
              ref={inputRef}
              type="text"
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value)}
              placeholder="Scan barcode or type SKU..."
              autoFocus
              className="w-full h-10 px-3 border border-line text-xs font-mono"
            />
          </div>
          <button type="submit" className="h-10 px-5 bg-black text-white text-xs font-semibold cursor-pointer">
            + إضافة
          </button>
        </form>
      </div>

      {lastMsg && (
        <div className="p-3 bg-sand/30 border border-line text-xs font-medium">{lastMsg}</div>
      )}

      <div className="bg-white border border-line overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-sand/30 border-b border-line">
            <tr>
              <th className="p-3 text-start">المنتج</th>
              <th className="p-3 text-start">SKU</th>
              <th className="p-3 text-center">المسجل</th>
              <th className="p-3 text-center">المعدود فعلياً</th>
              <th className="p-3 text-center">الفرق</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {countedVariants.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted">
                  ابدأ بمسح الباركود لظهور الأصناف هنا.
                </td>
              </tr>
            ) : (
              countedVariants.map((v) => {
                const counted = counts[v.id] ?? 0;
                const diff = counted - v.stock;
                return (
                  <tr key={v.id}>
                    <td className="p-3 font-medium">
                      {v.product_name_ar || v.product_name_en}{" "}
                      <span className="text-muted text-[11px]">
                        {[v.size, v.color].filter(Boolean).join("/")}
                      </span>
                    </td>
                    <td className="p-3 font-mono">{v.sku}</td>
                    <td className="p-3 text-center font-mono">{v.stock}</td>
                    <td className="p-3 text-center">
                      <input
                        type="number"
                        min={0}
                        value={counted}
                        onChange={(e) =>
                          setCounts((prev) => ({
                            ...prev,
                            [v.id]: Math.max(0, parseInt(e.target.value || "0", 10)),
                          }))
                        }
                        className="w-16 h-8 border border-line text-center font-mono"
                      />
                    </td>
                    <td
                      className={`p-3 text-center font-mono font-bold ${
                        diff === 0 ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {diff > 0 ? `+${diff}` : diff}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
