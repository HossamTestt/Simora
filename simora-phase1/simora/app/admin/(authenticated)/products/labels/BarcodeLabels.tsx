"use client";

import { barcodeToSVG } from "@/lib/code128";

interface LabelVariant {
  id: string;
  sku: string | null;
  barcode: string;
  size: string | null;
  color: string | null;
  product_name_en: string;
  product_name_ar: string;
}

interface BarcodeLabelsProps {
  variants: LabelVariant[];
}

export default function BarcodeLabels({ variants }: BarcodeLabelsProps) {
  function handlePrint() {
    window.print();
  }

  return (
    <>
      {/* Print-only styles injected via a style tag */}
      <style>{`
        @media print {
          body > * { display: none !important; }
          #barcode-print-area { display: grid !important; }
          #print-btn { display: none !important; }
        }
      `}</style>

      <div className="space-y-6">
        <div className="pb-4 border-b border-line flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-display tracking-wider">Barcode Label Sheet</h1>
            <p className="text-xs text-muted mt-1">
              {variants.length} label{variants.length !== 1 ? "s" : ""} ready to print
            </p>
          </div>
          <button
            id="print-btn"
            onClick={handlePrint}
            className="h-10 px-6 bg-black text-white hover:bg-gold text-xs uppercase tracking-widest font-medium transition-colors flex items-center gap-2"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            Print Labels
          </button>
        </div>

        {variants.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-line text-xs text-muted">
            No variants with barcodes found. Add barcodes to product variants first.
          </div>
        ) : (
          <div
            id="barcode-print-area"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4"
          >
            {variants.map((v) => {
              const svgString = barcodeToSVG(v.barcode, { height: 50, moduleWidth: 1.5 });
              return (
                <div
                  key={v.id}
                  className="border border-line p-3 bg-white flex flex-col items-center gap-1 text-center"
                >
                  <div className="font-semibold text-xs leading-tight">{v.product_name_en}</div>
                  {v.product_name_ar && (
                    <div className="text-[10px] text-muted font-arabic" dir="rtl">
                      {v.product_name_ar}
                    </div>
                  )}
                  {(v.size || v.color) && (
                    <div className="text-[10px] text-stone-500">
                      {[v.size, v.color].filter(Boolean).join(" / ")}
                    </div>
                  )}
                  {v.sku && (
                    <div className="text-[10px] font-mono text-muted">{v.sku}</div>
                  )}
                  {/* Barcode SVG */}
                  <div
                    className="mt-1"
                    dangerouslySetInnerHTML={{ __html: svgString }}
                  />
                  <div className="text-[10px] font-mono tracking-wider">{v.barcode}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
