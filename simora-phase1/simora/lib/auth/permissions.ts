export type StaffRole = "owner" | "admin" | "staff";

export type PermissionKey =
  | "pos_sell"
  | "pos_return"
  | "pos_discount_unlimited"
  | "pos_shift_handover"
  | "view_revenue"
  | "edit_inventory"
  | "manage_devices"
  | "manage_staff"
  | "request_transfers"
  | "approve_transfers";

export type PermissionsMap = Partial<Record<PermissionKey, boolean>>;

export const PERMISSION_DEFINITIONS: Array<{
  key: PermissionKey;
  labelAr: string;
  labelEn: string;
  ownerOnly?: boolean;
}> = [
  { key: "pos_sell", labelAr: "البيع على الكاشير", labelEn: "POS Selling" },
  { key: "pos_shift_handover", labelAr: "فتح/إغلاق واستلام الوردية", labelEn: "Shift Handover" },
  { key: "pos_return", labelAr: "عمل مرتجع / استبدال", labelEn: "POS Returns" },
  { key: "pos_discount_unlimited", labelAr: "خصم أكبر من 10% بدون موافقة", labelEn: "Unlimited Discount" },
  { key: "view_revenue", labelAr: "عرض إجمالي الإيرادات والأرباح", labelEn: "View Revenue & Profit" },
  { key: "edit_inventory", labelAr: "تعديل المخزون والمنتجات", labelEn: "Edit Inventory" },
  { key: "manage_devices", labelAr: "إدارة أجهزة الكاشير", labelEn: "Manage POS Devices" },
  { key: "request_transfers", labelAr: "طلب نقل قطع من فرع آخر", labelEn: "Request Stock From Other Branches" },
  { key: "approve_transfers", labelAr: "الموافقة على طلبات النقل الواردة", labelEn: "Approve Incoming Transfer Requests" },
  { key: "manage_staff", labelAr: "إدارة الموظفين والصلاحيات", labelEn: "Manage Staff & Permissions", ownerOnly: true },
];

export function defaultPermissionsForRole(role: StaffRole): Record<PermissionKey, boolean> {
  if (role === "owner") {
    return {
      pos_sell: true,
      pos_shift_handover: true,
      pos_return: true,
      pos_discount_unlimited: true,
      view_revenue: true,
      edit_inventory: true,
      manage_devices: true,
      manage_staff: true,
      request_transfers: true,
      approve_transfers: true,
    };
  }
  if (role === "admin") {
    return {
      pos_sell: true,
      pos_shift_handover: true,
      pos_return: true,
      pos_discount_unlimited: true,
      view_revenue: true,
      edit_inventory: true,
      manage_devices: false,
      manage_staff: false,
      request_transfers: true,
      approve_transfers: true,
    };
  }
  // staff / cashier
  return {
    pos_sell: true,
    pos_shift_handover: true,
    pos_return: false,
    pos_discount_unlimited: false,
    view_revenue: false,
    edit_inventory: false,
    manage_devices: false,
    manage_staff: false,
    request_transfers: false,
    approve_transfers: false,
  };
}

export function resolvePermissions(role: StaffRole, overrides?: PermissionsMap | null): Record<PermissionKey, boolean> {
  if (role === "owner") {
    return defaultPermissionsForRole("owner");
  }
  const base = defaultPermissionsForRole(role);
  return {
    ...base,
    ...(overrides || {}),
    manage_staff: false, // Strictly owner only
  };
}

/**
 * Job presets the branch owner picks when adding a staff email.
 * The preset decides the stored role + permission map; the database re-checks
 * every sensitive action through has_tenant_permission().
 */
export type JobTitle = "manager" | "cashier" | "sales_rep";

export const JOB_TITLE_DEFINITIONS: Array<{ key: JobTitle; labelAr: string; labelEn: string }> = [
  { key: "cashier", labelAr: "كاشير", labelEn: "Cashier" },
  { key: "sales_rep", labelAr: "مسؤول بيع", labelEn: "Sales Rep" },
  { key: "manager", labelAr: "مدير فرع", labelEn: "Branch Manager" },
];

export function roleForJobTitle(job: JobTitle): Exclude<StaffRole, "owner"> {
  return job === "manager" ? "admin" : "staff";
}

export function permissionsForJobTitle(job: JobTitle): Record<PermissionKey, boolean> {
  if (job === "manager") {
    return defaultPermissionsForRole("admin");
  }
  if (job === "sales_rep") {
    return {
      ...defaultPermissionsForRole("staff"),
      pos_shift_handover: false,
      request_transfers: true,
    };
  }
  return defaultPermissionsForRole("staff");
}

export function hasPermission(
  role: StaffRole,
  overrides: PermissionsMap | null | undefined,
  key: PermissionKey
): boolean {
  return resolvePermissions(role, overrides)[key] === true;
}
