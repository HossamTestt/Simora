"use client";

import { useState } from "react";
import { DEFAULT_BRAND_THEME, isHexColor, readableOn, type BrandTheme } from "@/lib/brand-theme";

const FIELDS: { key: keyof BrandTheme; name: string; label: string; hint: string }[] = [
  { key: "primary", name: "brand_theme_primary", label: "Primary (gold)", hint: "Buttons, highlights, charts" },
  { key: "primaryLight", name: "brand_theme_primary_light", label: "Primary light", hint: "Text on dark surfaces" },
  { key: "accent", name: "brand_theme_accent", label: "Accent (blue)", hint: "Links, focus rings, info" },
];

/**
 * White-label colours for this tenant. Saved as the `brand_theme` setting and
 * shared by the Dashboard and the POS (POS picks it up on its next catalog sync).
 */
export default function BrandThemeFields({ initial }: { initial: BrandTheme }) {
  const [theme, setTheme] = useState<BrandTheme>(initial);

  const set = (key: keyof BrandTheme, value: string) => setTheme((t) => ({ ...t, [key]: value }));
  const safe = (key: keyof BrandTheme) => (isHexColor(theme[key]) ? theme[key] : DEFAULT_BRAND_THEME[key]);

  return (
    <div className="bg-white border border-line p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Brand colours · ألوان البراند</h2>
          <p className="text-xs text-muted mt-1">
            Applied to this Dashboard and the POS for this branch. The POS updates after its next sync.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTheme(DEFAULT_BRAND_THEME)}
          className="h-9 px-3 border border-line text-xs font-semibold text-ink hover:bg-ivory cursor-pointer"
        >
          Reset to 911 default
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {FIELDS.map((f) => {
          const valid = isHexColor(theme[f.key]);
          return (
            <div key={f.key}>
              <label htmlFor={f.name} className="block text-[12px] font-semibold text-ink mb-1">
                {f.label}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${f.label} picker`}
                  value={safe(f.key).toLowerCase()}
                  onChange={(e) => set(f.key, e.target.value.toUpperCase())}
                  className="w-10 h-10 p-0.5 border border-line rounded-lg cursor-pointer bg-white"
                />
                <input
                  id={f.name}
                  name={f.name}
                  type="text"
                  inputMode="text"
                  dir="ltr"
                  value={theme[f.key]}
                  onChange={(e) => set(f.key, e.target.value.trim())}
                  pattern="#[0-9a-fA-F]{6}"
                  maxLength={7}
                  required
                  aria-invalid={!valid}
                  className={`flex-1 h-10 px-3 border text-xs font-mono uppercase ${valid ? "border-line" : "border-rose-400"}`}
                />
              </div>
              <p className={`text-[11px] mt-1 ${valid ? "text-muted" : "text-rose-700"}`}>
                {valid ? f.hint : "Use the format #RRGGBB"}
              </p>
            </div>
          );
        })}
      </div>

      {/* Live preview */}
      <div className="rounded-xl bg-[#0A0A0A] p-4 flex flex-wrap items-center gap-3" aria-label="Preview">
        <span
          className="w-9 h-9 rounded-[10px] flex items-center justify-center text-sm font-extrabold"
          style={{ background: safe("primary"), color: readableOn(safe("primary")) }}
        >
          S
        </span>
        <span className="text-sm font-bold tracking-[0.14em]" style={{ color: safe("primary") }}>
          SIMORA
        </span>
        <span className="text-xs" style={{ color: safe("primaryLight") }}>
          Owner
        </span>
        <span
          className="ms-auto h-9 px-4 rounded-lg inline-flex items-center text-xs font-bold"
          style={{ background: safe("primary"), color: readableOn(safe("primary")) }}
        >
          Pay / دفع
        </span>
        <span
          className="h-9 px-4 rounded-lg inline-flex items-center text-xs font-bold"
          style={{ background: safe("accent"), color: readableOn(safe("accent")) }}
        >
          Link
        </span>
      </div>
    </div>
  );
}
