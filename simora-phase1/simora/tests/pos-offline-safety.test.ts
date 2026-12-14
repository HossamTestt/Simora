import { describe, it, expect } from "vitest";
import {
  classifySyncError,
  decideItemFailure,
  decideBatchFailure,
  MAX_ITEM_ATTEMPTS,
  MAX_BACKOFF_MS,
} from "../../../apps/pos/src/lib/sync/errorPolicy";
import { mergeStaffSessions } from "../../../apps/pos/src/lib/sync/staffMerge";
import type { CashierSession } from "../../../apps/pos/src/types/pos";

describe("POS outbox error policy (dead-letter without loss)", () => {
  it("never dead-letters license / subscription / auth blocks", () => {
    for (const err of [
      "license_blocked: device_not_licensed",
      "license_blocked: hardware_mismatch",
      "subscription_expired",
      "subscription_suspended",
      "tenant_suspended",
      "forbidden",
      "JWT expired",
    ]) {
      expect(classifySyncError(err)).toBe("blocked");
      const d = decideItemFailure(MAX_ITEM_ATTEMPTS + 50, err);
      expect(d).toEqual({ action: "retry", attempts: MAX_ITEM_ATTEMPTS + 51, delayMs: MAX_BACKOFF_MS });
    }
  });

  it("dead-letters deterministic server rejections immediately", () => {
    for (const err of [
      "cross_tenant_variant_rejected: 123",
      "return_qty_exceeds_sold",
      "device_id_required",
      'invalid input syntax for type uuid: "abc"',
      'null value in column "qty" violates not-null constraint',
    ]) {
      expect(classifySyncError(err)).toBe("permanent");
      expect(decideItemFailure(0, err)).toEqual({ action: "dead_letter", attempts: 1 });
    }
  });

  it("retries transient errors with backoff, then dead-letters after the cap", () => {
    expect(classifySyncError("shift_not_synced_yet")).toBe("transient");
    expect(classifySyncError("invalid_return_sale_id")).toBe("transient");
    expect(decideItemFailure(0, "deadlock detected")).toEqual({ action: "retry", attempts: 1, delayMs: 10_000 });
    expect(decideItemFailure(MAX_ITEM_ATTEMPTS - 2, "timeout").action).toBe("retry");
    expect(decideItemFailure(MAX_ITEM_ATTEMPTS - 1, "timeout")).toEqual({ action: "dead_letter", attempts: MAX_ITEM_ATTEMPTS });
  });

  it("batch-level failures (nothing processed server-side) only back off", () => {
    expect(decideBatchFailure(30, "Failed to fetch")).toEqual({ attempts: 31, delayMs: MAX_BACKOFF_MS });
    expect(decideBatchFailure(0, "subscription_expired")).toEqual({ attempts: 1, delayMs: MAX_BACKOFF_MS });
    expect(decideBatchFailure(0, "Failed to fetch")).toEqual({ attempts: 1, delayMs: 10_000 });
  });
});

describe("POS staff merge keeps local Quick PINs through catalog sync", () => {
  const base = { device_id: "POS-P1-ABC", device_prefix: "P1", permissions: {}, shift_id: null };
  const existing: CashierSession[] = [
    { ...base, user_id: "cashier-1", full_name: "Old Name", role: "staff", pin_hash: "local-hash-1" },
    { ...base, user_id: "owner-email", full_name: "Owner", role: "owner", pin_hash: "owner-hash" },
    { ...base, user_id: "fired-1", full_name: "Fired", role: "staff", pin_hash: "fired-hash" },
  ];

  it("preserves pin_hash, refreshes profile and drops revoked staff", () => {
    const { upserts, deleteUserIds } = mergeStaffSessions({
      existing,
      serverStaff: [
        { id: "ps-1", auth_user_id: "cashier-1", full_name: "New Name", role: "staff", permissions: { pos_sell: true } },
        { id: "ps-2", auth_user_id: null, full_name: "No Account", role: "staff" },
      ],
      revokedIds: ["fired-1"],
      deviceId: "POS-P1-ABC",
      devicePrefix: "P1",
    });

    const cashier = upserts.find((u) => u.user_id === "cashier-1");
    expect(cashier?.pin_hash).toBe("local-hash-1");
    expect(cashier?.full_name).toBe("New Name");
    expect(cashier?.permissions).toEqual({ pos_sell: true });
    expect(upserts.find((u) => u.user_id === "ps-2")?.pin_hash).toBe("");
    // The owner who signed in by email is not in pos_staff: untouched (neither upserted nor deleted).
    expect(upserts.some((u) => u.user_id === "owner-email")).toBe(false);
    expect(deleteUserIds).toEqual(["fired-1"]);
  });

  it("a revoked id that also appears active is not resurrected", () => {
    const { upserts, deleteUserIds } = mergeStaffSessions({
      existing,
      serverStaff: [{ id: "ps-9", auth_user_id: "fired-1", full_name: "Fired", role: "staff" }],
      revokedIds: ["fired-1"],
      deviceId: "d",
      devicePrefix: "P1",
    });
    expect(upserts).toEqual([]);
    expect(deleteUserIds).toEqual(["fired-1"]);
  });
});
