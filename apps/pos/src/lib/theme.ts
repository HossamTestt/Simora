// ============================================================
// Per-tenant theme (white-label)
// ------------------------------------------------------------
// Every screen reads colours from CSS custom properties, never from hex literals.
// Defaults come from brand.json (baked in at build time per client). The tenant's
// `brand_theme` setting, synced from the dashboard, overrides them at runtime.
// ============================================================
import brand from '../../brand.json';

export interface BrandTheme {
  primary: string;
  primaryLight: string;
  accent: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_THEME: BrandTheme = {
  primary: HEX.test(brand.primaryColor) ? brand.primaryColor : '#D4AF37',
  primaryLight: HEX.test(brand.lightGold) ? brand.lightGold : '#F2D675',
  accent: HEX.test(brand.accentBlue) ? brand.accentBlue : '#1677FF',
};

export const BRAND_NAME: string = brand.name || 'SIMORA';

/** Accepts unknown input (e.g. a settings row) and keeps only valid #RRGGBB colours. */
export function parseBrandTheme(raw: unknown): Partial<BrandTheme> {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<BrandTheme> = {};
  const pick = (v: unknown) => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : undefined);
  const primary = pick(r.primary);
  const primaryLight = pick(r.primary_light ?? r.primaryLight);
  const accent = pick(r.accent);
  if (primary) out.primary = primary;
  if (primaryLight) out.primaryLight = primaryLight;
  if (accent) out.accent = accent;
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Dark or light text, whichever reads better on the given background. */
export function readableOn(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#0A0A0A' : '#FFFFFF';
}

export function applyTheme(overrides: Partial<BrandTheme> = {}): void {
  if (typeof document === 'undefined') return;
  const t: BrandTheme = { ...DEFAULT_THEME, ...overrides };
  const [r, g, b] = hexToRgb(t.primary);
  const root = document.documentElement.style;
  root.setProperty('--brand', t.primary);
  root.setProperty('--brand-light', t.primaryLight);
  root.setProperty('--brand-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
  root.setProperty('--on-brand', readableOn(t.primary));
  root.setProperty('--accent', t.accent);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.primary);
}
