"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { StaffRole } from "@/lib/auth/staff";
import type { EnabledModules } from "@/lib/settings";
import type { Lang } from "@/lib/i18n";
import { logoutAction } from "../actions";
import Brand911Logo from "@/components/Brand911Logo";
import NavSearch from "./NavSearch";
import { buildAdminNav, findActiveHref, NAV_COLLAPSE_COOKIE, NAV_RAIL_COOKIE } from "./navConfig";

interface AdminShellProps {
  brand: string;
  userEmail?: string;
  role: StaffRole;
  fullName: string | null;
  isPlatformAdmin?: boolean;
  modules?: EnabledModules;
  lang?: Lang;
  themeVars: Record<string, string>;
  initialRail?: boolean;
  initialCollapsed?: string[];
  /** Count badges keyed by nav href (e.g. pending orders). */
  badges?: Record<string, number>;
  children: ReactNode;
}


function savePref(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/admin; max-age=31536000; SameSite=Lax`;
}
const DEFAULT_MODULES: EnabledModules = { storefront: true, pos: true, shipping: true, promotions: true, reviews: true };

export default function AdminShell({
  brand,
  userEmail,
  role,
  fullName,
  isPlatformAdmin = false,
  modules = DEFAULT_MODULES,
  lang = "ar",
  themeVars,
  initialRail = false,
  initialCollapsed = [],
  badges = {},
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isAr = lang === "ar";
  const t = (v: { ar: string; en: string }) => (isAr ? v.ar : v.en);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initialCollapsed.map((id) => [id, true]))
  );
  // Desktop-only compact mode: a slim icon rail (labels move to native tooltips).
  const [rail, setRail] = useState(initialRail);

  const groups = useMemo(
    () => buildAdminNav({ role, modules, isPlatformAdmin }),
    [role, modules, isPlatformAdmin]
  );
  const activeHref = findActiveHref(groups, pathname);
  const activeGroup = groups.find((g) => g.items.some((i) => i.href === activeHref));
  const activeItem = activeGroup?.items.find((i) => i.href === activeHref);

  // Close the mobile drawer on Escape (links close it on click).
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  function toggleGroup(id: string) {
    setCollapsed((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      savePref(
        NAV_COLLAPSE_COOKIE,
        Object.keys(next)
          .filter((k) => next[k])
          .join(",")
      );
      return next;
    });
  }

  function toggleRail() {
    setRail((prev) => {
      savePref(NAV_RAIL_COOKIE, prev ? "0" : "1");
      return !prev;
    });
  }

  function toggleLanguage() {
    const nextLang = isAr ? "en" : "ar";
    document.cookie = `lang=${nextLang}; path=/; max-age=31536000; SameSite=Lax`;
    router.refresh();
  }

  const displayName = fullName || userEmail?.split("@")[0] || (isAr ? "الموظف" : "Staff");
  const initials = displayName.trim().slice(0, 1).toUpperCase();
  const roleLabel =
    role === "owner" ? (isAr ? "مالك" : "Owner") : role === "admin" ? (isAr ? "مشرف" : "Admin") : isAr ? "موظف" : "Staff";

  const drawerHidden = isAr ? "translate-x-full" : "-translate-x-full";

  return (
    <div
      className="admin-shell min-h-screen flex overflow-x-hidden"
      dir={isAr ? "rtl" : "ltr"}
      style={themeVars as CSSProperties}
    >
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      {/* ── Sidebar ─────────────────────────────────────────── */}
      <aside
        className={`fixed top-0 bottom-0 start-0 z-50 w-[264px] bg-[#0A0A0A] text-white flex flex-col transition-[transform,width] duration-200 lg:translate-x-0 lg:top-3 lg:bottom-3 lg:start-3 lg:rounded-[24px] lg:shadow-2xl lg:shadow-black/20 ${
          rail ? "lg:w-[76px]" : ""
        } ${mobileOpen ? "translate-x-0" : drawerHidden}`}
        data-rail={rail ? "true" : undefined}
        aria-label={isAr ? "القائمة الرئيسية" : "Main navigation"}
      >
        {/* Brand */}
        <div
          className={`h-16 px-5 flex items-center justify-between gap-3 border-b border-white/[0.06] ${
            rail ? "lg:px-0 lg:justify-center" : ""
          }`}
        >
          <Link href="/admin" className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 shrink-0 rounded-[10px] flex items-center justify-center text-sm font-extrabold"
              style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
            >
              {brand.trim().slice(0, 1).toUpperCase() || "S"}
            </span>
            <span className={`min-w-0 ${rail ? "lg:hidden" : ""}`}>
              <span className="block truncate text-[15px] font-bold tracking-[0.14em]" style={{ color: "var(--brand)" }}>
                {brand}
              </span>
              <span className="block text-[10px] text-white/45 tracking-wide">{isAr ? "لوحة الإدارة" : "Admin Console"}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10"
            aria-label={isAr ? "إغلاق القائمة" : "Close menu"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Nav groups */}
        <nav className={`adm-scroll flex-1 overflow-y-auto px-3 py-4 space-y-4 ${rail ? "lg:px-2.5" : ""}`}>
          {groups.map((group) => {
            // In rail mode every group is shown (icons only); collapse applies to the full sidebar.
            const isCollapsed = !rail && collapsed[group.id] && group.id !== activeGroup?.id;
            return (
              <div key={group.id}>
                {rail && <div className="hidden lg:block mx-3 mb-2 h-px bg-white/10" aria-hidden="true" />}
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={`w-full flex items-center justify-between px-3 mb-1 h-7 text-[11px] font-semibold text-white/40 hover:text-white/70 transition-colors ${
                    rail ? "lg:hidden" : ""
                  }`}
                  aria-expanded={!isCollapsed}
                >
                  <span>{t(group.label)}</span>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className={`transition-transform ${isCollapsed ? (isAr ? "rotate-90" : "-rotate-90") : ""}`}
                    aria-hidden="true"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                {!isCollapsed && (
                  <ul className="space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = item.href === activeHref;
                      const cls = `relative flex items-center gap-3 h-10 px-3 rounded-xl text-[13px] transition-colors ${
                        rail ? "lg:justify-center lg:px-0" : ""
                      } ${
                        isActive
                          ? "bg-white/[0.09] text-white font-semibold"
                          : "text-white/65 hover:text-white hover:bg-white/[0.05]"
                      }`;
                      const inner = (
                        <>
                          {isActive && (
                            <span
                              className={`absolute inset-y-2 start-0 w-[3px] rounded-full ${rail ? "lg:start-[-10px]" : ""}`}
                              style={{ background: "var(--brand)" }}
                              aria-hidden="true"
                            />
                          )}
                          <span style={isActive ? { color: "var(--brand)" } : undefined} className="shrink-0">
                            {item.icon}
                          </span>
                          <span className={`truncate ${rail ? "lg:sr-only" : ""}`}>{t(item.label)}</span>
                          {!!badges[item.href] && (
                            <span
                              className={`ms-auto min-w-[22px] h-[20px] px-1.5 rounded-full text-[11px] font-bold tabular-nums flex items-center justify-center ${
                                rail ? "lg:absolute lg:top-0.5 lg:end-0.5 lg:min-w-[18px] lg:h-[18px] lg:text-[10px] lg:px-1" : ""
                              }`}
                              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
                              aria-label={isAr ? `${badges[item.href]} يحتاج متابعة` : `${badges[item.href]} need attention`}
                            >
                              {badges[item.href] > 99 ? "99+" : badges[item.href]}
                            </span>
                          )}
                          {item.external && !rail && (
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="ms-auto opacity-50 rtl:-scale-x-100"
                              aria-hidden="true"
                            >
                              <path d="M7 17L17 7M8 7h9v9" />
                            </svg>
                          )}
                        </>
                      );
                      return (
                        <li key={item.href}>
                          {item.external ? (
                            <a
                              href={item.href}
                              className={cls}
                              title={rail ? t(item.label) : undefined}
                              onClick={() => setMobileOpen(false)}
                            >
                              {inner}
                            </a>
                          ) : (
                            <Link
                              href={item.href}
                              className={cls}
                              title={rail ? t(item.label) : undefined}
                              onClick={() => setMobileOpen(false)}
                              aria-current={isActive ? "page" : undefined}>
                              {inner}
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>

        {/* User + sign out */}
        <div className={`p-3 border-t border-white/[0.06] ${rail ? "lg:px-2" : ""}`}>
          <button
            type="button"
            onClick={toggleRail}
            className={`hidden lg:flex w-full items-center gap-3 h-9 mb-2 px-3 rounded-xl text-[12px] text-white/50 hover:text-white hover:bg-white/[0.05] transition-colors ${
              rail ? "justify-center px-0" : ""
            }`}
            aria-label={rail ? (isAr ? "توسيع القائمة" : "Expand sidebar") : isAr ? "تصغير القائمة" : "Collapse sidebar"}
            title={rail ? (isAr ? "توسيع القائمة" : "Expand sidebar") : isAr ? "تصغير القائمة" : "Collapse sidebar"}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className={`shrink-0 ${rail ? "rotate-180" : ""} rtl:-scale-x-100`}
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="M9 3v18M16 10l-2 2 2 2" />
            </svg>
            {!rail && <span>{isAr ? "تصغير القائمة" : "Collapse"}</span>}
          </button>
          <div
            className={`flex items-center gap-3 p-2 rounded-xl bg-white/[0.04] ${rail ? "lg:flex-col lg:p-1.5 lg:gap-1.5" : ""}`}
          >
            <span className="w-9 h-9 shrink-0 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold">
              {initials}
            </span>
            <span className={`min-w-0 flex-1 ${rail ? "lg:hidden" : ""}`}>
              <span className="flex items-center gap-2">
                <span className="truncate text-[13px] font-semibold">{displayName}</span>
                <span
                  className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md"
                  style={{ background: "color-mix(in srgb, var(--brand) 18%, transparent)", color: "var(--brand-light)" }}
                >
                  {roleLabel}
                </span>
              </span>
              <span className="block truncate text-[11px] text-white/45">
                {userEmail}
              </span>
            </span>
            <form action={logoutAction}>
              <button
                type="submit"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white/50 hover:text-rose-300 hover:bg-white/10 transition-colors"
                aria-label={isAr ? "تسجيل الخروج" : "Sign out"}
                title={isAr ? "تسجيل الخروج" : "Sign out"}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="rtl:-scale-x-100"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </form>
          </div>
          <div className={`mt-3 px-2 opacity-70 ${rail ? "lg:hidden" : ""}`}>
            <Brand911Logo variant="compact" theme="dark" />
          </div>
        </div>
      </aside>

      {/* ── Main column ─────────────────────────────────────── */}
      <div
        className={`flex-1 min-w-0 flex flex-col min-h-screen transition-[margin] duration-200 ${
          rail ? "lg:ms-[88px]" : "lg:ms-[276px]"
        }`}
      >
        <header className="sticky top-0 z-30 h-16 bg-white/60 backdrop-blur-xl border-b border-white/70 lg:bg-transparent lg:border-transparent lg:backdrop-blur-md">
          <div className="h-full max-w-7xl mx-auto px-4 md:px-8 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-10 h-10 -ms-2 rounded-lg flex items-center justify-center text-ink hover:bg-sand"
              aria-label={isAr ? "فتح القائمة" : "Open menu"}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            <nav
              aria-label={isAr ? "المسار" : "Breadcrumb"}
              className="min-w-0 hidden md:flex items-center gap-2 text-[13px] shrink-0"
            >
              {activeGroup && (
                <>
                  <span className="hidden sm:inline text-muted truncate">{t(activeGroup.label)}</span>
                  <span className="hidden sm:inline text-line" aria-hidden="true">
                    /
                  </span>
                </>
              )}
              <span className="font-semibold text-ink truncate">
                {activeItem ? t(activeItem.label) : isAr ? "لوحة الإدارة" : "Admin"}
              </span>
            </nav>

            <div className="flex-1 min-w-0 flex justify-center">
              <NavSearch groups={groups} isAr={isAr} />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                className="h-9 px-3 rounded-lg border border-line bg-white text-[12px] font-semibold text-ink hover:bg-ivory transition-colors"
                aria-label={isAr ? "Switch to English" : "التبديل إلى العربية"}
              >
                {isAr ? "EN" : "عربي"}
              </button>
              {modules.storefront && (
                <Link
                  href="/"
                  target="_blank"
                  className="hidden sm:inline-flex h-9 px-3 items-center gap-1.5 rounded-lg border border-line bg-white text-[12px] font-semibold text-ink hover:bg-ivory transition-colors"
                >
                  {isAr ? "المتجر" : "Storefront"}
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="rtl:-scale-x-100"
                    aria-hidden="true"
                  >
                    <path d="M7 17L17 7M8 7h9v9" />
                  </svg>
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto min-w-0">{children}</main>
      </div>
    </div>
  );
}
