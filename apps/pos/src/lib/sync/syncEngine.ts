import { supabase, isSupabaseConfigured } from '../supabase';
import db from '../db/schema';
import type { SyncItemResult } from '../../types/pos';
import { syncCatalog } from './catalogSync';
import { decideBatchFailure, decideItemFailure } from './errorPolicy';

const MAX_BATCH_SIZE = 50;

export interface SyncRunSummary {
  synced: number;
  duplicates: number;
  failed: number;
  pendingRemaining: number;
  /** Items moved to dead-letter during this run (kept locally, not retried automatically). */
  deadLettered?: number;
  schemaIncompatible?: boolean;
  error?: string;
}

/** Items still waiting to be synced (excludes dead-lettered items). */
export async function getPendingCount(): Promise<number> {
  return db.outbox.filter((item) => !item.dead_at).count();
}

/** Items the server rejected permanently. They are kept for export / manual requeue. */
export async function getDeadLetterCount(): Promise<number> {
  return db.outbox.filter((item) => Boolean(item.dead_at)).count();
}

/** Put every dead-lettered item back in the queue (e.g. after the data was fixed server-side). */
export async function requeueDeadLetters(): Promise<number> {
  const nowIso = new Date().toISOString();
  return db.outbox
    .filter((item) => Boolean(item.dead_at))
    .modify({ dead_at: undefined, attempts: 0, next_retry_at: nowIso });
}

interface ActivationInfo {
  tenant_id?: string;
  hardware_fingerprint?: string;
}

async function readActivation(): Promise<ActivationInfo> {
  const activationMeta = await db.metadata.get('activation_state');
  return (activationMeta?.value as ActivationInfo | undefined) ?? {};
}

export async function flushOutbox(): Promise<SyncRunSummary> {
  if (!isSupabaseConfigured) {
    const pendingRemaining = await getPendingCount();
    return { synced: 0, duplicates: 0, failed: 0, pendingRemaining, error: 'not_configured' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const pendingRemaining = await getPendingCount();
    return { synced: 0, duplicates: 0, failed: 0, pendingRemaining, error: 'offline' };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    const pendingRemaining = await getPendingCount();
    return { synced: 0, duplicates: 0, failed: 0, pendingRemaining, error: 'auth_required' };
  }

  const now = new Date();
  const nowIso = now.toISOString();

  const allPending = await db.outbox.orderBy('created_at').toArray();
  const dueItems = allPending
    .filter((item) => !item.dead_at)
    .filter((item) => !item.next_retry_at || item.next_retry_at <= nowIso)
    .slice(0, MAX_BATCH_SIZE);

  let synced = 0;
  let duplicates = 0;
  let failed = 0;
  let deadLettered = 0;
  let firstError: string | undefined;

  if (dueItems.length > 0) {
    const batch = dueItems.map((item) => ({
      id: item.id,
      type: item.type,
      payload: item.payload,
    }));

    // Resolve tenant_id + device fingerprint from activation state (Phase 9+ / Phase 15)
    const activationState = await readActivation();
    const tenantId: string | null = activationState.tenant_id
      ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : null)
      ?? null;

    const rpcArgs: Record<string, unknown> = { p_batch: batch };
    if (tenantId) rpcArgs.p_tenant_id = tenantId;
    // The server binds licensed devices to this fingerprint (license enforcement, phase 15).
    if (activationState.hardware_fingerprint) {
      rpcArgs.p_hardware_fingerprint = activationState.hardware_fingerprint;
    }

    const { data, error } = await supabase.rpc('pos_sync', rpcArgs);

    if (error) {
      // Network or RPC-level failure (incl. expired subscription / suspended tenant): nothing was
      // accepted server-side, so every item stays queued with backoff. Never dead-lettered here.
      for (const item of dueItems) {
        const { attempts, delayMs } = decideBatchFailure(item.attempts, error.message);
        await db.outbox.update(item.id, {
          attempts,
          next_retry_at: new Date(Date.now() + delayMs).toISOString(),
          last_error: error.message,
        });
      }
      const pendingRemaining = await getPendingCount();
      return { synced: 0, duplicates: 0, failed: dueItems.length, pendingRemaining, error: error.message };
    }

    const results = (Array.isArray(data) ? data : []) as SyncItemResult[];
    const resultMap = new Map(results.map((r) => [r.id, r]));

    await db.transaction(
      'rw',
      [db.outbox, db.sales, db.shifts, db.stock_movements],
      async () => {
        for (const item of dueItems) {
          const res = resultMap.get(item.id);
          if (!res) continue;

          if (res.status === 'inserted' || res.status === 'duplicate') {
            if (res.status === 'inserted') synced++;
            else duplicates++;

            // Mark local entities synced
            const entityId = String(item.payload.id ?? '');
            if (item.type === 'sale' && entityId) {
              await db.sales.update(entityId, { synced_at: nowIso });
              const receiptNo = String(item.payload.receipt_no ?? '');
              if (receiptNo) {
                await db.stock_movements
                  .where('ref_id')
                  .equals(receiptNo)
                  .modify({ synced_at: nowIso });
              }
            } else if ((item.type === 'shift_open' || item.type === 'shift_close') && entityId) {
              await db.shifts.update(entityId, { synced_at: nowIso });
            } else if (item.type === 'return') {
              const returnNo = String(item.payload.return_no ?? '');
              if (returnNo) {
                await db.stock_movements
                  .where('ref_id')
                  .equals(returnNo)
                  .modify({ synced_at: nowIso });
              }
            }

            await db.outbox.delete(item.id);
          } else {
            failed++;
            if (!firstError && res.error) {
              firstError = res.error;
            }
            // Auto-heal receipt_no collision from reinstalled/reset local counters
            if (res.error && res.error.includes('sales_tenant_receipt_unique') && item.type === 'sale') {
              const saleId = String(item.payload.id ?? crypto.randomUUID());
              const suffix = saleId.slice(0, 4).toUpperCase();
              const oldReceipt = String(item.payload.receipt_no ?? 'P1');
              const patchedReceipt = `${oldReceipt}-${suffix}`;
              const updatedPayload = { ...item.payload, receipt_no: patchedReceipt };
              await db.outbox.update(item.id, {
                payload: updatedPayload,
                attempts: 0,
                next_retry_at: nowIso,
                last_error: undefined,
              });
              await db.sales.update(saleId, { receipt_no: patchedReceipt }).catch(() => {});
              continue;
            }
            const decision = decideItemFailure(item.attempts, res.error);
            if (decision.action === 'dead_letter') {
              deadLettered++;
              await db.outbox.update(item.id, {
                attempts: decision.attempts,
                dead_at: nowIso,
                next_retry_at: undefined,
                last_error: res.error ?? 'Unknown server error',
              });
            } else {
              await db.outbox.update(item.id, {
                attempts: decision.attempts,
                next_retry_at: new Date(Date.now() + decision.delayMs).toISOString(),
                last_error: res.error ?? 'Unknown server error',
              });
            }
          }
        }
      }
    );
  }

  // Also refresh catalog delta if online
  let schemaIncompatible = false;
  try {
    const catRes = await syncCatalog();
    if (catRes.schemaIncompatible) {
      schemaIncompatible = true;
    }
  } catch (err) {
    if (!firstError) {
      firstError = err instanceof Error ? err.message : 'Catalog sync failed';
    }
  }

  const pendingRemaining = await getPendingCount();
  return { synced, duplicates, failed, deadLettered, pendingRemaining, schemaIncompatible, error: firstError };
}
