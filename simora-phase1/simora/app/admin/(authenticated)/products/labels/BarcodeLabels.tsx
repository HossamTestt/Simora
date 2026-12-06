"use client";

import { useState } from "react";
import type { Lang } from "@/lib/i18n";
import { barcodeToSVG } from "@/lib/code128";
import { ean13ToSVG, isValidEan13 } from "@/lib/ean13";

interface LabelVariant {
  id: string;
  sku: string | null;
  barcode: string;
  size: string | null;
  color: string | null;
  stock: number;
  price: number;
  product_name_en: string;
  product_name_ar: string;
}

type LabelTemplate = "50x30" | "40x25" | "a4_3x8";

export default function BarcodeLabels({
  variants,
  shopName = "SIMORA",
  logoUrl = null,
  lang = "ar",
}: {
  variants: LabelVariant[];
  shopName?: string;
  logoUrl?: string | null;
  lang?: Lang;
}) {
  const isAr = lang === "ar";
  const t = (ar: string, en: string) => (isAr ? ar : en);
  const [template, setTemplate] = useState<LabelTemplate>("50x30");
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const v of variants) {
      init[v.id] = Math.max(1, Math.min(20, v.stock > 0 ? v.stock : 1));
    }
    return init;
  });
  const [search, setSearch] = useState("");
  const [printHistory, setPrintHistory] = useState<Array<{ time: string; template: string; count: number }>>([]);

  const filtered = variants.filter((v) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      v.product_name_ar.toLowerCase().includes(q) ||
      v.product_name_en.toLowerCase().includes(q) ||
      (v.sku || "").toLowerCase().includes(q) ||
      v.barcode.toLowerCase().includes(q)
    );
  });

  const expandedLabels: LabelVariant[] = [];
  for (const v of filtered) {
    const qty = Math.max(0, Math.min(200, quantities[v.id] ?? 0));
    for (let i = 0; i < qty; i++) {
      expandedLabels.push(v);
    }
  }

  function handlePrint(single?: LabelVariant) {
    if (single) {
      const prev = { ...quantities };
      const onlyOne: Record<string, number> = {};
      for (const v of variants) onlyOne[v.id] = v.id === single.id ? 1 : 0;
      setQuantities(onlyOne);
      setTimeout(() => {
        window.print();
        setQuantities(prev);
      }, 100);
      setPrintHistory((h) => [
        { time: new Date().toLocaleTimeString("ar-EG"), template, count: 1 },
        ...h.slice(0, 9),
      ]);
      return;
    }

    setPrintHistory((h) => [
      { time: new Date().toLocaleTimeString("ar-EG"), template, count: expandedLabels.length },
      ...h.slice(0, 9),
    ]);
    window.print();
  }

  function renderBarcodeSvg(code: string) {
    if (isValidEan13(code)) {
      return ean13ToSVG(code, { height: template === "40x25" ? 28 : 38, moduleWidth: 1.3 }) || "";
    }
    return barcodeToSVG(code, { height: template === "40x25" ? 28 : 38, moduleWidth: 1.3 });
  }

  const labelSizeStyle =
    template === "50x30"
      ? { width: "50mm", height: "30mm" }
      : template === "40x25"
      ? { width: "40mm", height: "25mm" }
      : { width: "63mm", height: "33mm" };

  return (
    <>
      <style>{`
        @media print {
          body > * { display: none !important; }
          #barcode-print-area {
            display: ${template === "a4_3x8" ? "grid" : "flex"} !important;
            flex-wrap: wrap !important;
            grid-template-columns: repeat(3, 1fr) !important;
            gap: ${template === "a4_3x8" ? "4mm" : "2mm"} !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="space-y-6">
        <div className="no-print pb-4 border-b border-line flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display tracking-wider">
              {t("طباعة ملصقات الباركود", "Print Barcode Labels")}
            </h1>
            <p className="text-xs text-muted mt-1">
              {expandedLabels.length} {t("ملصق جاهز للطباعة", "labels ready")} (
              {template === "50x30"
                ? t("50×30 مم", "50×30 mm")
                : template === "40x25"
                ? t("40×25 مم", "40×25 mm")
                : "A4 3×8"}
              )
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as LabelTemplate)}
              className="h-10 px-3 border border-line bg-white text-xs font-medium"
            >
              <option value="50x30">{t("ملصق حراري 50×30 مم", "Thermal Label 50×30 mm")}</option>
              <option value="40x25">{t("ملصق حراري 40×25 مم", "Thermal Label 40×25 mm")}</option>
              <option value="a4_3x8">{t("ورق A4 (3×8 ملصقات)", "A4 Sheet (3×8 Labels)")}</option>
            </select>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("بحث بالاسم / SKU / الباركود...", "Search name / SKU / barcode...")}
              className="h-10 px-3 border border-line bg-white text-xs w-52"
            />
            <button
              onClick={() => handlePrint()}
              disabled={expandedLabels.length === 0}
              className="h-10 px-6 bg-black text-white hover:bg-gold text-xs uppercase tracking-widest font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              🖨 {t("طباعة", "Print")} ({expandedLabels.length})
            </button>
          </div>
        </div>

        {/* Quantity controls */}
        {filtered.length > 0 && (
          <div className="no-print bg-white border border-line p-4 max-h-60 overflow-y-auto">
            <div className="text-xs font-semibold mb-2">تحديد الكمية لكل صنف (الافتراضي حسب رصيد المخزون):</div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {filtered.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 border border-line p-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{v.product_name_ar || v.product_name_en}</div>
                    <div className="text-[10px] text-muted font-mono truncate">
                      {v.sku} · {[v.size, v.color].filter(Boolean).join("/")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={quantities[v.id] ?? 0}
                      onChange={(e) =>
                        setQuantities((prev) => ({
                          ...prev,
                          [v.id]: Math.max(0, parseInt(e.target.value || "0", 10)),
                        }))
                      }
                      className="w-14 h-7 border border-line text-center font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handlePrint(v)}
                      title="طباعة ملصق واحد"
                      className="px-2 h-7 border border-line hover:bg-sand/30 text-[10px] cursor-pointer"
                    >
                      1×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Live Print Preview */}
        {expandedLabels.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-line text-xs text-muted">
            لا توجد أصناف محددة للطباعة.
          </div>
        ) : (
          <div
            id="barcode-print-area"
            className={template === "a4_3x8" ? "grid grid-cols-3 gap-3" : "flex flex-wrap gap-3"}
          >
            {expandedLabels.slice(0, 120).map((v, idx) => (
              <div
                key={`${v.id}-${idx}`}
                style={labelSizeStyle}
                className="border border-line bg-white p-1.5 flex flex-col items-center justify-between text-center overflow-hidden"
              >
                <div className="w-full flex items-center justify-between text-[8px] font-bold px-1">
                  <span className="flex items-center gap-1 min-w-0">
                    {logoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logoUrl} alt={shopName} className="h-3 w-auto object-contain shrink-0" />
                    )}
                    <span className="uppercase tracking-wide font-extrabold truncate">{shopName}</span>
                  </span>
                  <span className="font-mono shrink-0">{v.price.toLocaleString()} EGP</span>
                </div>
                <div className="font-semibold text-[10px] leading-tight truncate w-full px-1" dir="rtl">
                  {v.product_name_ar || v.product_name_en}
                </div>
                {(v.size || v.color || v.sku) && (
                  <div className="text-[8px] text-stone-600 truncate max-w-full px-1">
                    {[v.size, v.color].filter(Boolean).join(" / ")}
                    {v.sku ? `${v.size || v.color ? " · " : ""}${v.sku}` : ""}
                  </div>
                )}
                <div
                  className="my-0.5"
                  dangerouslySetInnerHTML={{ __html: renderBarcodeSvg(v.barcode) }}
                />
                <div className="text-[8px] font-mono tracking-widest leading-none">{v.barcode}</div>
              </div>
            ))}
          </div>
        )}

        {printHistory.length > 0 && (
          <div className="no-print bg-white border border-line p-4 text-xs">
            <div className="font-semibold mb-2">سجل الطباعة في هذه الجلسة:</div>
            <div className="flex flex-wrap gap-3 text-muted">
              {printHistory.map((h, i) => (
                <span key={i} className="px-2 py-1 border border-line">
                  {h.time} · {h.template} · {h.count} ملصق
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
