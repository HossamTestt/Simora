import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSessionStore } from '../../stores/sessionStore';
import { Badge } from '../ui/Badge';
import { flushOutbox, getPendingCount, getDeadLetterCount, requeueDeadLetters } from '../../lib/sync/syncEngine';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { getPOSText } from '../../lib/i18n';
import { Brand911Logo } from '../ui/Brand911Logo';
import db from '../../lib/db/schema';
import { friendlySyncError, formatElapsed } from '../../lib/format';
import { BRAND_NAME, getThemeMode, setThemeMode, type ThemeMode } from '../../lib/theme';
import type { BrandSettings } from '../../types/pos';

interface OutboxEntry {
  id: string;
  type: string;
  attempts: number;
  created_at: string;
  last_error?: string;
  dead_at?: string;
}

interface POSLayoutProps {
  left: React.ReactNode;
  right: React.ReactNode;
  onSyncComplete?: () => void;
}

export function POSLayout({ left, right, onSyncComplete }: POSLayoutProps) {
  const { cashier, shift, isOnline, lang, toggleLang } = useSessionStore();
  const t = getPOSText(lang);
  const [pendingCount, setPendingCount] = useState(0);
  const [deadCount, setDeadCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_last_sync') : null)
  );
  const [showOutboxModal, setShowOutboxModal] = useState(false);
  const [outboxItems, setOutboxItems] = useState<OutboxEntry[]>([]);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [schemaError, setSchemaError] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isAuthed, setIsAuthed] = useState(false);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [supaUrl, setSupaUrl] = useState(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_supabase_url') || '' : '')
  );
  const [supaKey, setSupaKey] = useState(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_supabase_anon_key') || '' : '')
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [connectMsg, setConnectMsg] = useState<string | null>(null);
  const [brandName, setBrandName] = useState(BRAND_NAME);
  const [now, setNow] = useState(() => Date.now());
  const [themeMode, setMode] = useState<ThemeMode>(getThemeMode);
  const toggleThemeMode = () => {
    const next: ThemeMode = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    setMode(next);
  };

  useEffect(() => {
    db.metadata.get('brand_settings').then((m) => {
      const name = (m?.value as BrandSettings | undefined)?.brand_name;
      if (name) setBrandName(name);
    }).catch(() => {});
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const syncingRef = useRef(false);
  const onSyncCompleteRef = useRef(onSyncComplete);
  onSyncCompleteRef.current = onSyncComplete;

  const refreshPending = useCallback(async () => {
    try {
      const [count, dead] = await Promise.all([getPendingCount(), getDeadLetterCount()]);
      setPendingCount(count);
      setDeadCount(dead);
    } catch {
      // Ignore if IndexedDB not ready
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      setIsAuthed(Boolean(data.session));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
      setIsAuthed(Boolean(session));
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (syncingRef.current) return;
    if (!isSupabaseConfigured) {
      await refreshPending();
      return;
    }
    syncingRef.current = true;
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await flushOutbox();
      setPendingCount(res.pendingRemaining);
      setDeadCount(await getDeadLetterCount());
      if (!res.error && res.failed === 0) {
        const nowStr = new Date().toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-EG', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setLastSyncAt(nowStr);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('simora_pos_last_sync', nowStr);
        }
        // Wire Electron daily local JSON backup if running in Electron
        const win = window as unknown as {
          simoraElectron?: { saveDailyBackup?: (payload: unknown) => Promise<unknown> };
        };
        if (win.simoraElectron?.saveDailyBackup) {
          const [sales, shifts] = await Promise.all([db.sales.toArray(), db.shifts.toArray()]);
          win.simoraElectron.saveDailyBackup({
            backed_up_at: new Date().toISOString(),
            sales_count: sales.length,
            shifts_count: shifts.length,
            sales: sales.slice(-200),
            shifts: shifts.slice(-50),
          }).catch(() => {});
        }
      }
      if (res.schemaIncompatible) {
        setSchemaError(true);
      }
      if (res.error && res.error !== 'offline' && res.error !== 'not_configured') {
        if (res.error === 'auth_required') {
          // Handled cleanly by the 🔑 تسجيل دخول المزامنة button in header
        } else {
          // Raw error stays in the tooltip and the sync-queue diagnostics.
          setSyncError(res.error);
        }
      }
      onSyncCompleteRef.current?.();
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [refreshPending]);

  useEffect(() => {
    refreshPending();
    const timer = setInterval(() => {
      refreshPending();
      if (navigator.onLine && isSupabaseConfigured) {
        handleSyncNow();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [refreshPending, handleSyncNow]);

  useEffect(() => {
    if (isOnline && isSupabaseConfigured) {
      handleSyncNow();
    }
  }, [isOnline, handleSyncNow]);

  async function handleSaveConnection(e: React.FormEvent) {
    e.preventDefault();
    setConnectMsg(null);
    if (!isSupabaseConfigured) {
      if (!supaUrl.trim() || !supaKey.trim()) {
        setConnectMsg('أدخل رابط Supabase ومفتاح Anon Key');
        return;
      }
      localStorage.setItem('simora_pos_supabase_url', supaUrl.trim());
      localStorage.setItem('simora_pos_supabase_anon_key', supaKey.trim());
    }

    if (email.trim() && password) {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setConnectMsg(`فشل تسجيل الدخول: ${error.message}`);
        return;
      }
    } else if (isSupabaseConfigured) {
      setConnectMsg('أدخل البريد الإلكتروني وكلمة المرور');
      return;
    }

    setShowConnectModal(false);
    setSyncError(null);
    if (isSupabaseConfigured) {
      handleSyncNow();
    } else {
      window.location.reload();
    }
  }

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    background: 'var(--bg)',
    color: 'var(--text)',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    background: 'var(--surface-0)',
    borderBottom: '1px solid var(--line)',
    height: '56px',
    gap: '12px',
    flexShrink: 0,
  };

  const bodyStyle: React.CSSProperties = {
    display: 'flex',
    flex: 1,
    overflow: 'hidden',
  };

  const leftPaneStyle: React.CSSProperties = {
    flex: '1 1 60%',
    overflowY: 'auto',
    borderInlineEnd: '1px solid var(--line)',
    padding: '16px',
  };

  const rightPaneStyle: React.CSSProperties = {
    flex: '0 0 400px',
    overflowY: 'auto',
    padding: '14px 16px',
    background: 'var(--surface-0)',
    display: 'flex',
    flexDirection: 'column',
  };

  return (
    <div style={containerStyle}>
      {schemaError && (
        <div
          style={{
            background: 'var(--bad-line)',
            color: '#fef2f2',
            padding: '8px 16px',
            fontSize: '0.85rem',
            fontWeight: 700,
            textAlign: 'center',
          }}
        >
          ⚠ تحديث مطلوب: إصدار التطبيق غير متوافق مع الخادم — Update Required
        </div>
      )}

      {syncError && (
        <div
          style={{
            background: 'var(--warn-bg)',
            color: 'var(--warn)',
            padding: '6px 16px',
            fontSize: '0.8rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            direction: lang === 'ar' ? 'rtl' : 'ltr',
            borderBottom: '1px solid var(--warn-line)',
          }}
        >
          <span title={syncError}>⚠ {friendlySyncError(syncError, lang)}</span>
          <button
            onClick={() => setSyncError(null)}
            style={{ background: 'none', border: 'none', color: 'var(--warn)', cursor: 'pointer', fontSize: '0.9rem' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <span
            style={{
              width: '32px', height: '32px', borderRadius: '9px', flexShrink: 0,
              background: 'linear-gradient(135deg, var(--brand), var(--brand-light))', color: 'var(--on-brand)',
              display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.95rem',
            }}
          >
            {brandName.trim().charAt(0).toUpperCase()}
          </span>
          <span style={{ color: 'var(--brand-text)', fontWeight: 800, fontSize: '1rem', letterSpacing: '0.1em', whiteSpace: 'nowrap' }}>
            {brandName}
          </span>
          {cashier && (
            <Badge color="gray">{cashier.device_id}</Badge>
          )}
          {shift && (
            <span title={new Date(shift.opened_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-EG')}>
              <Badge color="gold">
                {lang === 'ar' ? 'الوردية' : 'Shift'} <span className="num" style={{ marginInlineStart: '4px' }}>{formatElapsed(shift.opened_at, now)}</span>
              </Badge>
            </span>
          )}
          {lastSyncAt && (
            <span style={{ fontSize: '0.75rem', color: 'var(--faint)', whiteSpace: 'nowrap' }}>
              {lang === 'ar' ? `آخر مزامنة ${lastSyncAt}` : `Synced ${lastSyncAt}`}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={() => setShowAboutModal(true)}
            title="911 Systems · Simora POS"
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              color: 'var(--muted)',
              padding: '4px 8px',
              fontSize: '0.72rem',
              cursor: 'pointer',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            ℹ
          </button>
          <button
            type="button"
            onClick={toggleThemeMode}
            title={lang === 'ar' ? (themeMode === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن') : (themeMode === 'dark' ? 'Light mode' : 'Dark mode')}
            aria-label={themeMode === 'dark' ? 'Light mode' : 'Dark mode'}
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              color: 'var(--text)',
              padding: '4px 8px',
              fontSize: '0.8rem',
              cursor: 'pointer',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            {themeMode === 'dark' ? '☀' : '☾'}
          </button>
          <button
            type="button"
            onClick={toggleLang}
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              color: 'var(--brand-text)',
              padding: '4px 8px',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            {lang === 'ar' ? 'EN' : 'عربي'}
          </button>
          {deadCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                const list = await db.outbox.toArray();
                setOutboxItems(list);
                setShowOutboxModal(true);
              }}
              title={lang === 'ar' ? 'عمليات رفضها الخادم — محفوظة على الجهاز' : 'Rejected by server — kept on this device'}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            >
              <Badge color="red">
                ⚠ {deadCount} {lang === 'ar' ? 'فشلت المزامنة' : 'Sync failed'}
              </Badge>
            </button>
          )}
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                const list = await db.outbox.toArray();
                setOutboxItems(list);
                setShowOutboxModal(true);
              }}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            >
              <Badge color="gold">
                ⏳ {pendingCount} {t.pendingSync}
              </Badge>
            </button>
          )}
          {(!isSupabaseConfigured || !isAuthed) && (
            <button
              onClick={() => setShowConnectModal(true)}
              style={{
                background: 'var(--brand-soft)',
                border: '1px solid var(--brand)',
                color: 'var(--brand-text)',
                padding: '4px 10px',
                fontSize: '0.75rem',
                cursor: 'pointer',
                borderRadius: 'var(--radius-sm)',
                fontWeight: 600,
              }}
            >
              {!isSupabaseConfigured ? t.dbConfigBtn : t.syncLoginBtn}
            </button>
          )}
          <button
            onClick={() => {
              if (!isAuthed) {
                setShowConnectModal(true);
              } else {
                handleSyncNow();
              }
            }}
            disabled={syncing || !isOnline || !isSupabaseConfigured}
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              color: isOnline && isSupabaseConfigured ? 'var(--brand-text)' : 'var(--faint)',
              padding: '4px 10px',
              fontSize: '0.75rem',
              cursor: isOnline && !syncing && isSupabaseConfigured ? 'pointer' : 'not-allowed',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            {syncing ? t.syncing : t.syncNow}
          </button>
          <Badge color={isOnline ? 'green' : 'red'}>
            {isOnline ? t.online : t.offline}
          </Badge>
          {cashier && (
            <span style={{ fontSize: '0.875rem', color: 'var(--muted)' }}>
              {cashier.full_name}
            </span>
          )}
        </div>
      </header>

      {/* Body: split layout */}
      <div style={bodyStyle}>
        <main style={leftPaneStyle}>{left}</main>
        <aside style={rightPaneStyle}>{right}</aside>
      </div>

      {/* First-Run Supabase Connect Modal */}
      {showConnectModal && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200,
          }}
        >
          <form
            onSubmit={handleSaveConnection}
            style={{
              background: 'var(--surface)', border: '1px solid var(--line)', padding: '24px',
              width: '400px', borderRadius: 'var(--radius)', direction: 'rtl',
              display: 'flex', flexDirection: 'column', gap: '12px',
            }}
          >
            <div style={{ color: 'var(--brand-text)', fontWeight: 700, fontSize: '1.05rem' }}>
              {isSupabaseConfigured ? 'تسجيل دخول الموظف / المالك للمزامنة' : 'ربط الكاشير بقاعدة بيانات المتجر (Supabase)'}
            </div>
            {!isSupabaseConfigured && (
              <>
                <input
                  type="url"
                  placeholder="Supabase URL (https://xxx.supabase.co)"
                  value={supaUrl}
                  onChange={(e) => setSupaUrl(e.target.value)}
                  style={{ padding: '8px', background: 'var(--surface)', border: '1px solid var(--line)', color: '#fff', direction: 'ltr' }}
                />
                <input
                  type="text"
                  placeholder="Supabase Anon Key (eyJ...)"
                  value={supaKey}
                  onChange={(e) => setSupaKey(e.target.value)}
                  style={{ padding: '8px', background: 'var(--surface)', border: '1px solid var(--line)', color: '#fff', direction: 'ltr' }}
                />
              </>
            )}
            <input
              type="email"
              placeholder="بريد الموظف / المالك (اختياري)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ padding: '8px', background: 'var(--surface)', border: '1px solid var(--line)', color: '#fff', direction: 'ltr' }}
            />
            <input
              type="password"
              placeholder="كلمة المرور"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ padding: '8px', background: 'var(--surface)', border: '1px solid var(--line)', color: '#fff', direction: 'ltr' }}
            />
            {connectMsg && (
              <div style={{ color: 'var(--bad)', fontSize: '0.75rem' }}>{connectMsg}</div>
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                style={{ flex: 1, padding: '10px', background: 'none', border: '1px solid var(--line)', color: 'var(--muted)', cursor: 'pointer' }}
              >
                إلغاء
              </button>
              <button
                type="submit"
                style={{ flex: 2, padding: '10px', background: 'var(--brand)', border: 'none', color: 'var(--on-brand)', fontWeight: 700, cursor: 'pointer' }}
              >
                حفظ ومزامنة الآن
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Pending / Failed Sync Diagnostics Modal */}
      {showOutboxModal && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1250,
          }}
        >
          <div
            style={{
              background: 'var(--surface-0)', border: '1px solid var(--line)', padding: '24px',
              width: '520px', maxWidth: '94vw', maxHeight: '80vh', overflowY: 'auto',
              borderRadius: 'var(--radius)', direction: lang === 'ar' ? 'rtl' : 'ltr',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ color: 'var(--brand-text)', fontWeight: 700, fontSize: '1rem' }}>
                {lang === 'ar' ? 'العمليات المعلقة بانتظار المزامنة' : 'Pending & Failed Sync Queue'}
              </span>
              <button
                onClick={() => setShowOutboxModal(false)}
                style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '1rem' }}
              >
                ✕
              </button>
            </div>
            {outboxItems.length === 0 ? (
              <div style={{ color: 'var(--ok)', fontSize: '0.85rem', padding: '20px 0', textAlign: 'center' }}>
                {lang === 'ar' ? '✓ جميع العمليات تمت مزامنتها بالكامل.' : '✓ All operations synced.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {outboxItems.map((it) => (
                  <div key={it.id} style={{ padding: '10px', background: 'var(--bg)', border: '1px solid var(--line)', fontSize: '0.78rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--brand-light)', fontWeight: 600 }}>
                      <span>{it.type.toUpperCase()}</span>
                      <span>{new Date(it.created_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-EG')}</span>
                    </div>
                    <div style={{ color: 'var(--muted)', marginTop: '4px' }}>
                      {lang === 'ar' ? `محاولات: ${it.attempts}` : `Attempts: ${it.attempts}`}
                    </div>
                    {it.dead_at && (
                      <div style={{ color: 'var(--bad)', marginTop: '4px', fontWeight: 700 }}>
                        {lang === 'ar'
                          ? '⛔ رفضها الخادم نهائياً — محفوظة على الجهاز ولن يُعاد إرسالها تلقائياً'
                          : '⛔ Rejected permanently — kept on this device, not retried automatically'}
                      </div>
                    )}
                    {it.last_error && (
                      <div style={{ color: 'var(--bad)', marginTop: '4px' }}>
                        {lang === 'ar' ? `سبب التأخير: ${it.last_error}` : `Error: ${it.last_error}`}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(outboxItems, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `simora-pending-outbox-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                style={{ padding: '8px 12px', background: 'var(--surface-2)', border: '1px solid var(--line)', color: 'var(--text)', fontSize: '0.75rem', cursor: 'pointer' }}
              >
                {lang === 'ar' ? '⬇ تصدير نسخة احتياطية JSON' : '⬇ Export Backup JSON'}
              </button>
              {outboxItems.some((it) => it.dead_at) && (
                <button
                  type="button"
                  onClick={async () => {
                    await requeueDeadLetters();
                    await refreshPending();
                    await handleSyncNow();
                    setOutboxItems(await db.outbox.toArray());
                  }}
                  style={{ padding: '8px 12px', background: 'var(--bad-bg)', border: '1px solid var(--bad-line)', color: 'var(--bad)', fontSize: '0.75rem', cursor: 'pointer' }}
                >
                  {lang === 'ar' ? '↻ إعادة محاولة العمليات المرفوضة' : '↻ Retry rejected operations'}
                </button>
              )}
              <button
                onClick={async () => {
                  await handleSyncNow();
                  const list = await db.outbox.toArray();
                  setOutboxItems(list);
                }}
                disabled={!isOnline || syncing}
                style={{ padding: '8px 16px', background: 'var(--brand)', border: 'none', color: 'var(--on-brand)', fontWeight: 700, cursor: 'pointer' }}
              >
                {syncing ? t.syncing : t.syncNow}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* About 911 Systems Modal */}
      {showAboutModal && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1250,
          }}
        >
          <div
            style={{
              background: 'var(--surface-0)', border: '1px solid var(--brand)', padding: '28px',
              width: '380px', maxWidth: '92vw', borderRadius: 'var(--radius)', textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
              <Brand911Logo variant="horizontal" theme="dark" showDescriptor />
            </div>
            <div style={{ color: 'var(--brand-light)', fontWeight: 700, fontSize: '1.1rem', marginBottom: '4px' }}>
              Simora POS
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '0.8rem', marginBottom: '14px' }}>
              Smart Systems. Bigger Possibilities.
            </div>
            <div style={{ color: 'var(--faint)', fontSize: '0.72rem', borderTop: '1px solid var(--line)', paddingTop: '12px', marginBottom: '16px' }}>
              Version 0.1.0 · Publisher: 911 Systems
              <br />
              © 2026 911 Systems. All rights reserved.
            </div>
            <button
              onClick={() => setShowAboutModal(false)}
              style={{ padding: '8px 24px', background: 'var(--brand)', border: 'none', color: 'var(--on-brand)', fontWeight: 700, cursor: 'pointer' }}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default POSLayout;
