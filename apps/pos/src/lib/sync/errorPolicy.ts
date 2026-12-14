// Pure classification of pos_sync failures. Kept free of Dexie/Supabase imports so it can be
// unit-tested in isolation and reasoned about without a browser.
//
//  - 'blocked'  : the server refused the batch/device for a commercial or auth reason (expired
//                 subscription, suspended tenant, unlicensed device, hardware mismatch, forbidden).
//                 The item MUST stay queued and is retried at the maximum backoff. It never
//                 dead-letters: once the license is renewed, the sale syncs.
//  - 'permanent': the server processed the item and rejected it deterministically (bad data,
//                 cross-tenant variant, over-return). Retrying cannot succeed, so it is moved to the
//                 dead-letter state immediately. It is kept locally and can be exported or requeued.
//  - 'transient': anything else (network, lock timeouts, unknown). Retried with exponential
//                 backoff and dead-lettered only after MAX_ITEM_ATTEMPTS item-level failures.

export type SyncErrorClass = 'blocked' | 'permanent' | 'transient';

export const MAX_ITEM_ATTEMPTS = 8;
export const MAX_BACKOFF_MS = 300_000;

const BLOCKED_PATTERNS = [
  'license_',
  'subscription_',
  'tenant_suspended',
  'device_not_licensed',
  'hardware_mismatch',
  'forbidden',
  'jwt',
  'auth_required',
];

const PERMANENT_PATTERNS = [
  'cross_tenant_variant_rejected',
  'return_qty_exceeds_sold',
  'device_id_required',
  'batch_must_be_array',
  'invalid input syntax',
  'violates check constraint',
  'violates not-null constraint',
  'is out of range',
  'invalid_payload',
];

export function classifySyncError(message: string | null | undefined): SyncErrorClass {
  const msg = String(message ?? '').toLowerCase();
  if (!msg) return 'transient';
  if (BLOCKED_PATTERNS.some((p) => msg.includes(p))) return 'blocked';
  if (PERMANENT_PATTERNS.some((p) => msg.includes(p))) return 'permanent';
  return 'transient';
}

export function backoffMs(attempts: number): number {
  return Math.min(MAX_BACKOFF_MS, Math.pow(2, attempts) * 5_000);
}

export type OutboxFailureDecision =
  | { action: 'retry'; attempts: number; delayMs: number }
  | { action: 'dead_letter'; attempts: number };

/** Decide what to do with an item the server rejected at item level. */
export function decideItemFailure(previousAttempts: number, error: string | null | undefined): OutboxFailureDecision {
  const attempts = previousAttempts + 1;
  const cls = classifySyncError(error);
  if (cls === 'blocked') return { action: 'retry', attempts, delayMs: MAX_BACKOFF_MS };
  if (cls === 'permanent') return { action: 'dead_letter', attempts };
  if (attempts >= MAX_ITEM_ATTEMPTS) return { action: 'dead_letter', attempts };
  return { action: 'retry', attempts, delayMs: backoffMs(attempts) };
}

/** Batch-level (RPC/network) failures never dead-letter: nothing was processed server-side. */
export function decideBatchFailure(previousAttempts: number, error: string | null | undefined) {
  const attempts = previousAttempts + 1;
  const delayMs = classifySyncError(error) === 'blocked' ? MAX_BACKOFF_MS : backoffMs(attempts);
  return { attempts, delayMs };
}
