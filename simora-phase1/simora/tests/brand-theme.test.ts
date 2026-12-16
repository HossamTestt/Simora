import { describe, it, expect } from "vitest";
import {
  DEFAULT_BRAND_THEME,
  parseBrandTheme,
  resolveBrandTheme,
  toStoredBrandTheme,
  contrastRatio,
  textOnLight,
  readableOn,
  brandThemeCssVars,
} from "../lib/brand-theme";

describe("brand theme", () => {
  it("keeps only valid #RRGGBB colours", () => {
    expect(parseBrandTheme({ primary: "#c9a96e", accent: "red", primary_light: "#FFF" })).toEqual({
      primary: "#C9A96E",
    });
  });

  it("accepts JSON strings and camelCase keys", () => {
    expect(parseBrandTheme('{"primaryLight":"#112233"}')).toEqual({ primaryLight: "#112233" });
    expect(parseBrandTheme("not json")).toEqual({});
    expect(parseBrandTheme(null)).toEqual({});
  });

  it("rejects CSS injection attempts", () => {
    expect(parseBrandTheme({ primary: "#000000; background:url(x)" })).toEqual({});
  });

  it("falls back to 911 defaults", () => {
    expect(resolveBrandTheme(undefined)).toEqual(DEFAULT_BRAND_THEME);
    expect(resolveBrandTheme({ accent: "#00AA55" }).primary).toBe(DEFAULT_BRAND_THEME.primary);
  });

  it("round-trips through the stored shape the POS reads", () => {
    const t = resolveBrandTheme({ primary: "#123456", primary_light: "#ABCDEF", accent: "#FF0000" });
    expect(parseBrandTheme(toStoredBrandTheme(t))).toEqual(t);
  });

  it("produces readable text colours", () => {
    expect(contrastRatio(textOnLight("#D4AF37"), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textOnLight("#F2D675"), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(readableOn("#D4AF37")).toBe("#0A0A0A");
    expect(readableOn("#0A0A0A")).toBe("#FFFFFF");
    expect(brandThemeCssVars(DEFAULT_BRAND_THEME)["--brand"]).toBe("#D4AF37");
  });
});
