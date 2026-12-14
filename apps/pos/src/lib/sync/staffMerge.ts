// Pure merge of the server staff roster into the device's cached cashier sessions.
//
// The server never sends PIN hashes (phase 13/15). Quick PINs live ONLY on the device, so a
// catalog refresh must keep each cashier's local pin_hash. Staff the server reports as revoked
// (deactivated pos_staff rows / tenant members) are removed so a fired cashier can no longer
// unlock the POS offline. Local sessions the server does not mention (e.g. the owner who signed
// in by email) are left untouched.

import type { CashierSession } from '../../types/pos';

export interface ServerStaff {
  id?: unknown;
  auth_user_id?: unknown;
  full_name?: unknown;
  role?: unknown;
  permissions?: unknown;
}

export interface StaffMergeResult {
  upserts: CashierSession[];
  deleteUserIds: string[];
}

export function staffUserId(st: ServerStaff): string {
  return String(st.auth_user_id || st.id || '');
}

export function mergeStaffSessions(params: {
  existing: CashierSession[];
  serverStaff: ServerStaff[];
  revokedIds: string[];
  deviceId: string;
  devicePrefix: string;
}): StaffMergeResult {
  const byUser = new Map(params.existing.map((s) => [s.user_id, s]));
  const revoked = new Set(params.revokedIds.filter(Boolean).map(String));

  const upserts: CashierSession[] = [];
  const seen = new Set<string>();
  for (const st of params.serverStaff) {
    const userId = staffUserId(st);
    if (!userId || revoked.has(userId) || seen.has(userId)) continue;
    seen.add(userId);
    const prev = byUser.get(userId);
    upserts.push({
      user_id: userId,
      full_name: String(st.full_name || prev?.full_name || 'Staff'),
      role: String(st.role || prev?.role || 'staff'),
      // Server never ships hashes: keep the PIN this device already knows for this cashier.
      pin_hash: prev?.pin_hash ?? '',
      permissions: (st.permissions as Record<string, boolean>) || prev?.permissions || {},
      device_id: params.deviceId,
      device_prefix: params.devicePrefix,
      shift_id: prev?.shift_id ?? null,
    });
  }

  const deleteUserIds = params.existing
    .map((s) => s.user_id)
    .filter((id) => revoked.has(id) && !seen.has(id));

  return { upserts, deleteUserIds };
}
