// ============================================================
// Per-tenant brand theme (white-label colours)
// ------------------------------------------------------------
// Stored in the tenant's `settings` row with key `brand_theme` as
// { primary, primary_light, accent } (each #RRGGBB). The POS reads the same
// row through pos_catalog_snapshot (apps/pos/src/lib/theme.ts), so a change
// in Dashboard settings re-skins both apps after the next POS sync.
// ============================================================

export interface BrandTheme {
  primary: string;
  primaryLight: string;
  accent: string;
}

export const DEFAULT_BRAND_THEME: BrandTheme = {
  primary: "#D4AF37",
  primaryLight: "#F2D675",
  accent: "#1677FF",
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v.trim());
}

/** Accepts anything (a settings value, form input) and keeps only valid #RRGGBB colours. */
export function parseBrandTheme(raw: unknown): Partial<BrandTheme> {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object") return {};
  const r = value as Record<string, unknown>;
  const out: Partial<BrandTheme> = {};
  const primary = r.primary;
  const primaryLight = r.primary_light ?? r.primaryLight;
  const accent = r.accent;
  if (isHexColor(primary)) out.primary = primary.trim().toUpperCase();
  if (isHexColor(primaryLight)) out.primaryLight = primaryLight.trim().toUpperCase();
  if (isHexColor(accent)) out.accent = accent.trim().toUpperCase();
  return out;
}

export function resolveBrandTheme(raw: unknown): BrandTheme {
  return { ...DEFAULT_BRAND_THEME, ...parseBrandTheme(raw) };
}

/** Storage shape (snake_case, matches what the POS parser accepts). */
export function toStoredBrandTheme(theme: BrandTheme) {
  return { primary: theme.primary, primary_light: theme.primaryLight, accent: theme.accent };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Dark or white text, whichever reads better on the given background. */
export function readableOn(hex: string): string {
  return luminance(hex) > 0.4 ? "#0A0A0A" : "#FFFFFF";
}

/** Darkens a colour until it reaches WCAG AA (4.5:1) as text on white. */
export function textOnLight(hex: string): string {
  let rgb = hexToRgb(hex);
  let out = rgbToHex(rgb);
  for (let i = 0; i < 24 && contrastRatio(out, "#FFFFFF") < 4.5; i++) {
    rgb = rgb.map((c) => Math.round(c * 0.88)) as [number, number, number];
    out = rgbToHex(rgb);
  }
  return out;
}

/** CSS custom properties applied on the admin shell root. */
export function brandThemeCssVars(theme: BrandTheme): Record<string, string> {
  return {
    "--brand": theme.primary,
    "--brand-light": theme.primaryLight,
    "--brand-ink": readableOn(theme.primary),
    "--brand-text": textOnLight(theme.primary),
    "--accent": theme.accent,
    "--accent-ink": readableOn(theme.accent),
    "--accent-text": textOnLight(theme.accent),
  };
}
