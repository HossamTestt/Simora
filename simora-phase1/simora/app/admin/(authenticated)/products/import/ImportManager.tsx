"use client";

import { useState, useCallback, useRef } from "react";
import { importProductsAction, importOpeningStockAction } from "./actions";
import type { ParsedRow, StockRow } from "./actions";

// ─── RFC 4180 CSV Parser ─────────────────────────────────────────────────────
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  // Normalise line endings
  const s = text.replace(/\r\n?/g, "\n").trimEnd();

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        field = "";
        rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);

  return rows;
}

function csvToObjects(raw: string[][]): Record<string, string>[] {
  if (raw.length < 2) return [];
  // Strip UTF-8 BOM from first header cell
  const headers = raw[0].map((h, i) =>
    i === 0 ? h.replace(/^\uFEFF/, "").trim() : h.trim()
  );
  return raw.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (row[i] ?? "").trim();
    });
    return obj;
  });
}

// ─── Validation ───────────────────────────────────────────────────────────────
interface ProductValidated {
  row: Record<string, string>;
  parsed: ParsedRow | null;
  errors: string[];
}

function validateProducts(objects: Record<string, string>[]): ProductValidated[] {
  const skuSeen = new Map<string, number>();
  return objects.map((row, idx) => {
    const errors: string[] = [];

    const name_en = row["product_name_en"]?.trim() || "";
    const priceStr = row["price"]?.trim() || "";
    const sku = row["sku"]?.trim() || "";

    if (!name_en) errors.push("product_name_en is required");

    const price = parseFloat(priceStr);
    if (!priceStr || isNaN(price) || price <= 0) errors.push("price must be a number > 0");

    if (!sku) {
      errors.push("sku is required");
    } else {
      const existing = skuSeen.get(sku);
      if (existing !== undefined) {
        errors.push(`sku "${sku}" duplicated (first at row ${existing + 1})`);
      } else {
        skuSeen.set(sku, idx);
      }
    }

    if (errors.length > 0) return { row, parsed: null, errors };

    const salePriceStr = row["sale_price"]?.trim();
    const costPriceStr = row["cost_price"]?.trim();
    const stockStr = row["stock"]?.trim();

    return {
      row,
      parsed: {
        product_name_en: name_en,
        product_name_ar: row["product_name_ar"]?.trim() || undefined,
        category_slug: row["category_slug"]?.trim() || undefined,
        price,
        sale_price: salePriceStr ? parseFloat(salePriceStr) : null,
        cost_price: costPriceStr ? parseFloat(costPriceStr) : null,
        sku,
        barcode: row["barcode"]?.trim() || undefined,
        size: row["size"]?.trim() || undefined,
        color: row["color"]?.trim() || undefined,
        stock: stockStr ? parseInt(stockStr, 10) : 0,
      },
      errors: [],
    };
  });
}

interface StockValidated {
  row: Record<string, string>;
  parsed: StockRow | null;
  errors: string[];
}

function validateStock(objects: Record<string, string>[]): StockValidated[] {
  return objects.map((row) => {
    const errors: string[] = [];

    const variant_id = row["variant_id"]?.trim() || "";
    const sku = row["sku"]?.trim() || "";
    const new_stock_str = row["new_stock"]?.trim() || "";

    if (!variant_id && !sku) errors.push("variant_id or sku is required");

    const new_stock = parseInt(new_stock_str, 10);
    if (!new_stock_str || isNaN(new_stock) || new_stock < 0)
      errors.push("new_stock must be an integer >= 0");

    if (errors.length > 0) return { row, parsed: null, errors };

    return {
      row,
      parsed: {
        variant_id: variant_id || undefined,
        sku: sku || undefined,
        new_stock,
        reason: row["reason"]?.trim() || "CSV import",
      },
      errors: [],
    };
  });
}

// ─── Component ────────────────────────────────────────────────────────────────
type TabId = "products" | "stock";

export default function ImportManager() {
  const [tab, setTab] = useState<TabId>("products");
  const [fileName, setFileName] = useState("");
  const [productValidated, setProductValidated] = useState<ProductValidated[]>([]);
  const [stockValidated, setStockValidated] = useState<StockValidated[]>([]);
  const [status, setStatus] = useState<{ type: "idle" | "success" | "error"; message: string }>({
    type: "idle",
    message: "",
  });
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFileName("");
    setProductValidated([]);
    setStockValidated([]);
    setStatus({ type: "idle", message: "" });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleTabChange = (t: TabId) => {
    setTab(t);
    reset();
  };

  const handleFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setFileName(file.name);
      setStatus({ type: "idle", message: "" });

      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = ev.target?.result as string;
        const rawRows = parseCSV(text);
        const objects = csvToObjects(rawRows);

        if (tab === "products") {
          setProductValidated(validateProducts(objects));
          setStockValidated([]);
        } else {
          setStockValidated(validateStock(objects));
          setProductValidated([]);
        }
      };
      reader.readAsText(file, "utf-8");
    },
    [tab]
  );

  const productErrors = productValidated.some((r) => r.errors.length > 0);
  const stockErrors = stockValidated.some((r) => r.errors.length > 0);
  const hasPreview =
    tab === "products" ? productValidated.length > 0 : stockValidated.length > 0;
  const hasErrors = tab === "products" ? productErrors : stockErrors;
  const canImport = hasPreview && !hasErrors && !importing;

  const handleImport = async () => {
    setImporting(true);
    setStatus({ type: "idle", message: "" });
    try {
      if (tab === "products") {
        const rows = productValidated
          .map((v) => v.parsed)
          .filter((p): p is ParsedRow => p !== null);
        const result = await importProductsAction(rows);
        if (result.success) {
          setStatus({ type: "success", message: `✓ Imported ${result.imported} variant(s) successfully.` });
        } else {
          setStatus({
            type: "error",
            message: `Imported ${result.imported}, but ${result.errors.length} error(s):\n${result.errors.join("\n")}`,
          });
        }
      } else {
        const rows = stockValidated
          .map((v) => v.parsed)
          .filter((p): p is StockRow => p !== null);
        const result = await importOpeningStockAction(rows);
        if (result.success) {
          setStatus({ type: "success", message: `✓ Updated stock for ${result.imported} variant(s).` });
        } else {
          setStatus({
            type: "error",
            message: `Updated ${result.imported}, but ${result.errors.length} error(s):\n${result.errors.join("\n")}`,
          });
        }
      }
    } catch (err) {
      setStatus({
        type: "error",
        message: err instanceof Error ? err.message : "Unexpected error during import",
      });
    } finally {
      setImporting(false);
    }
  };

  // Preview columns for products
  const productPreviewCols = [
    "product_name_en",
    "product_name_ar",
    "sku",
    "price",
    "size",
    "color",
    "stock",
  ];
  // Preview columns for stock
  const stockPreviewCols = ["variant_id", "sku", "new_stock", "reason"];

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="border-b border-line flex gap-0">
        {(["products", "stock"] as TabId[]).map((t) => (
          <button
            key={t}
            onClick={() => handleTabChange(t)}
            className={`px-6 py-2.5 text-xs uppercase tracking-wider font-medium transition-colors border-b-2 ${
              tab === t
                ? "border-black text-black"
                : "border-transparent text-muted hover:text-black"
            }`}
          >
            {t === "products" ? "Products & Variants" : "Opening Stock"}
          </button>
        ))}
      </div>

      {/* Instructions */}
      <div className="bg-sand/30 border border-line p-4 text-xs text-stone-700 space-y-1">
        {tab === "products" ? (
          <>
            <p className="font-semibold mb-2">Products & Variants CSV format:</p>
            <p>
              <span className="font-mono bg-white px-1">Required columns:</span>{" "}
              product_name_en, price, sku
            </p>
            <p>
              <span className="font-mono bg-white px-1">Optional columns:</span>{" "}
              product_name_ar, category_slug, sale_price, cost_price, barcode, size, color, stock
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold mb-2">Opening Stock CSV format:</p>
            <p>
              <span className="font-mono bg-white px-1">Required columns:</span>{" "}
              variant_id OR sku, new_stock
            </p>
            <p>
              <span className="font-mono bg-white px-1">Optional columns:</span> reason
            </p>
          </>
        )}
      </div>

      {/* File Upload */}
      <div>
        <label className="block text-[11px] uppercase tracking-wider text-muted mb-2">
          Select CSV File
        </label>
        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFile}
            className="block text-xs text-stone-700 file:mr-3 file:py-2 file:px-4 file:border-0 file:text-xs file:font-medium file:bg-black file:text-white hover:file:bg-gold file:transition-colors file:cursor-pointer"
          />
          {fileName && (
            <span className="text-xs text-muted font-mono truncate max-w-[200px]">{fileName}</span>
          )}
        </div>
      </div>

      {/* Status Message */}
      {status.type !== "idle" && (
        <div
          className={`p-4 text-xs whitespace-pre-line border ${
            status.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          {status.message}
        </div>
      )}

      {/* Preview Table */}
      {hasPreview && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs uppercase tracking-wider font-semibold">
              Preview (first 10 rows)
            </h3>
            <span className="text-xs text-muted">
              {tab === "products" ? productValidated.length : stockValidated.length} row(s) parsed
              {hasErrors && (
                <span className="ml-2 text-rose-600 font-medium">
                  —{" "}
                  {tab === "products"
                    ? productValidated.filter((r) => r.errors.length > 0).length
                    : stockValidated.filter((r) => r.errors.length > 0).length}{" "}
                  with errors
                </span>
              )}
            </span>
          </div>

          <div className="border border-line overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-sand/20 border-b border-line text-[10px] uppercase tracking-wider text-muted">
                  <th className="py-2 px-3 text-start font-semibold w-8">#</th>
                  {(tab === "products" ? productPreviewCols : stockPreviewCols).map((col) => (
                    <th key={col} className="py-2 px-3 text-start font-semibold">
                      {col}
                    </th>
                  ))}
                  <th className="py-2 px-3 text-start font-semibold">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tab === "products"
                  ? productValidated.slice(0, 10).map((v, i) => (
                      <tr
                        key={i}
                        className={v.errors.length > 0 ? "bg-rose-50" : "hover:bg-sand/10"}
                      >
                        <td className="py-2 px-3 text-muted font-mono">{i + 1}</td>
                        {productPreviewCols.map((col) => (
                          <td key={col} className="py-2 px-3 font-mono whitespace-nowrap">
                            {v.row[col] ?? "—"}
                          </td>
                        ))}
                        <td className="py-2 px-3 text-rose-700">
                          {v.errors.length > 0 ? v.errors.join("; ") : ""}
                        </td>
                      </tr>
                    ))
                  : stockValidated.slice(0, 10).map((v, i) => (
                      <tr
                        key={i}
                        className={v.errors.length > 0 ? "bg-rose-50" : "hover:bg-sand/10"}
                      >
                        <td className="py-2 px-3 text-muted font-mono">{i + 1}</td>
                        {stockPreviewCols.map((col) => (
                          <td key={col} className="py-2 px-3 font-mono whitespace-nowrap">
                            {v.row[col] ?? "—"}
                          </td>
                        ))}
                        <td className="py-2 px-3 text-rose-700">
                          {v.errors.length > 0 ? v.errors.join("; ") : ""}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import Button */}
      <div className="flex items-center gap-4">
        <button
          onClick={handleImport}
          disabled={!canImport}
          className={`h-10 px-6 text-xs uppercase tracking-wider font-medium transition-colors ${
            canImport
              ? "bg-black text-white hover:bg-gold cursor-pointer"
              : "bg-stone-200 text-stone-400 cursor-not-allowed"
          }`}
        >
          {importing ? "Importing…" : "Import"}
        </button>
        {!canImport && hasPreview && hasErrors && (
          <span className="text-xs text-rose-600">Fix all errors before importing.</span>
        )}
        {!hasPreview && (
          <span className="text-xs text-muted">Upload a CSV file to preview before importing.</span>
        )}
      </div>
    </div>
  );
}
