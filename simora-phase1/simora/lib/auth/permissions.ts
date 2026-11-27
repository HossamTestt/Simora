export type StaffRole = "owner" | "admin" | "staff";

export type PermissionKey =
  | "pos_sell"
  | "pos_return"
  | "pos_discount_unlimited"
  | "pos_shift_handover"
  | "view_revenue"
  | "edit_inventory"
  | "manage_devices"
  | "manage_staff";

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
