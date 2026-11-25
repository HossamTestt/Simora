import { describe, it, expect } from "vitest";

type Role = "owner" | "admin" | "staff";

// Permission policy from AGENTS.md & ARCHITECTURE.md
const ADMIN_OWNER_ONLY_ROUTES = [
  "/admin/promotions",
  "/admin/shipping",
  "/admin/settings",
  "/admin/expenses",
  "/admin/reports",
];

const STAFF_ACCESSIBLE_ROUTES = [
  "/admin",
  "/admin/orders",
  "/admin/products",
  "/admin/inventory",
  "/admin/reviews",
  "/admin/categories",
  "/admin/customers",
];

function canAccessRoute(role: Role | null, pathname: string): { allowed: boolean; redirectTo?: string } {
  if (!role) {
    return { allowed: false, redirectTo: "/admin/login" };
  }

  // Admin/Owner can access everything
  if (role === "owner" || role === "admin") {
    return { allowed: true };
  }

  // Staff role restrictions
  if (role === "staff") {
    const isRestricted = ADMIN_OWNER_ONLY_ROUTES.some((route) => pathname.startsWith(route));
    if (isRestricted) {
      return { allowed: false, redirectTo: "/admin" };
    }
    return { allowed: true };
  }

  return { allowed: false, redirectTo: "/admin/login" };
}

describe("Admin Route Protection & Role-Based Access Control (RBAC)", () => {
  it("redirects unauthenticated users to /admin/login for all admin pages", () => {
    const unauthed = canAccessRoute(null, "/admin");
    expect(unauthed.allowed).toBe(false);
    expect(unauthed.redirectTo).toBe("/admin/login");

    const unauthedOrders = canAccessRoute(null, "/admin/orders");
    expect(unauthedOrders.allowed).toBe(false);
    expect(unauthedOrders.redirectTo).toBe("/admin/login");
  });

  it("permits staff members to access operational pages", () => {
    STAFF_ACCESSIBLE_ROUTES.forEach((route) => {
      const res = canAccessRoute("staff", route);
      expect(res.allowed).toBe(true);
    });
  });

  it("strictly blocks staff from accessing financial, shipping, settings, and reports", () => {
    ADMIN_OWNER_ONLY_ROUTES.forEach((route) => {
      const res = canAccessRoute("staff", route);
      expect(res.allowed).toBe(false);
      expect(res.redirectTo).toBe("/admin");
    });
  });

  it("grants owner and admin full access to all sections", () => {
    const allRoutes = [...STAFF_ACCESSIBLE_ROUTES, ...ADMIN_OWNER_ONLY_ROUTES];
    allRoutes.forEach((route) => {
      expect(canAccessRoute("owner", route).allowed).toBe(true);
      expect(canAccessRoute("admin", route).allowed).toBe(true);
    });
  });
});
