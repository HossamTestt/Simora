"use client";

import { useState, useRef } from "react";
import * as XLSX from "xlsx";
import {
  importProductsBatchAction,
  undoImportBatchAction,
  type ParsedRow,
} from "./actions";
import {
  detectColumnMapping,
  validateAndNormalizeRows,
  type CanonicalImportField,
  type NormalizedImportRow,
} from "@/lib/import-parser";

interface ImportBatchRecord {
  id: string;
  file_name: string;
  total_rows: number;
  imported_count: number;
  auto_completed_count: number;
  rejected_count: number;
  status: string;
  created_at: string;
}

const FIELD_LABELS: Array<{ key: CanonicalImportField; label: string; required?: boolean }> = [
  { key: "name_ar", label: "اسم المنتج (عربي) *", required: true },
  { key: "name_en", label: "اسم المنتج (إنجليزي)" },
  { key: "price", label: "سعر البيع *", required: true },
  { key: "sale_price", label: "سعر العرض" },
  { key: "cost_price", label: "سعر التكلفة" },
  { key: "category", label: "القسم / الفئة" },
  { key: "size", label: "المقاس" },
  { key: "color", label: "اللون" },
  { key: "stock", label: "الكمية / الرصيد" },
  { key: "sku", label: "SKU" },
  { key: "barcode", label: "الباركود (EAN-13)" },
];

const BATCH_SIZE = 100;

export default function ImportManager({
  initialBatches = [],
}: {
  initialBatches?: ImportBatchRecord[];
}) {
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Partial<Record<CanonicalImportField, string>>>({});
  const [validated, setValidated] = useState<NormalizedImportRow[]>([]);
  const [batches, setBatches] = useState<ImportBatchRecord[]>(initialBatches);

  const [importing, setImporting] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);

  const [progress, setProgress] = useState({ done: 0, total: 0, imported: 0, errors: [] as string[] });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setStatusMsg(null);
    setProgress({ done: 0, total: 0, imported: 0, errors: [] });

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array", raw: false });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });

    if (json.length === 0) {
      setStatusMsg("الملف فارغ أو لا يحتوي على صفوف صالحة.");
      return;
    }

    const detectedHeaders = Object.keys(json[0]);
    const autoMap = detectColumnMapping(detectedHeaders);
    setHeaders(detectedHeaders);
    setRawRows(json.slice(0, 10000)); // cap at 10,000 rows safely
    setMapping(autoMap);
    setValidated(validateAndNormalizeRows(json.slice(0, 10000), autoMap));
  }

  function updateMapping(field: CanonicalImportField, col: string) {
    const next = { ...mapping, [field]: col || undefined };
    setMapping(next);
    if (rawRows.length > 0) {
      setValidated(validateAndNormalizeRows(rawRows, next));
    }
  }

  const readyRows = validated.filter((r) => r.status === "ready");
  const autoRows = validated.filter((r) => r.status === "auto_completed");
  const rejectedRows = validated.filter((r) => r.status === "rejected");
  const validToImport = [...readyRows, ...autoRows];

  async function startImport() {
    if (validToImport.length === 0) return;
    setImporting(true);
    setPaused(false);
    pausedRef.current = false;
    cancelledRef.current = false;
    setStatusMsg(null);

    const batchId = crypto.randomUUID();
    const total = validToImport.length;
    let done = 0;
    let totalImported = 0;
    const allErrors: string[] = [];

    setProgress({ done: 0, total, imported: 0, errors: [] });

    for (let start = 0; start < total; start += BATCH_SIZE) {
      while (pausedRef.current && !cancelledRef.current) {
        await new Promise((r) => setTimeout(r, 250));
      }
      if (cancelledRef.current) break;

      const slice = validToImport.slice(start, start + BATCH_SIZE);
      const payload: ParsedRow[] = slice.map((r) => ({
        product_name_ar: r.name_ar,
        product_name_en: r.name_en,
        category_slug: r.category,
        price: r.price,
        sale_price: r.sale_price,
        cost_price: r.cost_price,
        sku: r.sku || undefined,
        barcode: r.barcode || undefined,
        size: r.size,
        color: r.color,
        stock: r.stock,
      }));

      const res = await importProductsBatchAction(payload, {
        fileName: fileName || "import.xlsx",
        batchId,
      });

      done += slice.length;
      totalImported += res.imported;
      if (res.errors.length > 0) allErrors.push(...res.errors);
      setProgress({ done, total, imported: totalImported, errors: [...allErrors] });
    }

    setImporting(false);
    setStatusMsg(
      cancelledRef.current
        ? `تم إيقاف الاستيراد مؤقتاً بعد معالجة ${done} صف (تم حفظ ${totalImported} منتج).`
        : `✓ اكتمل الاستيراد: تم حفظ ${totalImported} صنف بنجاح عبر سجل حركات المخزون.`
    );

    if (!cancelledRef.current) {
      setBatches((prev) => [
        {
          id: batchId,
          file_name: fileName || "import.xlsx",
          total_rows: validated.length,
          imported_count: totalImported,
          auto_completed_count: autoRows.length,
          rejected_count: rejectedRows.length + allErrors.length,
          status: allErrors.length > 0 ? "partial" : "completed",
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
  }

  function downloadTemplate() {
    const ws = XLSX.utils.json_to_sheet([
      {
        "اسم المنتج": "تيشيرت قطن أوفر سايز",
        "الاسم بالانجليزي": "Oversized Cotton T-Shirt",
        "القسم": "تيشيرتات",
        "سعر البيع": 450,
        "سعر التكلفة": 220,
        "المقاس": "L",
        "اللون": "أسود",
        "الكمية": 25,
        "SKU": "",
        "الباركود": "",
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Products");
    XLSX.writeFile(wb, "simora-import-template.xlsx");
  }

  function downloadRejectedCsv() {
    if (rejectedRows.length === 0) return;
    const rows = rejectedRows.map((r) => ({
      Row: r.rowIndex,
      Name: r.name_ar || r.name_en,
      Price: r.price,
      SKU: r.sku,
      Barcode: r.barcode,
      Errors: r.errors.join(" | "),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rejected");
    XLSX.writeFile(wb, `rejected-rows-${Date.now()}.csv`);
  }

  async function handleUndoBatch(batchId: string) {
    if (!confirm("هل تريد التراجع الآمن عن هذه الدفعة؟ سيتم تسجيل حركات مخزون عكسية (Compensating Movements).")) {
      return;
    }
    const res = await undoImportBatchAction(batchId);
    if (res.ok) {
      setBatches((prev) => prev.map((b) => (b.id === batchId ? { ...b, status: "undone" } : b)));
      setStatusMsg(`✓ تم التراجع الآمن وعكس ${res.reversed} حركة مخزون.`);
    } else {
      setStatusMsg(`خطأ في التراجع: ${res.error}`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-line">
        <div>
          <h1 className="text-2xl font-display tracking-wider">استيراد وتصدير المنتجات والمخزون</h1>
          <p className="text-xs text-muted mt-1">
            يدعم XLSX / XLS / CSV حتى 10,000 صف · معالجة دفعية ذكية · توليد تلقائي للـ SKU و EAN-13
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadTemplate}
            className="px-4 py-2 text-xs border border-line bg-white hover:bg-sand/30 font-medium cursor-pointer"
          >
            ⬇ تحميل قالب Excel عربي
          </button>
          <a
            href="/api/admin/export/catalog"
            className="px-4 py-2 text-xs border border-line bg-white hover:bg-sand/30 font-medium"
          >
            ⬇ تصدير الكتالوج
          </a>
          <a
            href="/api/admin/export/stock"
            className="px-4 py-2 text-xs border border-line bg-white hover:bg-sand/30 font-medium"
          >
            ⬇ شيت جرد المخزون
          </a>
        </div>
      </div>

      {/* File Upload */}
      <div className="bg-white border border-line p-6 space-y-4">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          1. اختر ملف Excel أو CSV
        </label>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileSelect}
          className="block w-full text-xs text-stone-700 file:me-4 file:py-2 file:px-4 file:border file:border-line file:bg-black file:text-white file:text-xs file:cursor-pointer"
        />
        <p className="text-[11px] text-muted">
          الحقول الإلزامية فقط: <strong>اسم المنتج</strong> و<strong>سعر البيع</strong>. باقي الحقول (SKU، الباركود، القسم، المقاس، اللون، الكمية) تُستكمل تلقائياً بأمان.
        </p>
      </div>

      {/* Column Mapping */}
      {headers.length > 0 && (
        <div className="bg-white border border-line p-6 space-y-4">
          <h2 className="text-sm font-semibold">2. مطابقة الأعمدة (تم الكشف التلقائي)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {FIELD_LABELS.map((f) => (
              <div key={f.key}>
                <label className="block text-[11px] text-muted mb-1">{f.label}</label>
                <select
                  value={mapping[f.key] || ""}
                  onChange={(e) => updateMapping(f.key, e.target.value)}
                  className="w-full h-9 px-2 border border-line text-xs bg-white"
                >
                  <option value="">-- غير مربوط --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dry-run Preview */}
      {validated.length > 0 && (
        <div className="bg-white border border-line p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">3. معاينة الفحص المسبق (Dry-Run)</h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                جاهز: {readyRows.length}
              </span>
              <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                سيُستكمل تلقائياً: {autoRows.length}
              </span>
              <span className="px-2.5 py-1 bg-rose-50 text-rose-800 border border-rose-200 font-medium">
                مرفوض: {rejectedRows.length}
              </span>
            </div>
          </div>

          {rejectedRows.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
              <span>يوجد {rejectedRows.length} صف مرفوض (لن يوقف استيراد باقي الصفوف السليمة).</span>
              <button
                type="button"
                onClick={downloadRejectedCsv}
                className="px-3 py-1 bg-rose-700 text-white text-xs cursor-pointer"
              >
                ⬇ تحميل الصفوف المرفوضة وأسبابها
              </button>
            </div>
          )}

          <div className="overflow-x-auto max-h-72 border border-line">
            <table className="w-full text-xs text-start">
              <thead className="bg-sand/30 border-b border-line sticky top-0">
                <tr>
                  <th className="p-2 text-start">#</th>
                  <th className="p-2 text-start">المنتج</th>
                  <th className="p-2 text-start">السعر</th>
                  <th className="p-2 text-start">SKU</th>
                  <th className="p-2 text-start">الكمية</th>
                  <th className="p-2 text-start">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {validated.slice(0, 50).map((r) => (
                  <tr key={r.rowIndex}>
                    <td className="p-2 font-mono">{r.rowIndex}</td>
                    <td className="p-2">{r.name_ar || "—"}</td>
                    <td className="p-2 font-mono">{r.price}</td>
                    <td className="p-2 font-mono">{r.sku || "(تلقائي)"}</td>
                    <td className="p-2 font-mono">{r.stock}</td>
                    <td className="p-2">
                      {r.status === "ready" && <span className="text-emerald-700 font-semibold">جاهز</span>}
                      {r.status === "auto_completed" && (
                        <span className="text-amber-700">تلقائي ({r.autoCompletedFields.join(", ")})</span>
                      )}
                      {r.status === "rejected" && (
                        <span className="text-rose-700">{r.errors.join("؛ ")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Progress & Actions */}
          {progress.total > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>التقدم: {progress.done} / {progress.total}</span>
                <span>تم استيراد: {progress.imported}</span>
              </div>
              <div className="w-full h-2 bg-stone-200">
                <div
                  className="h-2 bg-black transition-all"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
              {statusMsg}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={importing || validToImport.length === 0}
              onClick={startImport}
              className="px-6 py-2.5 bg-black text-white text-xs font-semibold hover:bg-gold disabled:opacity-50 cursor-pointer"
            >
              {importing ? "جارٍ الاستيراد..." : `بدء استيراد ${validToImport.length} صنف`}
            </button>
            {importing && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    pausedRef.current = !pausedRef.current;
                    setPaused(pausedRef.current);
                  }}
                  className="px-4 py-2.5 border border-line text-xs cursor-pointer"
                >
                  {paused ? "▶ استئناف" : "⏸ إيقاف مؤقت"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cancelledRef.current = true;
                  }}
                  className="px-4 py-2.5 border border-rose-300 text-rose-700 text-xs cursor-pointer"
                >
                  ✖ إلغاء
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Import History */}
      {batches.length > 0 && (
        <div className="bg-white border border-line p-6 space-y-3">
          <h2 className="text-sm font-semibold">سجل دفعات الاستيراد والتراجع الآمن</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-sand/30 border-b border-line">
                <tr>
                  <th className="p-2 text-start">الملف</th>
                  <th className="p-2 text-start">تم استيراده</th>
                  <th className="p-2 text-start">مرفوض</th>
                  <th className="p-2 text-start">الحالة</th>
                  <th className="p-2 text-start">التاريخ</th>
                  <th className="p-2 text-start">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="p-2 font-medium">{b.file_name}</td>
                    <td className="p-2 font-mono">{b.imported_count}</td>
                    <td className="p-2 font-mono">{b.rejected_count}</td>
                    <td className="p-2">{b.status}</td>
                    <td className="p-2 font-mono">{new Date(b.created_at).toLocaleString("ar-EG")}</td>
                    <td className="p-2">
                      {b.status !== "undone" && (
                        <button
                          type="button"
                          onClick={() => handleUndoBatch(b.id)}
                          className="text-rose-700 underline text-xs cursor-pointer"
                        >
                          تراجع آمن
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
