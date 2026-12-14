import { parseBrandTheme } from '../theme';
import { supabase } from '../supabase';
import db, { type StoredProduct, type StoredVariant } from '../db/schema';
import type { BrandSettings } from '../../types/pos';
import { mergeStaffSessions, type ServerStaff } from './staffMerge';

export const EXPECTED_SCHEMA_MAJOR = '1.';

export interface CatalogSyncResult {
  productsSynced: number;
  variantsSynced: number;
  schemaIncompatible?: boolean;
  serverSchemaVersion?: string;
}

const DEMO_PRODUCT_IDS = [
  '00000000-0000-0000-0000-000000000101',
  '00000000-0000-0000-0000-000000000102',
  '00000000-0000-0000-0000-000000000103',
];
const DEMO_VARIANT_IDS = [
  '00000000-0000-0000-0000-000000000201',
  '00000000-0000-0000-0000-000000000202',
  '00000000-0000-0000-0000-000000000203',
  '00000000-0000-0000-0000-000000000204',
];

export async function syncCatalog(forceFull = false): Promise<CatalogSyncResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('AUTH_REQUIRED');
  }

  const existingCount = await db.catalog_variants.count();
  const nonDemoCount = await db.catalog_variants
    .filter((v) => !DEMO_VARIANT_IDS.includes(v.id))
    .count();

  const lastSyncMeta = await db.metadata.get('last_catalog_sync');
  const since =
    forceFull || existingCount === 0 || nonDemoCount === 0
      ? null
      : typeof lastSyncMeta?.value === 'string'
      ? lastSyncMeta.value
      : null;

  // Resolve tenant_id from activation state (Phase 9+)
  const activationMeta = await db.metadata.get('activation_state');
  const activationState = activationMeta?.value as { tenant_id?: string } | undefined;
  const tenantId: string | null = activationState?.tenant_id
    ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : null)
    ?? null;

  const rpcArgs: Record<string, unknown> = { p_since: since };
  if (tenantId) rpcArgs.p_tenant_id = tenantId;

  const { data, error } = await supabase.rpc('pos_catalog_snapshot', rpcArgs);

  if (error) {
    throw new Error(`Catalog sync failed: ${error.message}`);
  }

  const schemaVersion = String(data?.schema_version ?? '1.0.0');
  if (!schemaVersion.startsWith(EXPECTED_SCHEMA_MAJOR)) {
    return {
      productsSynced: 0,
      variantsSynced: 0,
      schemaIncompatible: true,
      serverSchemaVersion: schemaVersion,
    };
  }

  const products: StoredProduct[] = Array.isArray(data?.products) ? data.products : [];
  const variants: StoredVariant[] = Array.isArray(data?.variants) ? data.variants : [];
  const staffList: ServerStaff[] = Array.isArray(data?.staff) ? data.staff : [];
  const revokedStaffIds: string[] = Array.isArray(data?.revoked_staff_ids)
    ? (data.revoked_staff_ids as unknown[]).map(String)
    : [];
  const devicesList = Array.isArray(data?.devices) ? data.devices : [];
  const settingsObj = (data?.settings ?? {}) as Record<string, unknown>;
  const serverTime = String(data?.server_time ?? new Date().toISOString());

  // Compute pending local stock deltas (unsynced movements) so catalog refresh never overwrites pending sales
  const unsyncedMovements = await db.stock_movements
    .filter((m) => m.synced_at === null)
    .toArray();
  const pendingDeltaByVariant = new Map<string, number>();
  for (const m of unsyncedMovements) {
    pendingDeltaByVariant.set(
      m.variant_id,
      (pendingDeltaByVariant.get(m.variant_id) ?? 0) + m.qty_delta
    );
  }

  const adjustedVariants = variants.map((v) => ({
    ...v,
    stock: v.stock + (pendingDeltaByVariant.get(v.id) ?? 0),
  }));

  await db.transaction(
    'rw',
    [db.catalog_products, db.catalog_variants, db.cashier_sessions, db.metadata],
    async () => {
      if (products.length > 0) {
        await db.catalog_products.bulkDelete(DEMO_PRODUCT_IDS);
        await db.catalog_products.bulkPut(products);
      }
      if (adjustedVariants.length > 0) {
        await db.catalog_variants.bulkDelete(DEMO_VARIANT_IDS);
        await db.catalog_variants.bulkPut(adjustedVariants);
      }

      if (staffList.length > 0 || revokedStaffIds.length > 0) {
        const activeDeviceId =
          (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_id')) || 'POS-01';
        const activePrefix =
          (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_prefix')) || 'P1';
        // Never clear the table: local Quick PINs exist only on this device and must survive sync.
        const existing = await db.cashier_sessions.toArray();
        const { upserts, deleteUserIds } = mergeStaffSessions({
          existing,
          serverStaff: staffList,
          revokedIds: revokedStaffIds,
          deviceId: activeDeviceId,
          devicePrefix: activePrefix,
        });
        if (deleteUserIds.length > 0) await db.cashier_sessions.bulkDelete(deleteUserIds);
        if (upserts.length > 0) await db.cashier_sessions.bulkPut(upserts);
      }

      if (devicesList.length > 0) {
        await db.metadata.put({ key: 'pos_devices', value: devicesList });
      }

      const brandSettings: BrandSettings = {
        brand_name: String(settingsObj.brand_name ?? 'SIMORA'),
        currency: String(settingsObj.currency ?? 'EGP'),
        receipt_header: String(settingsObj.receipt_header ?? ''),
        receipt_footer: String(settingsObj.receipt_footer ?? 'شكراً لتسوقكم معنا'),
        return_policy: String(settingsObj.return_policy ?? 'الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة'),
        paper_width: Number(settingsObj.paper_width) === 58 ? 58 : 80,
        theme: parseBrandTheme(settingsObj.brand_theme),
      };
      await db.metadata.put({ key: 'brand_settings', value: brandSettings });
      await db.metadata.put({ key: 'last_catalog_sync', value: serverTime });
    }
  );

  return {
    productsSynced: products.length,
    variantsSynced: adjustedVariants.length,
  };
}
