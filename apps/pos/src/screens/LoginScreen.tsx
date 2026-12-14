import React, { useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useSessionStore } from '../stores/sessionStore';
import { syncCatalog } from '../lib/sync/catalogSync';
import { getPOSText } from '../lib/i18n';
import db from '../lib/db/schema';
import { BRAND_NAME } from '../lib/theme';
import type { CashierSession } from '../types/pos';

// Helper: SHA-256 via SubtleCrypto (works offline)
export async function hashPin(pin: string): Promise<string> {
  const salt = 'simora-pos-v1';
  const data = new TextEncoder().encode(salt + pin);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface Props {
  onLoginSuccess: () => void;
}

type LoginMode = 'email' | 'pin_setup' | 'pin_login';

const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '↵'];
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

function getPinLockState(): { attempts: number; lockedUntil: number } {
  try {
    const raw = localStorage.getItem('simora_pos_pin_lock');
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { attempts: 0, lockedUntil: 0 };
}

function setPinLockState(attempts: number, lockedUntil: number) {
  try {
    localStorage.setItem('simora_pos_pin_lock', JSON.stringify({ attempts, lockedUntil }));
  } catch {
    // ignore
  }
}

/** Online fallback for staff PINs created in the dashboard (server-side verify_pos_pin). */
async function verifyPinOnline(pin: string): Promise<CashierSession | null> {
  if (!isSupabaseConfigured || (typeof navigator !== 'undefined' && !navigator.onLine)) return null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return null;
    const activation = (await db.metadata.get('activation_state'))?.value as
      | { tenant_id?: string; device_id?: string }
      | undefined;
    const tenantId =
      activation?.tenant_id ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : null);
    if (!tenantId) return null;
    const deviceId =
      (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_id')) ||
      activation?.device_id ||
      'POS-01';
    const devicePrefix =
      (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_prefix')) || 'P1';
    const { data, error } = await supabase.rpc('verify_pos_pin', {
      p_tenant_id: tenantId,
      p_device_id: deviceId,
      p_pin: pin,
    });
    if (error || !data) return null;
    const res = data as {
      ok: boolean;
      staff?: { id: string; auth_user_id?: string | null; full_name?: string; role?: string; permissions?: Record<string, boolean> };
    };
    if (!res.ok || !res.staff) return null;
    const userId = String(res.staff.auth_user_id || res.staff.id);
    const prev = await db.cashier_sessions.get(userId);
    const session: CashierSession = {
      user_id: userId,
      full_name: res.staff.full_name || prev?.full_name || 'Staff',
      role: res.staff.role || prev?.role || 'staff',
      pin_hash: await hashPin(pin),
      permissions: res.staff.permissions || prev?.permissions || {},
      device_id: deviceId,
      device_prefix: devicePrefix,
      shift_id: prev?.shift_id ?? null,
    };
    await db.cashier_sessions.put(session);
    return session;
  } catch {
    return null;
  }
}

export default function LoginScreen({ onLoginSuccess }: Props) {
  const { setSession, setShift, lang, toggleLang } = useSessionStore();
  const t = getPOSText(lang);
  const isAr = lang === 'ar';

  const [mode, setMode] = useState<LoginMode>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingSession, setPendingSession] = useState<CashierSession | null>(null);
  const [newPin, setNewPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string>('');
  const [branchLabel, setBranchLabel] = useState<string>('');

  // Check if this device already has a Quick PIN configured
  useEffect(() => {
    async function detectMode() {
      try {
        const activation = await db.metadata.get('activation_state');
        const actVal = activation?.value as { tenant_name?: string; email?: string } | undefined;
        if (actVal?.tenant_name) setBranchLabel(actVal.tenant_name);
        const cached = await db.cashier_sessions.toArray();
        if (cached.some((c) => Boolean(c.pin_hash))) {
          setMode('pin_login');
        }
      } catch {
        // ignore
      }
    }
    detectMode();
  }, []);

  async function finalizeLogin(session: CashierSession) {
    setSession(session);
    const openShift = await db.shifts.where('status').equals('open').first();
    if (openShift) {
      setShift(openShift);
    }
    onLoginSuccess();
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError(t.errMissingCreds);
      return;
    }

    if (!isSupabaseConfigured) {
      setError(t.errNotConfigured);
      return;
    }

    setLoading(true);
    setLoadingStatus(t.verifying);

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authError || !authData.user) {
        throw new Error(t.errInvalidCreds);
      }

      setLoadingStatus(t.syncingCatalog);

      // A device activated with a license code is bound to that tenant: only accept a member of it.
      const priorMeta = await db.metadata.get('activation_state');
      const priorActivation = (priorMeta?.value ?? {}) as Record<string, unknown>;
      const licensedTenantId =
        typeof priorActivation.license_id === 'string' && typeof priorActivation.tenant_id === 'string'
          ? priorActivation.tenant_id
          : null;

      let membershipQuery = supabase
        .from('tenant_members')
        .select('tenant_id, role, permissions, tenants(id, name, slug)')
        .eq('user_id', authData.user.id)
        .eq('is_active', true);
      if (licensedTenantId) membershipQuery = membershipQuery.eq('tenant_id', licensedTenantId);
      const { data: membership, error: memError } = await membershipQuery.limit(1).maybeSingle();

      if (licensedTenantId && !membership) {
        await supabase.auth.signOut().catch(() => {});
        throw new Error(
          isAr
            ? 'هذا الحساب ليس موظفاً في المتجر المفعّل على هذا الجهاز.'
            : 'This account is not a member of the store this device is activated for.'
        );
      }

      if (memError || !membership) {
        const storedTenantId =
          typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : null;
        if (!storedTenantId) {
          throw new Error(t.errNoTenant);
        }
      }

      const tenantId =
        membership?.tenant_id ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_tenant_id') : '') ||
        '';
      const tenantData = membership?.tenants as unknown as
        | { id: string; name: string; slug: string }
        | undefined;
      const tenantName = tenantData?.name || 'SIMORA';
      const tenantSlug = tenantData?.slug || 'simora';

      const activeDeviceId =
        (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_id')) ||
        (typeof priorActivation.device_id === 'string' ? priorActivation.device_id : '') ||
        'POS-01';
      const activePrefix =
        (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_prefix')) || 'P1';

      if (tenantId) {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('simora_pos_tenant_id', tenantId);
        }
        // Merge, never overwrite: keeps license_id / hardware_fingerprint from device activation.
        await db.metadata.put({
          key: 'activation_state',
          value: {
            ...priorActivation,
            tenant_id: tenantId,
            device_id: activeDeviceId,
            tenant_name: tenantName,
            tenant_slug: tenantSlug,
            user_id: authData.user.id,
            email: authData.user.email,
            activated_at:
              typeof priorActivation.activated_at === 'string'
                ? priorActivation.activated_at
                : new Date().toISOString(),
          },
        });
      }

      setLoadingStatus(t.syncingProducts);
      try {
        await syncCatalog(true);
      } catch (syncErr) {
        console.warn('[LoginScreen] Catalog sync warning:', syncErr);
      }

      const existing = await db.cashier_sessions.where('user_id').equals(authData.user.id).first();
      const fullName =
        (authData.user.user_metadata?.full_name as string) || authData.user.email || 'Cashier';
      const userRole = (membership?.role as string) || 'owner';

      const session: CashierSession = {
        user_id: authData.user.id,
        full_name: fullName,
        role: userRole as 'owner' | 'admin' | 'cashier',
        pin_hash: existing?.pin_hash || '',
        permissions: (membership?.permissions as Record<string, boolean>) || {
          pos_sell: true,
          pos_return: true,
          pos_discount_unlimited: true,
        },
        device_id: activeDeviceId,
        device_prefix: activePrefix,
        shift_id: null,
      };

      await db.cashier_sessions.put(session);

      if (!session.pin_hash) {
        setPendingSession(session);
        setMode('pin_setup');
      } else {
        await finalizeLogin(session);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.errLoginFailed;
      setError(msg);
    } finally {
      setLoading(false);
      setLoadingStatus('');
    }
  }

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingSession) return;
    setError(null);

    const cleaned = newPin.trim();
    if (cleaned.length < 4) {
      setError(t.pinMinError);
      return;
    }

    const hashed = await hashPin(cleaned);
    const updated: CashierSession = { ...pendingSession, pin_hash: hashed };
    await db.cashier_sessions.put(updated);
    await finalizeLogin(updated);
  }

  async function handleSkipPin() {
    if (!pendingSession) return;
    await finalizeLogin(pendingSession);
  }

  const handlePinKey = useCallback(
    async (key: string) => {
      if (loading) return;
      setError(null);

      if (key === '⌫') {
        setPinInput((p) => p.slice(0, -1));
        return;
      }

      if (key === '↵') {
        const lock = getPinLockState();
        if (lock.lockedUntil > Date.now()) {
          const secs = Math.ceil((lock.lockedUntil - Date.now()) / 1000);
          setError(isAr ? `تم قفل المحاولات مؤقتاً (${secs} ثانية)` : `Too many failed attempts. Wait ${secs}s`);
          setPinInput('');
          return;
        }
        if (pinInput.length < 4) {
          setError(t.pinMinError);
          return;
        }
        setLoading(true);
        try {
          const hashed = await hashPin(pinInput);
          const allStaff = await db.cashier_sessions.toArray();
          let matched = allStaff.find((s) => s.pin_hash === hashed);
          if (!matched) {
            // PIN set from the dashboard: verify it server-side once, then remember it on this
            // device so the cashier can unlock offline later. Hashes never leave the server.
            matched = (await verifyPinOnline(pinInput)) ?? undefined;
          }
          if (matched) {
            setPinLockState(0, 0);
            await finalizeLogin(matched);
          } else {
            const nextAttempts = lock.attempts + 1;
            if (nextAttempts >= MAX_PIN_ATTEMPTS) {
              setPinLockState(0, Date.now() + LOCKOUT_MS);
              setError(
                isAr
                  ? 'تم تجاوز الحد الأقصى للمحاولات (5). تم الإقفال لمدة 60 ثانية.'
                  : 'Max PIN attempts (5) reached. Locked for 60 seconds.'
              );
            } else {
              setPinLockState(nextAttempts, 0);
              setError(`${t.pinWrongError} (${nextAttempts}/${MAX_PIN_ATTEMPTS})`);
            }
            setPinInput('');
          }
        } finally {
          setLoading(false);
        }
        return;
      }

      if (pinInput.length < 8) {
        setPinInput((p) => p + key);
      }
    },
    [loading, pinInput, t.pinMinError, t.pinWrongError]
  );

  useEffect(() => {
    if (mode !== 'pin_login') return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key >= '0' && e.key <= '9') {
        handlePinKey(e.key);
      } else if (e.key === 'Backspace') {
        handlePinKey('⌫');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handlePinKey('↵');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handlePinKey]);

  async function handleSwitchToEmail() {
    setError(null);
    setPinInput('');
    if (isSupabaseConfigured) {
      await supabase.auth.signOut().catch(() => {});
    }
    setMode('email');
  }

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    background: 'var(--surface-0)',
    color: 'var(--text)',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    direction: isAr ? 'rtl' : 'ltr',
    position: 'relative',
  };

  const cardStyle: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--line)',
    borderRadius: '6px',
    padding: '36px 32px',
    width: '390px',
    maxWidth: '92vw',
    boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
    textAlign: 'center',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '12px 14px',
    background: 'var(--surface-0)',
    border: '1px solid var(--line)',
    borderRadius: 'var(--radius)',
    color: 'var(--text)',
    fontSize: '0.95rem',
    boxSizing: 'border-box',
    outline: 'none',
  };

  const buttonStyle: React.CSSProperties = {
    width: '100%',
    padding: '14px',
    background: loading ? 'var(--surface-3)' : 'var(--brand)',
    color: 'var(--surface-0)',
    border: 'none',
    borderRadius: 'var(--radius)',
    fontSize: '1rem',
    fontWeight: 700,
    cursor: loading ? 'not-allowed' : 'pointer',
    marginTop: '8px',
  };

  return (
    <div style={containerStyle}>
      <button
        type="button"
        onClick={toggleLang}
        style={{
          position: 'absolute',
          top: '16px',
          right: isAr ? undefined : '16px',
          left: isAr ? '16px' : undefined,
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          color: 'var(--brand-text)',
          padding: '6px 12px',
          fontSize: '0.8rem',
          fontWeight: 700,
          borderRadius: 'var(--radius)',
          cursor: 'pointer',
        }}
      >
        {isAr ? 'English' : 'العربية'}
      </button>

      <div style={cardStyle}>
        <div style={{ color: 'var(--brand-text)', fontSize: '1.75rem', fontWeight: 800, letterSpacing: '0.15em', marginBottom: '6px' }}>
          {BRAND_NAME} POS
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: '24px' }}>
          {branchLabel ? `${branchLabel} · ` : ''}
          {mode === 'pin_login'
            ? t.pinLoginTitle
            : mode === 'pin_setup'
            ? t.pinSetupTitle
            : t.brandSub}
        </div>

        {error && (
          <div style={{ background: 'var(--bad-bg)', border: '1px solid var(--bad-line)', color: 'var(--bad)', padding: '10px 12px', borderRadius: 'var(--radius)', fontSize: '0.82rem', marginBottom: '16px', textAlign: isAr ? 'right' : 'left' }}>
            {error}
          </div>
        )}

        {loadingStatus && (
          <div style={{ background: 'var(--ok-bg)', border: '1px solid var(--ok-line)', color: 'var(--ok)', padding: '10px 12px', borderRadius: 'var(--radius)', fontSize: '0.82rem', marginBottom: '16px', textAlign: 'center' }}>
            ⏳ {loadingStatus}
          </div>
        )}

        {mode === 'email' && (
          <>
            <form onSubmit={handleEmailLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: isAr ? 'right' : 'left' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '6px' }}>
                  {t.emailLabel}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  disabled={loading}
                  required
                  autoFocus
                  dir="ltr"
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '6px' }}>
                  {t.passwordLabel}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  disabled={loading}
                  required
                  dir="ltr"
                  style={inputStyle}
                />
              </div>

              <button type="submit" disabled={loading} style={buttonStyle}>
                {loading ? t.loggingIn : t.loginBtn}
              </button>
            </form>

            <div style={{ marginTop: '22px', paddingTop: '14px', borderTop: '1px solid var(--surface-2)', color: 'var(--faint)', fontSize: '0.75rem', lineHeight: 1.6 }}>
              {t.loginFooter}
            </div>
          </>
        )}

        {mode === 'pin_setup' && (
          <form onSubmit={handleSavePin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ color: 'var(--muted)', fontSize: '0.8rem', lineHeight: 1.5 }}>{t.pinSetupDesc}</div>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder={t.pinPlaceholder}
              autoFocus
              dir="ltr"
              style={{ ...inputStyle, textAlign: 'center', fontSize: '1.25rem', letterSpacing: '0.35em' }}
            />
            <button type="submit" style={buttonStyle}>
              {t.pinSaveBtn}
            </button>
            <button
              type="button"
              onClick={handleSkipPin}
              style={{ background: 'none', border: '1px solid var(--line)', color: 'var(--muted)', padding: '10px', borderRadius: 'var(--radius)', cursor: 'pointer', fontSize: '0.85rem' }}
            >
              {t.pinSkipBtn}
            </button>
          </form>
        )}

        {mode === 'pin_login' && (
          <>
            <div style={{ marginBottom: '20px', height: '20px' }}>
              {Array.from({ length: Math.max(4, pinInput.length) }, (_, i) => (
                <span
                  key={i}
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    background: i < pinInput.length ? 'var(--brand)' : 'var(--line)',
                    border: '1px solid var(--brand)',
                    display: 'inline-block',
                    margin: '0 4px',
                  }}
                />
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '20px', direction: 'ltr' }}>
              {PIN_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handlePinKey(key)}
                  disabled={loading}
                  style={{
                    height: '54px',
                    background: key === '↵' ? 'var(--brand)' : key === '⌫' ? 'var(--line)' : 'var(--surface-2)',
                    border: '1px solid var(--line)',
                    color: key === '↵' ? 'var(--on-brand)' : 'var(--text)',
                    fontSize: '1.25rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    borderRadius: 'var(--radius)',
                  }}
                >
                  {loading && key === '↵' ? '...' : key}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSwitchToEmail}
              style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '0.78rem', textDecoration: 'underline' }}
            >
              {t.switchAccount}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
