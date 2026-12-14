import { supabase, isSupabaseConfigured } from './supabase';
import db from './db/schema';

export const OFFLINE_GRACE_DAYS = 14;

export interface LicenseStatus {
  isValid: boolean;
  status: 'active' | 'suspended' | 'trial' | 'grace_expired' | 'unpaired' | 'unknown';
  reason?: string;
  /** Raw server reason (e.g. device_not_licensed, subscription_expired). */
  code?: string;
  daysRemaining?: number;
  lastValidatedAt?: string;
}

const PENDING_SALES_NOTE = ' المبيعات غير المُزامنة محفوظة على الجهاز وستُرفع تلقائياً بعد التجديد.';

export function licenseReasonMessage(reason: string): string {
  switch (reason) {
    case 'tenant_suspended':
      return 'تم إيقاف حساب هذا المتجر من الإدارة.' + PENDING_SALES_NOTE;
    case 'subscription_expired':
      return 'انتهى اشتراك المتجر — تواصل مع 911 Systems للتجديد.' + PENDING_SALES_NOTE;
    case 'subscription_suspended':
      return 'الاشتراك موقوف — تواصل مع 911 Systems.' + PENDING_SALES_NOTE;
    case 'device_not_licensed':
      return 'هذا الجهاز غير مرخّص. فعّل الجهاز بكود ترخيص من لوحة التحكم.' + PENDING_SALES_NOTE;
    case 'license_revoked':
    case 'license_expired':
      return 'ترخيص هذا الجهاز ملغي أو منتهي.' + PENDING_SALES_NOTE;
    case 'hardware_mismatch':
      return 'كود الترخيص مرتبط بجهاز آخر.' + PENDING_SALES_NOTE;
    default:
      return 'الاشتراك غير سارٍ.' + PENDING_SALES_NOTE;
  }
}

/** Server reasons that a fresh license activation on this device can fix. */
export const ACTIVATION_FIXABLE_REASONS = ['device_not_licensed', 'license_revoked', 'license_expired', 'hardware_mismatch'];

/**
 * Validates POS license and store subscription.
 * 1. If online: calls validate_pos_license RPC and records last validation time.
 * 2. If offline: calculates days elapsed since last successful validation.
 *    If > 14 days, invalidates license to prevent infinite offline unauthorized usage.
 */
export async function validateLicense(): Promise<LicenseStatus> {
  const activationMeta = await db.metadata.get('activation_state');
  const activationState = activationMeta?.value as {
    tenant_id?: string;
    device_id?: string;
    hardware_fingerprint?: string;
    last_validated_at?: string;
  } | undefined;

  const tenantId = activationState?.tenant_id
    ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : null);
  const deviceId = activationState?.device_id
    ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_device_id') : null)
    ?? 'POS-01';

  if (!tenantId) {
    return { isValid: false, status: 'unpaired', reason: 'لم يتم ربط الجهاز بمتجر' };
  }

  const lastValidationMeta = await db.metadata.get('license_last_validated');
  const lastValidatedStr = (typeof lastValidationMeta?.value === 'string' ? lastValidationMeta.value : null)
    ?? activationState?.last_validated_at
    ?? null;

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  // 1. ONLINE VALIDATION VIA SUPABASE RPC
  if (isOnline && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.rpc('validate_pos_license', {
        p_tenant_id: tenantId,
        p_device_id: deviceId,
        p_hardware_fingerprint: activationState?.hardware_fingerprint ?? null,
      });

      if (!error && data) {
        const res = data as {
          valid: boolean;
          reason?: string;
          tenant_status?: string;
          subscription_status?: string;
          server_time?: string;
        };

        if (res.valid) {
          const nowIso = res.server_time ?? new Date().toISOString();
          const serverMs = new Date(nowIso).getTime();
          await db.metadata.put({ key: 'license_last_validated', value: nowIso });
          await db.metadata.put({ key: 'license_status', value: 'active' });
          await db.metadata.put({ key: 'license_high_water_ms', value: serverMs });
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('simora_pos_hw_ms', String(serverMs));
          }

          return {
            isValid: true,
            status: 'active',
            daysRemaining: OFFLINE_GRACE_DAYS,
            lastValidatedAt: nowIso,
          };
        } else {
          const statusReason = res.reason ?? 'suspended';
          await db.metadata.put({ key: 'license_status', value: statusReason });
          return {
            isValid: false,
            status: 'suspended',
            code: statusReason,
            reason: licenseReasonMessage(statusReason),
          };
        }
      }
    } catch {
      // Fall through to offline check if network/RPC fails
    }
  }

  // 2. OFFLINE GRACE PERIOD & BACKWARD-CLOCK TAMPER CHECK
  const hwMeta = await db.metadata.get('license_high_water_ms');
  const hwFromDb = typeof hwMeta?.value === 'number' ? hwMeta.value : 0;
  const hwFromLs =
    typeof localStorage !== 'undefined'
      ? Number(localStorage.getItem('simora_pos_hw_ms') || '0')
      : 0;
  const highWaterMs = Math.max(hwFromDb, hwFromLs);
  const nowTime = Date.now();

  if (highWaterMs > 0 && nowTime < highWaterMs - 300_000) {
    return {
      isValid: false,
      status: 'grace_expired',
      reason: 'تم اكتشاف رجوع ساعة الجهاز للخلف — يرجى ضبط التاريخ والوقت والاتصال بالإنترنت للتحقق.',
      daysRemaining: 0,
      lastValidatedAt: lastValidatedStr ?? undefined,
    };
  }

  const nextHw = Math.max(highWaterMs, nowTime);
  await db.metadata.put({ key: 'license_high_water_ms', value: nextHw }).catch(() => {});
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('simora_pos_hw_ms', String(nextHw));
  }

  if (lastValidatedStr) {
    const lastTime = new Date(lastValidatedStr).getTime();
    const diffDays = (nowTime - lastTime) / (1000 * 60 * 60 * 24);

    if (diffDays <= OFFLINE_GRACE_DAYS) {
      const daysRemaining = Math.max(0, Math.ceil(OFFLINE_GRACE_DAYS - diffDays));
      return {
        isValid: true,
        status: 'active',
        daysRemaining,
        lastValidatedAt: lastValidatedStr,
      };
    } else {
      return {
        isValid: false,
        status: 'grace_expired',
        reason: `انتهت مهلة العمل بدون اتصال بالإنترنت (${OFFLINE_GRACE_DAYS} يوماً). يرجى الاتصال بالإنترنت لتأكيد صلاحية الاشتراك.`,
        daysRemaining: 0,
        lastValidatedAt: lastValidatedStr,
      };
    }
  }

  // Default fallback if never validated online
  return {
    isValid: true,
    status: 'trial',
    daysRemaining: OFFLINE_GRACE_DAYS,
  };
}
