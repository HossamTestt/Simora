import type { ReactNode } from "react";
import type { StaffRole } from "@/lib/auth/staff";
import type { EnabledModules } from "@/lib/settings";

// ============================================================
// Admin navigation model.
// Visibility rules are unchanged from the previous flat nav:
//   - "core" items: every staff member
//   - "privileged" items: owner / admin only (pages also enforce this server-side)
//   - module flags hide items for disabled modules
// Only the grouping and presentation changed.
// ============================================================

// Sidebar UI preferences live in cookies so the server renders the right layout (no flash).
export const NAV_COLLAPSE_COOKIE = "adm_nav_collapsed";
export const NAV_RAIL_COOKIE = "adm_nav_rail";

export interface NavItem {
  href: string;
  label: { ar: string; en: string };
  icon: ReactNode;
  external?: boolean;
}

export interface NavGroup {
  id: string;
  label: { ar: string; en: string };
  items: NavItem[];
}

const I = ({ children }: { children: ReactNode }) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

const icons = {
  dashboard: (
    <I>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </I>
  ),
  reports: (
    <I>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 6-6" />
    </I>
  ),
  orders: (
    <I>
      <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
      <line x1="3" y1="6" x2="21" y2="6" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </I>
  ),
  customers: (
    <I>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </I>
  ),
  promotions: (
    <I>
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <path d="M9 9l6 6" />
      <circle cx="9.5" cy="14.5" r="0.5" />
      <circle cx="14.5" cy="9.5" r="0.5" />
    </I>
  ),
  reviews: (
    <I>
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </I>
  ),
  products: (
    <I>
      <path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" />
    </I>
  ),
  categories: (
    <I>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </I>
  ),
  import: (
    <I>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </I>
  ),
  export: (
    <I>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </I>
  ),
  barcode: (
    <I>
      <path d="M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14" />
    </I>
  ),
  inventory: (
    <I>
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </I>
  ),
  stocktake: (
    <I>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </I>
  ),
  ledger: (
    <I>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </I>
  ),
  discrepancies: (
    <I>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </I>
  ),
  transfers: (
    <I>
      <polyline points="17 1 21 5 17 9" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <polyline points="7 23 3 19 7 15" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </I>
  ),
  branches: (
    <I>
      <path d="M3 21h18" />
      <path d="M5 21V8l7-5 7 5v13" />
      <path d="M9 21v-6h6v6" />
    </I>
  ),
  expenses: (
    <I>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <line x1="2" y1="10" x2="22" y2="10" />
    </I>
  ),
  shipping: (
    <I>
      <rect x="1" y="3" width="15" height="13" />
      <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
      <circle cx="5.5" cy="18.5" r="2.5" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </I>
  ),
  devices: (
    <I>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </I>
  ),
  platform: (
    <I>
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </I>
  ),
  audit: (
    <I>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </I>
  ),
  settings: (
    <I>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </I>
  ),
};

export function buildAdminNav({
  role,
  modules,
  isPlatformAdmin,
}: {
  role: StaffRole;
  modules: EnabledModules;
  isPlatformAdmin: boolean;
}): NavGroup[] {
  const privileged = role === "owner" || role === "admin";
  const when = <T,>(cond: boolean | undefined, item: T): T[] => (cond ? [item] : []);
  const platformUrl =
    (process.env.NEXT_PUBLIC_PLATFORM_URL || "https://911ts.vercel.app").replace(/\/+$/, "") + "/platform/tenants";

  const groups: NavGroup[] = [
    {
      id: "overview",
      label: { ar: "الرئيسية", en: "Overview" },
      items: [
        { href: "/admin", label: { ar: "لوحة التحكم", en: "Dashboard" }, icon: icons.dashboard },
        ...when(privileged, {
          href: "/admin/reports",
          label: { ar: "التقارير والأرباح", en: "Reports & P&L" },
          icon: icons.reports,
        }),
      ],
    },
    {
      id: "sales",
      label: { ar: "المبيعات والعملاء", en: "Sales & Customers" },
      items: [
        ...when(modules.storefront, {
          href: "/admin/orders",
          label: { ar: "الطلبات الأونلاين", en: "Online Orders" },
          icon: icons.orders,
        }),
        { href: "/admin/customers", label: { ar: "العملاء", en: "Customers" }, icon: icons.customers },
        ...when(privileged && modules.promotions, {
          href: "/admin/promotions",
          label: { ar: "العروض والخصومات", en: "Promotions" },
          icon: icons.promotions,
        }),
        ...when(modules.reviews, {
          href: "/admin/reviews",
          label: { ar: "التقييمات", en: "Reviews" },
          icon: icons.reviews,
        }),
      ],
    },
    {
      id: "catalog",
      label: { ar: "المنتجات", en: "Catalog" },
      items: [
        { href: "/admin/products", label: { ar: "المنتجات", en: "Products" }, icon: icons.products },
        { href: "/admin/categories", label: { ar: "الأقسام", en: "Categories" }, icon: icons.categories },
        {
          href: "/admin/products/import",
          label: { ar: "استيراد المنتجات", en: "Import Products" },
          icon: icons.import,
        },
        {
          href: "/api/admin/export/catalog",
          label: { ar: "تصدير الكتالوج", en: "Export Catalog" },
          icon: icons.export,
          external: true,
        },
        {
          href: "/admin/products/labels",
          label: { ar: "ملصقات الباركود", en: "Barcode Labels" },
          icon: icons.barcode,
        },
      ],
    },
    {
      id: "inventory",
      label: { ar: "المخزون والفروع", en: "Inventory & Branches" },
      items: [
        { href: "/admin/inventory", label: { ar: "المخزون", en: "Stock" }, icon: icons.inventory },
        {
          href: "/admin/inventory/stocktake",
          label: { ar: "الجرد بالباركود", en: "Barcode Stocktake" },
          icon: icons.stocktake,
        },
        {
          href: "/admin/inventory/ledger",
          label: { ar: "سجل حركات المخزون", en: "Stock Ledger" },
          icon: icons.ledger,
        },
        {
          href: "/admin/inventory/discrepancies",
          label: { ar: "فروقات الجرد", en: "Discrepancies" },
          icon: icons.discrepancies,
        },
        {
          href: "/admin/transfers",
          label: { ar: "النقل بين الفروع", en: "Branch Transfers" },
          icon: icons.transfers,
        },
        ...when(privileged, {
          href: "/admin/branches",
          label: { ar: "الفروع", en: "Branches" },
          icon: icons.branches,
        }),
      ],
    },
    {
      id: "operations",
      label: { ar: "التشغيل", en: "Operations" },
      items: [
        ...when(privileged && modules.pos, {
          href: "/admin/devices",
          label: { ar: "أجهزة الكاشير والموظفين", en: "POS Devices & Staff" },
          icon: icons.devices,
        }),
        ...when(privileged, {
          href: "/admin/expenses",
          label: { ar: "المصروفات", en: "Expenses" },
          icon: icons.expenses,
        }),
        ...when(privileged && modules.shipping, {
          href: "/admin/shipping",
          label: { ar: "الشحن", en: "Shipping Zones" },
          icon: icons.shipping,
        }),
      ],
    },
    {
      id: "system",
      label: { ar: "النظام", en: "System" },
      items: [
        ...when(privileged, {
          href: "/admin/settings",
          label: { ar: "الإعدادات", en: "Settings" },
          icon: icons.settings,
        }),
        ...when(privileged, {
          href: "/admin/audit",
          label: { ar: "سجل التدقيق", en: "Audit Log" },
          icon: icons.audit,
        }),
        ...when(privileged && isPlatformAdmin, {
          href: platformUrl,
          label: { ar: "إدارة المنصة", en: "Platform Console" },
          icon: icons.platform,
          external: true,
        }),
      ],
    },
  ];

  return groups.filter((g) => g.items.length > 0);
}

/** Longest-prefix match, so /admin/products/import highlights "Import", not also "Products". */
export function findActiveHref(groups: NavGroup[], pathname: string): string | null {
  let best: string | null = null;
  for (const g of groups) {
    for (const item of g.items) {
      if (item.external) continue;
      const match =
        item.href === "/admin" ? pathname === "/admin" : pathname === item.href || pathname.startsWith(item.href + "/");
      if (match && (!best || item.href.length > best.length)) best = item.href;
    }
  }
  return best;
}
