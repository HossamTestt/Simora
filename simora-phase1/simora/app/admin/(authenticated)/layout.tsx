import { cookies } from "next/headers";
import { requireStaff } from "@/lib/auth/staff";
import { getPublicSettings } from "@/lib/settings";
import { getLang } from "@/lib/lang";
import { createClient } from "@/lib/supabase/server";
import { brandThemeCssVars, resolveBrandTheme } from "@/lib/brand-theme";
import AdminShell from "./AdminShell";
import { NAV_COLLAPSE_COOKIE, NAV_RAIL_COOKIE } from "./navConfig";

const LOW_STOCK_LEVEL = 5; // same threshold as the dashboard alert

export default async function AuthenticatedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireStaff();
  const s = await getPublicSettings();
  const lang = await getLang();
  const supabase = await createClient();
  const tenantId = session.tenantId;

  // All reads use the user-scoped client (RLS) and filter by the caller's tenant explicitly,
  // so platform admins see only the tenant they are working in.
  const [themeRes, ordersRes, stockRes, transfersRes] = await Promise.allSettled([
    // Tenant white-label colours (same `brand_theme` setting the POS syncs).
    supabase.from("settings").select("value").eq("tenant_id", tenantId).eq("key", "brand_theme").maybeSingle(),
    // Sidebar count badges: things that need someone's action.
    s.modules.storefront
      ? supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .in("status", ["new", "pending_confirmation"])
      : Promise.resolve({ count: 0 }),
    supabase
      .from("product_variants")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .lte("stock", LOW_STOCK_LEVEL),
    supabase
      .from("branch_transfer_requests")
      .select("id", { count: "exact", head: true })
      .eq("source_tenant_id", tenantId)
      .eq("status", "pending"),
  ]);

  const rawTheme = themeRes.status === "fulfilled" ? (themeRes.value.data?.value ?? null) : null;
  const countOf = (r: PromiseSettledResult<{ count: number | null }>) =>
    r.status === "fulfilled" ? r.value.count ?? 0 : 0;
  const badges: Record<string, number> = {};
  if (countOf(ordersRes)) badges["/admin/orders"] = countOf(ordersRes);
  if (countOf(stockRes)) badges["/admin/inventory"] = countOf(stockRes);
  if (countOf(transfersRes)) badges["/admin/transfers"] = countOf(transfersRes);

  const jar = await cookies();
  const initialRail = jar.get(NAV_RAIL_COOKIE)?.value === "1";
  const initialCollapsed = decodeURIComponent(jar.get(NAV_COLLAPSE_COOKIE)?.value || "")
    .split(",")
    .filter((id) => /^[a-z]{1,20}$/.test(id));

  return (
    <AdminShell
      brand={session.tenantName || s.brand}
      userEmail={session.user.email}
      role={session.profile.role}
      fullName={session.profile.full_name}
      isPlatformAdmin={session.isPlatformAdmin}
      modules={s.modules}
      lang={lang}
      themeVars={brandThemeCssVars(resolveBrandTheme(rawTheme))}
      initialRail={initialRail}
      initialCollapsed={initialCollapsed}
      badges={badges}
    >
      {children}
    </AdminShell>
  );
}
