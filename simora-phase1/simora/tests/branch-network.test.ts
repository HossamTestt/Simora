import { describe, it, expect } from "vitest";
import {
  defaultPermissionsForRole,
  hasPermission,
  permissionsForJobTitle,
  resolvePermissions,
  roleForJobTitle,
} from "../lib/auth/permissions";
import {
  availableTransferActions,
  createTransferRequestSchema,
  decideTransferRequestSchema,
} from "../lib/transfers/schemas";
import { KNOWN_DB_ERROR_CODES, mapInventoryDbError } from "../lib/inventory/db-errors";

const UUID_A = "a0000000-0000-4000-8000-00000000000a";
const UUID_B = "a0000000-0000-4000-8000-00000000000b";

describe("role & job permissions (must mirror role_default_permission() in SQL)", () => {
  it("owner has every permission including transfers", () => {
    const p = defaultPermissionsForRole("owner");
    expect(Object.values(p).every(Boolean)).toBe(true);
  });

  it("branch manager can request and approve transfers but not manage staff/devices", () => {
    const p = permissionsForJobTitle("manager");
    expect(roleForJobTitle("manager")).toBe("admin");
    expect(p.request_transfers).toBe(true);
    expect(p.approve_transfers).toBe(true);
    expect(p.manage_staff).toBe(false);
    expect(p.manage_devices).toBe(false);
  });

  it("cashier sells only; cannot request, approve, edit inventory or see revenue", () => {
    const p = permissionsForJobTitle("cashier");
    expect(roleForJobTitle("cashier")).toBe("staff");
    expect(p.pos_sell).toBe(true);
    expect(p.request_transfers).toBe(false);
    expect(p.approve_transfers).toBe(false);
    expect(p.edit_inventory).toBe(false);
    expect(p.view_revenue).toBe(false);
  });

  it("sales rep can sell and request items but cannot approve or edit stock", () => {
    const p = permissionsForJobTitle("sales_rep");
    expect(roleForJobTitle("sales_rep")).toBe("staff");
    expect(p.pos_sell).toBe(true);
    expect(p.request_transfers).toBe(true);
    expect(p.approve_transfers).toBe(false);
    expect(p.edit_inventory).toBe(false);
  });

  it("per-user overrides are honoured, manage_staff stays owner-only", () => {
    expect(hasPermission("staff", { edit_inventory: true }, "edit_inventory")).toBe(true);
    expect(hasPermission("admin", { edit_inventory: false }, "edit_inventory")).toBe(false);
    expect(resolvePermissions("admin", { manage_staff: true }).manage_staff).toBe(false);
  });

  it("legacy permission maps without transfer keys fall back to role defaults", () => {
    const legacyAdmin = { pos_sell: true, edit_inventory: true };
    expect(hasPermission("admin", legacyAdmin, "approve_transfers")).toBe(true);
    expect(hasPermission("staff", { pos_sell: true }, "request_transfers")).toBe(false);
  });
});

describe("transfer request validation", () => {
  it("accepts a valid request", () => {
    const r = createTransferRequestSchema.safeParse({
      source_tenant_id: UUID_B,
      items: [{ source_variant_id: UUID_A, qty: "2" }],
    });
    expect(r.success).toBe(true);
  });

  it("rejects empty, zero-qty, duplicated and oversized requests", () => {
    expect(createTransferRequestSchema.safeParse({ source_tenant_id: UUID_B, items: [] }).success).toBe(false);
    expect(
      createTransferRequestSchema.safeParse({ source_tenant_id: UUID_B, items: [{ source_variant_id: UUID_A, qty: 0 }] }).success
    ).toBe(false);
    expect(
      createTransferRequestSchema.safeParse({
        source_tenant_id: UUID_B,
        items: [
          { source_variant_id: UUID_A, qty: 1 },
          { source_variant_id: UUID_A, qty: 2 },
        ],
      }).success
    ).toBe(false);
    const many = Array.from({ length: 51 }, (_, i) => ({
      source_variant_id: `a0000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      qty: 1,
    }));
    expect(createTransferRequestSchema.safeParse({ source_tenant_id: UUID_B, items: many }).success).toBe(false);
  });

  it("rejects non-uuid identifiers (no injection into RPC params)", () => {
    expect(
      createTransferRequestSchema.safeParse({ source_tenant_id: "x' or 1=1", items: [{ source_variant_id: UUID_A, qty: 1 }] }).success
    ).toBe(false);
    expect(decideTransferRequestSchema.safeParse({ request_id: "abc", approve: true }).success).toBe(false);
  });
});

describe("transfer action affordances", () => {
  it("source branch approves/rejects only pending requests and only with approve permission", () => {
    expect(availableTransferActions({ status: "pending", side: "incoming", canRequest: true, canApprove: true })).toEqual([
      "approve",
      "reject",
    ]);
    expect(availableTransferActions({ status: "pending", side: "incoming", canRequest: true, canApprove: false })).toEqual([]);
    expect(availableTransferActions({ status: "approved", side: "incoming", canRequest: true, canApprove: true })).toEqual([]);
  });

  it("requesting branch cancels pending and receives approved", () => {
    expect(availableTransferActions({ status: "pending", side: "outgoing", canRequest: true, canApprove: false })).toEqual(["cancel"]);
    expect(availableTransferActions({ status: "approved", side: "outgoing", canRequest: true, canApprove: false })).toEqual(["receive"]);
    expect(availableTransferActions({ status: "received", side: "outgoing", canRequest: true, canApprove: true })).toEqual([]);
    expect(availableTransferActions({ status: "approved", side: "outgoing", canRequest: false, canApprove: true })).toEqual([]);
  });
});

describe("database error mapping", () => {
  it("maps every RPC exception code to a user message and hides raw errors", () => {
    for (const code of KNOWN_DB_ERROR_CODES) {
      expect(mapInventoryDbError(`ERROR: ${code}`)).not.toMatch(/تعذر تنفيذ العملية، حاول/);
    }
    expect(mapInventoryDbError("new row violates row-level security policy")).toBe("غير مصرح لك بتنفيذ هذه العملية");
    expect(mapInventoryDbError('relation "x" does not exist')).toBe("تعذر تنفيذ العملية، حاول مرة أخرى");
    expect(mapInventoryDbError("insufficient_stock", "en")).toBe("Not enough stock to fulfil this request");
  });
});
