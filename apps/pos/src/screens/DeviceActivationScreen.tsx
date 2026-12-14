import React, { useState, useEffect } from 'react';
import db from '../lib/db/schema';
import { BRAND_NAME } from '../lib/theme';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

// ─── Helpers ───────────────────────────────────────────────────────────────

/** Generate a hardware fingerprint unique to this machine + user data directory.
 *  In Electron: window.electronAPI.getMachineId() (injected by preload).
 *  Fallback: derive from navigator.userAgent + screen dimensions + stored random ID.
 */
async function getHardwareFingerprint(): Promise<string> {
  // Try Electron preload bridge first
  if (typeof window !== 'undefined' && (window as unknown as Record<string, unknown>).electronAPI) {
    const api = (window as unknown as Record<string, { getMachineId?: () => Promise<string> }>).electronAPI;
    if (typeof api.getMachineId === 'function') {
      try {
        return await api.getMachineId();
      } catch {
        // fall through
      }
    }
  }

  // Fallback: persistent random ID stored in localStorage
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_hw_id') : null;
  if (stored) return stored;
  const random = crypto.randomUUID();
  if (typeof localStorage !== 'undefined') localStorage.setItem('simora_pos_hw_id', random);
  return random;
}

/** Format code as SIMORA-XXXX-YYYY-ZZZZ while user types */
function formatCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const prefix = 'SIMORA';
  // If user is typing without the prefix, add it
  const body = clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
  const parts = [];
  for (let i = 0; i < body.length && i < 12; i += 4) {
    parts.push(body.slice(i, i + 4));
  }
  const formatted = parts.length > 0 ? `${prefix}-${parts.join('-')}` : '';
  return formatted;
}

/** Set by the POS when the server says this device has no valid license (legacy installs). */
export const FORCE_ACTIVATION_KEY = 'simora_pos_force_activation';

// ─── Component ─────────────────────────────────────────────────────────────

interface Props {
  onActivated: () => void;
}

export default function DeviceActivationScreen({ onActivated }: Props) {
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'check' | 'input' | 'activating'>('check');

  // On mount: check if device is already activated
  useEffect(() => {
    db.metadata.get('activation_state').then((meta) => {
      if (meta?.value && typeof meta.value === 'object') {
        const state = meta.value as { tenant_id?: string; device_id?: string; license_id?: string };
        const forced = typeof localStorage !== 'undefined' && localStorage.getItem(FORCE_ACTIVATION_KEY) === '1';
        if (state.tenant_id && state.device_id && (state.license_id || !forced)) {
          // Already activated — notify parent immediately
          onActivated();
          return;
        }
      }
      setStep('input');
    }).catch(() => setStep('input'));
  }, [onActivated]);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanCode = code.replace(/\s/g, '');
    if (cleanCode.length < 18) { // SIMORA-XXXX-YYYY-ZZZZ = 18 chars
      setError('كود التفعيل يجب أن يكون بالصيغة: SIMORA-XXXX-YYYY-ZZZZ');
      return;
    }
    if (!deviceName.trim()) {
      setError('يرجى إدخال اسم للجهاز');
      return;
    }
    if (!isSupabaseConfigured) {
      setError('لم يتم إعداد الاتصال بالخادم — تحقق من إعدادات الشبكة');
      return;
    }

    setLoading(true);
    setStep('activating');

    try {
      const fingerprint = await getHardwareFingerprint();

      const { data, error: rpcError } = await supabase.rpc('activate_pos_device', {
        p_activation_code: cleanCode,
        p_hardware_fingerprint: fingerprint,
        p_device_name: deviceName.trim(),
      });

      if (rpcError) {
        throw new Error(rpcError.message);
      }

      const result = data as {
        success: boolean;
        tenant_id?: string;
        device_id?: string;
        tenant_name?: string;
        tenant_slug?: string;
        device_prefix?: string;
        license_id?: string;
        expires_at?: string | null;
        error?: string;
      };

      if (!result?.success) {
        throw new Error(result?.error || 'فشل التفعيل — تحقق من الكود وأعد المحاولة');
      }

      // Never re-point a device that still holds unsynced sales of ANOTHER store: they would be
      // uploaded into the wrong tenant. The sales stay on this device untouched.
      const previous = (await db.metadata.get('activation_state'))?.value as { tenant_id?: string } | undefined;
      const queued = await db.outbox.count();
      if (previous?.tenant_id && previous.tenant_id !== result.tenant_id && queued > 0) {
        throw new Error('pending_sales_other_tenant');
      }

      // Store activation state in Dexie metadata
      await db.metadata.put({
        key: 'activation_state',
        value: {
          tenant_id: result.tenant_id,
          device_id: result.device_id,
          tenant_name: result.tenant_name,
          tenant_slug: result.tenant_slug,
          hardware_fingerprint: fingerprint,
          license_id: result.license_id,
          device_prefix: result.device_prefix,
          subscription_expires_at: result.expires_at ?? null,
          activated_at: new Date().toISOString(),
        },
      });

      // Also persist tenant_id + device_id in localStorage for quick access
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('simora_pos_tenant_id', result.tenant_id!);
        localStorage.setItem('simora_pos_device_id', result.device_id!);
        localStorage.removeItem(FORCE_ACTIVATION_KEY);
        if (result.device_prefix) localStorage.setItem('simora_pos_device_prefix', result.device_prefix);
      }

      onActivated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ غير معروف';
      setError(translateError(msg));
      setStep('input');
    } finally {
      setLoading(false);
    }
  }

  function translateError(msg: string): string {
    if (msg.includes('invalid_code') || msg.includes('not found')) return 'كود التفعيل غير صحيح أو منتهي الصلاحية';
    if (msg.includes('already_activated')) return 'هذا الكود مستخدم بالفعل على جهاز آخر';
    if (msg.includes('device_limit')) return 'تم بلوغ الحد الأقصى لعدد الأجهزة المسموح بها في الاشتراك';
    if (msg.includes('tenant_suspended')) return 'حساب المتجر موقوف — تواصل مع الدعم الفني';
    if (msg.includes('pending_sales_other_tenant')) return 'يوجد مبيعات غير مُزامنة لمتجر آخر على هذا الجهاز — قم بمزامنتها أولاً قبل التفعيل لمتجر مختلف';
    if (msg.includes('subscription_expired')) return 'انتهى اشتراك المتجر — تواصل مع 911 Systems للتجديد';
    if (msg.includes('subscription_suspended')) return 'الاشتراك موقوف — تواصل مع 911 Systems';
    if (msg.includes('license_revoked') || msg.includes('license_expired')) return 'كود التفعيل ملغي أو منتهي';
    if (msg.includes('license_bound_to_another_device')) return 'هذا الكود مفعّل بالفعل على جهاز آخر';
    if (msg.includes('AUTH_REQUIRED') || msg.includes('auth')) return 'خطأ في الاتصال بالخادم — تأكد من الاتصال بالإنترنت';
    if (msg.includes('fetch') || msg.includes('network')) return 'لا يوجد اتصال بالإنترنت — التفعيل يتطلب اتصالاً';
    return msg;
  }

  // ─── Styles ──────────────────────────────────────────────────────────────

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    background: 'var(--surface)',
    color: 'var(--text)',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    direction: 'rtl',
  };

  const cardStyle: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--line)',
    borderRadius: 'var(--radius)',
    padding: '48px 40px',
    width: '380px',
    textAlign: 'center',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '12px 16px',
    background: 'var(--surface)',
    border: '1px solid var(--line)',
    color: '#fff',
    textAlign: 'center',
    fontSize: '1rem',
    boxSizing: 'border-box',
    borderRadius: 'var(--radius-sm)',
    letterSpacing: '0.08em',
    fontFamily: 'monospace',
  };

  const btnStyle: React.CSSProperties = {
    width: '100%',
    padding: '14px',
    background: loading ? 'var(--surface-3)' : 'var(--brand)',
    border: 'none',
    color: 'var(--on-brand)',
    fontWeight: 700,
    fontSize: '1rem',
    cursor: loading ? 'not-allowed' : 'pointer',
    borderRadius: 'var(--radius-sm)',
    marginTop: '8px',
    transition: 'background 0.15s',
  };

  if (step === 'check') {
    return (
      <div style={containerStyle}>
        <div style={cardStyle}>
          <div style={{ color: 'var(--brand-text)', fontSize: '1.5rem', fontWeight: 700, letterSpacing: '0.2em', marginBottom: '16px' }}>
            {BRAND_NAME} POS
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>جارٍ التحقق من حالة الجهاز...</div>
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        {/* Header */}
        <div style={{ color: 'var(--brand-text)', fontSize: '1.5rem', fontWeight: 700, letterSpacing: '0.2em', marginBottom: '4px' }}>
          {BRAND_NAME} POS
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '0.75rem', marginBottom: '32px' }}>
          تفعيل الجهاز
        </div>

        {/* Lock icon */}
        <div style={{ fontSize: '3rem', marginBottom: '20px' }}>🔐</div>

        <div style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: '24px', lineHeight: 1.6 }}>
          هذا الجهاز يحتاج إلى تفعيل.
          <br />
          أدخل كود التفعيل الذي حصلت عليه من المتجر.
        </div>

        <form onSubmit={handleActivate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Activation code */}
          <div style={{ textAlign: 'right' }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--muted)', display: 'block', marginBottom: '4px' }}>
              كود التفعيل
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(formatCode(e.target.value))}
              placeholder="SIMORA-XXXX-YYYY-ZZZZ"
              maxLength={22}
              disabled={loading}
              autoFocus
              style={inputStyle}
              dir="ltr"
            />
          </div>

          {/* Device name */}
          <div style={{ textAlign: 'right' }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--muted)', display: 'block', marginBottom: '4px' }}>
              اسم الجهاز (للمعرفة)
            </label>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="مثال: كاشير 1 - الفرع الرئيسي"
              maxLength={80}
              disabled={loading}
              style={{ ...inputStyle, fontFamily: 'system-ui, -apple-system, sans-serif', letterSpacing: 'normal' }}
            />
          </div>

          {/* Error */}
          {error && (
            <div style={{ color: 'var(--bad)', fontSize: '0.8rem', background: 'var(--bad-bg)', padding: '10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--bad-line)' }}>
              {error}
            </div>
          )}

          {/* Submit */}
          <button type="submit" disabled={loading} style={btnStyle}>
            {loading ? '⏳ جارٍ التفعيل...' : '✅ تفعيل الجهاز'}
          </button>
        </form>

        {/* Code format hint */}
        <div style={{ color: 'var(--faint)', fontSize: '0.65rem', marginTop: '20px', lineHeight: 1.5 }}>
          صيغة الكود: SIMORA-XXXX-YYYY-ZZZZ
          <br />
          احصل على كود التفعيل من صاحب المتجر
        </div>
      </div>
    </div>
  );
}
