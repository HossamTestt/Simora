"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { StaffRole } from "@/lib/auth/staff";
import type { EnabledModules } from "@/lib/settings";
import type { Lang } from "@/lib/i18n";
import { logoutAction } from "../actions";
import Brand911Logo from "@/components/Brand911Logo";

interface AdminNavProps {
  brand: string;
  userEmail?: string;
  role: StaffRole;
  fullName: string | null;
  isPlatformAdmin?: boolean;
  modules?: EnabledModules;
  lang?: Lang;
}

export default function AdminNav({
  brand,
  userEmail,
  role,
  fullName,
  isPlatformAdmin = false,
  modules = { storefront: true, pos: true, shipping: true, promotions: true, reviews: true },
  lang = "ar",
}: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isPrivileged = role === "owner" || role === "admin";
  const isAr = lang === "ar";

  function toggleLanguage() {
    const nextLang = isAr ? "en" : "ar";
    document.cookie = `lang=${nextLang}; path=/; max-age=31536000; SameSite=Lax`;
    router.refresh();
  }

  const coreItems = [
    {
      href: "/admin",
      label: isAr ? "لوحة التحكم" : "Dashboard",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
        </svg>
      ),
    },
    ...(modules.storefront
      ? [
          {
            href: "/admin/orders",
            label: isAr ? "الطلبات الإلكترونية" : "Online Orders",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
            ),
          },
        ]
      : []),
    {
      href: "/admin/products",
      label: isAr ? "المنتجات" : "Products",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
          <line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
      ),
    },
    {
      href: "/admin/products/import",
      label: isAr ? "استيراد المنتجات" : "Import Products",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
      ),
    },
    {
      href: "/api/admin/export/catalog",
      label: isAr ? "تصدير الكتالوج" : "Export Catalog",
      external: true,
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      ),
    },
    {
      href: "/admin/categories",
      label: isAr ? "الأقسام" : "Categories",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <line x1="3" y1="6" x2="3.01" y2="6" />
          <line x1="3" y1="12" x2="3.01" y2="12" />
          <line x1="3" y1="18" x2="3.01" y2="18" />
        </svg>
      ),
    },
    {
      href: "/admin/products/labels",
      label: isAr ? "طباعة ملصقات الباركود" : "Print Barcode Labels",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="18" height="18" rx="1" />
          <path d="M7 7h2v10H7zM11 7h1v10h-1zM14 7h1v10h-1zM17 7h0.5v10H17z" />
        </svg>
      ),
    },
    {
      href: "/admin/inventory",
      label: isAr ? "المخزون والجرد" : "Inventory & Stock",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      ),
    },
    {
      href: "/admin/inventory/stocktake",
      label: isAr ? "الجرد بالباركود" : "Barcode Stocktake",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      ),
    },
    {
      href: "/admin/inventory/ledger",
      label: isAr ? "سجل حركات المخزون" : "Stock Ledger",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
          <polyline points="10 9 9 9 8 9" />
        </svg>
      ),
    },
    {
      href: "/admin/inventory/discrepancies",
      label: isAr ? "تقرير التناقضات" : "Discrepancies",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      ),
    },
    {
      href: "/admin/transfers",
      label: isAr ? "طلبات النقل بين الفروع" : "Branch Transfers",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <polyline points="17 1 21 5 17 9" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <polyline points="7 23 3 19 7 15" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
      ),
    },
    ...(modules.reviews
      ? [
          {
            href: "/admin/reviews",
            label: isAr ? "التقييمات" : "Reviews",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            ),
          },
        ]
      : []),
    {
      href: "/admin/customers",
      label: isAr ? "العملاء" : "Customers",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
  ];

  const privilegedItems = [
    ...(modules.promotions
      ? [
          {
            href: "/admin/promotions",
            label: isAr ? "العروض والخصومات" : "Promotions & Campaigns",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            ),
          },
        ]
      : []),
    {
      href: "/admin/reports",
      label: isAr ? "التقارير المالية والأرباح" : "Financial Reports & P&L",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      ),
    },
    {
      href: "/admin/expenses",
      label: isAr ? "المصروفات التشغيلية" : "Expenses",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <line x1="6" y1="12" x2="18" y2="12" />
        </svg>
      ),
    },
    ...(modules.shipping
      ? [
          {
            href: "/admin/shipping",
            label: isAr ? "مناطق وأسعار الشحن" : "Shipping Zones",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="1" y="3" width="15" height="13" />
                <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                <circle cx="5.5" cy="18.5" r="2.5" />
                <circle cx="18.5" cy="18.5" r="2.5" />
              </svg>
            ),
          },
        ]
      : []),
    ...(modules.pos
      ? [
          {
            href: "/admin/devices",
            label: isAr ? "أجهزة الكاشير والفروع" : "POS Devices & Staff",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            ),
          },
        ]
      : []),
    ...(isPlatformAdmin
      ? [
          {
            href:
              (process.env.NEXT_PUBLIC_PLATFORM_URL || "https://911ts.vercel.app").replace(/\/+$/, "") +
              "/platform/tenants",
            external: true,
            label: isAr ? "إدارة المنصة والمتاجر" : "Platform Tenants",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            ),
          },
        ]
      : []),
    {
      href: "/admin/branches",
      label: isAr ? "الفروع وتحويلات المخزون" : "Branches & Transfers",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
        </svg>
      ),
    },
    {
      href: "/admin/audit",
      label: isAr ? "سجل التدقيق والرقابة" : "Security Audit Log",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
    {
      href: "/admin/settings",
      label: isAr ? "إعدادات المتجر والنظام" : "Store Settings",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  const navSections = [
    {
      title: isAr ? "العمليات الأساسية" : "Core Operations",
      items: coreItems,
    },
    ...(isPrivileged && privilegedItems.length > 0
      ? [
          {
            title: isAr ? "الإدارة والتحكم" : "Management & Config",
            items: privilegedItems,
          },
        ]
      : []),
  ];

  return (
    <>
      {/* Mobile Top Bar */}
      <div className="lg:hidden bg-white border-b border-line px-4 h-14 flex items-center justify-between sticky top-0 z-40">
        <button
          onClick={() => setMobileOpen(true)}
          className="p-1.5 text-stone-700 hover:text-black focus:outline-none"
          aria-label={isAr ? "فتح القائمة" : "Open navigation menu"}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <span className="font-display font-medium tracking-wider text-sm truncate px-2">
          {brand} {isAr ? "الإدارة" : "ADMIN"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLanguage}
            className="px-2 py-1 text-[11px] font-semibold border border-line text-stone-700 hover:text-black hover:bg-sand/30 cursor-pointer"
          >
            {isAr ? "EN" : "عربي"}
          </button>
          {modules.storefront && (
            <Link href="/" target="_blank" className="text-xs text-muted hover:text-black whitespace-nowrap">
              {isAr ? "المتجر ↗" : "Store ↗"}
            </Link>
          )}
        </div>
      </div>

      {/* Backdrop for Mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 start-0 w-64 bg-white border-e border-line z-50 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen
            ? "translate-x-0"
            : isAr
            ? "translate-x-full lg:translate-x-0"
            : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Brand Header */}
        <div className="h-20 border-b border-line px-5 flex items-center justify-between bg-[#0A0A0A] text-white">
          <div className="min-w-0">
            <Link href="/admin" className="font-display text-lg tracking-[0.2em] font-semibold block truncate text-[#D4AF37]">
              {brand}
            </Link>
            <div className="mt-1">
              <Brand911Logo variant="compact" theme="dark" />
            </div>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-stone-400 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* User Card */}
        <div className="p-4 border-b border-line bg-sand/20">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold truncate text-black">
              {fullName || userEmail?.split("@")[0] || (isAr ? "الموظف" : "Staff")}
            </span>
            <span
              className={`text-[9px] uppercase tracking-wider px-1.5 py-0.5 font-bold ${
                role === "owner"
                  ? "bg-amber-100 text-amber-800 border border-amber-300"
                  : role === "admin"
                  ? "bg-blue-100 text-blue-800 border border-blue-300"
                  : "bg-stone-100 text-stone-700 border border-stone-300"
              }`}
            >
              {role === "owner" ? (isAr ? "مالك" : "Owner") : role === "admin" ? (isAr ? "مشرف" : "Admin") : (isAr ? "موظف" : "Staff")}
            </span>
          </div>
          <div className="text-[11px] text-muted truncate">{userEmail}</div>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-6">
          {navSections.map((section) => (
            <div key={section.title}>
              <div className="px-3 text-[10px] uppercase tracking-[0.2em] text-muted font-bold mb-2">
                {section.title}
              </div>
              <ul className="space-y-1">
                {section.items.map((item) => {
                  const navItem = item as typeof item & { external?: boolean };
                  const isActive = navItem.external
                    ? false
                    : item.href === "/admin"
                    ? pathname === "/admin"
                    : pathname.startsWith(item.href);
                  const linkClass = `flex items-center gap-3 px-3 py-2 text-xs transition-colors rounded-none ${
                    isActive
                      ? "bg-black text-white font-medium shadow-sm"
                      : "text-stone-700 hover:bg-sand/40 hover:text-black"
                  }`;
                  return (
                    <li key={item.href}>
                      {navItem.external ? (
                        <a
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={linkClass}
                        >
                          <span className="text-stone-500">{item.icon}</span>
                          <span>{item.label}</span>
                        </a>
                      ) : (
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={linkClass}
                        >
                          <span className={isActive ? "text-gold" : "text-stone-500"}>{item.icon}</span>
                          <span>{item.label}</span>
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Footer Actions */}
        <div className="p-4 border-t border-line bg-white space-y-2">
          <button
            type="button"
            onClick={toggleLanguage}
            className="flex items-center justify-between w-full px-3 py-2 text-xs border border-line text-stone-700 hover:bg-sand/20 transition-colors cursor-pointer"
          >
            <span>{isAr ? "اللغة / Language" : "Language / اللغة"}</span>
            <span className="font-bold text-black">{isAr ? "English" : "العربية"}</span>
          </button>
          {modules.storefront && (
            <Link
              href="/"
              target="_blank"
              className="flex items-center justify-between w-full px-3 py-2 text-xs border border-line text-stone-700 hover:bg-sand/20 transition-colors"
            >
              <span>{isAr ? "واجهة متجر العملاء" : "Customer Storefront"}</span>
              <span>↗</span>
            </Link>
          )}
          <form action={logoutAction}>
            <button
              type="submit"
              className="w-full h-9 flex items-center justify-center gap-2 text-xs tracking-wider uppercase text-rose-700 border border-rose-200 hover:bg-rose-50 transition-colors font-medium cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
