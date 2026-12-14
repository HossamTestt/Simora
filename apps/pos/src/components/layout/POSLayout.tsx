import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSessionStore } from '../../stores/sessionStore';
import { Badge } from '../ui/Badge';
import { flushOutbox, getPendingCount, getDeadLetterCount, requeueDeadLetters } from '../../lib/sync/syncEngine';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { getPOSText } from '../../lib/i18n';
import { Brand911Logo } from '../ui/Brand911Logo';
import db from '../../lib/db/schema';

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
        } else if (res.error.includes('forbidden')) {
          setSyncError('هذا الحساب لا يملك صلاحية موظف/مدير في المتجر (forbidden)');
        } else {
          setSyncError(`خطأ في المزامنة: ${res.error}`);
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
    background: '#0A0A0A',
    color: '#F5F5F7',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    background: '#151515',
    borderBottom: '1px solid #2A2A2E',
    height: '52px',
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
    borderRight: '1px solid #3a3a3a',
    padding: '12px',
  };

  const rightPaneStyle: React.CSSProperties = {
    flex: '0 0 380px',
    overflowY: 'auto',
    padding: '12px',
    display: 'flex',
    flexDirection: 'column',
  };

  return (
    <div style={containerStyle}>
      {schemaError && (
        <div
          style={{
            background: '#7f1d1d',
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
            background: '#451a03',
            color: '#fde68a',
            padding: '6px 16px',
            fontSize: '0.8rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            direction: 'rtl',
            borderBottom: '1px solid #92400e',
          }}
        >
          <span>⚠ {syncError}</span>
          <button
            onClick={() => setSyncError(null)}
            style={{ background: 'none', border: 'none', color: '#fde68a', cursor: 'pointer', fontSize: '0.9rem' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Brand911Logo variant="compact" theme="dark" />
          <span style={{ color: '#555' }}>|</span>
          <span style={{ color: '#D4AF37', fontWeight: 700, fontSize: '0.95rem', letterSpacing: '0.08em' }}>
            SIMORA POS
          </span>
          {shift && <Badge color="gold">Shift #{shift.id.slice(0, 8)}</Badge>}
          {lastSyncAt && (
            <span style={{ fontSize: '0.7rem', color: '#888' }}>
              {lang === 'ar' ? `آخر مزامنة: ${lastSyncAt}` : `Last sync: ${lastSyncAt}`}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={() => setShowAboutModal(true)}
            title="911 Systems · Simora POS"
            style={{
              background: '#1E1E22',
              border: '1px solid #333',
              color: '#aaa',
              padding: '4px 8px',
              fontSize: '0.72rem',
              cursor: 'pointer',
              borderRadius: '2px',
            }}
          >
            ℹ
          </button>
          <button
            type="button"
            onClick={toggleLang}
            style={{
              background: '#1E1E22',
              border: '1px solid #333',
              color: '#D4AF37',
              padding: '4px 8px',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              borderRadius: '2px',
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
                background: '#3a2a10',
                border: '1px solid #c9a96e',
                color: '#c9a96e',
                padding: '4px 10px',
                fontSize: '0.75rem',
                cursor: 'pointer',
                borderRadius: '2px',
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
              background: '#2e2e2e',
              border: '1px solid #3a3a3a',
              color: isOnline && isSupabaseConfigured ? '#c9a96e' : '#666',
              padding: '4px 10px',
              fontSize: '0.75rem',
              cursor: isOnline && !syncing && isSupabaseConfigured ? 'pointer' : 'not-allowed',
              borderRadius: '2px',
            }}
          >
            {syncing ? t.syncing : t.syncNow}
          </button>
          <Badge color={isOnline ? 'green' : 'red'}>
            {isOnline ? t.online : t.offline}
          </Badge>
          {cashier && (
            <span style={{ fontSize: '0.875rem', color: '#a0a0a0' }}>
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
              background: '#242424', border: '1px solid #3a3a3a', padding: '24px',
              width: '400px', borderRadius: '4px', direction: 'rtl',
              display: 'flex', flexDirection: 'column', gap: '12px',
            }}
          >
            <div style={{ color: '#c9a96e', fontWeight: 700, fontSize: '1.05rem' }}>
              {isSupabaseConfigured ? 'تسجيل دخول الموظف / المالك للمزامنة' : 'ربط الكاشير بقاعدة بيانات المتجر (Supabase)'}
            </div>
            {!isSupabaseConfigured && (
              <>
                <input
                  type="url"
                  placeholder="Supabase URL (https://xxx.supabase.co)"
                  value={supaUrl}
                  onChange={(e) => setSupaUrl(e.target.value)}
                  style={{ padding: '8px', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#fff', direction: 'ltr' }}
                />
                <input
                  type="text"
                  placeholder="Supabase Anon Key (eyJ...)"
                  value={supaKey}
                  onChange={(e) => setSupaKey(e.target.value)}
                  style={{ padding: '8px', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#fff', direction: 'ltr' }}
                />
              </>
            )}
            <input
              type="email"
              placeholder="بريد الموظف / المالك (اختياري)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ padding: '8px', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#fff', direction: 'ltr' }}
            />
            <input
              type="password"
              placeholder="كلمة المرور"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ padding: '8px', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#fff', direction: 'ltr' }}
            />
            {connectMsg && (
              <div style={{ color: '#f87171', fontSize: '0.75rem' }}>{connectMsg}</div>
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                style={{ flex: 1, padding: '10px', background: 'none', border: '1px solid #3a3a3a', color: '#aaa', cursor: 'pointer' }}
              >
                إلغاء
              </button>
              <button
                type="submit"
                style={{ flex: 2, padding: '10px', background: '#c9a96e', border: 'none', color: '#1a1a1a', fontWeight: 700, cursor: 'pointer' }}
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
              background: '#151515', border: '1px solid #2A2A2E', padding: '24px',
              width: '520px', maxWidth: '94vw', maxHeight: '80vh', overflowY: 'auto',
              borderRadius: '4px', direction: lang === 'ar' ? 'rtl' : 'ltr',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ color: '#D4AF37', fontWeight: 700, fontSize: '1rem' }}>
                {lang === 'ar' ? 'العمليات المعلقة بانتظار المزامنة' : 'Pending & Failed Sync Queue'}
              </span>
              <button
                onClick={() => setShowOutboxModal(false)}
                style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: '1rem' }}
              >
                ✕
              </button>
            </div>
            {outboxItems.length === 0 ? (
              <div style={{ color: '#4ade80', fontSize: '0.85rem', padding: '20px 0', textAlign: 'center' }}>
                {lang === 'ar' ? '✓ جميع العمليات تمت مزامنتها بالكامل.' : '✓ All operations synced.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {outboxItems.map((it) => (
                  <div key={it.id} style={{ padding: '10px', background: '#0A0A0A', border: '1px solid #2A2A2E', fontSize: '0.78rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#F2D675', fontWeight: 600 }}>
                      <span>{it.type.toUpperCase()}</span>
                      <span>{new Date(it.created_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-EG')}</span>
                    </div>
                    <div style={{ color: '#aaa', marginTop: '4px' }}>
                      {lang === 'ar' ? `محاولات: ${it.attempts}` : `Attempts: ${it.attempts}`}
                    </div>
                    {it.dead_at && (
                      <div style={{ color: '#f87171', marginTop: '4px', fontWeight: 700 }}>
                        {lang === 'ar'
                          ? '⛔ رفضها الخادم نهائياً — محفوظة على الجهاز ولن يُعاد إرسالها تلقائياً'
                          : '⛔ Rejected permanently — kept on this device, not retried automatically'}
                      </div>
                    )}
                    {it.last_error && (
                      <div style={{ color: '#f87171', marginTop: '4px' }}>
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
                style={{ padding: '8px 12px', background: '#1E1E22', border: '1px solid #333', color: '#F5F5F7', fontSize: '0.75rem', cursor: 'pointer' }}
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
                  style={{ padding: '8px 12px', background: '#2b0d0d', border: '1px solid #7f2323', color: '#fca5a5', fontSize: '0.75rem', cursor: 'pointer' }}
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
                style={{ padding: '8px 16px', background: '#D4AF37', border: 'none', color: '#0A0A0A', fontWeight: 700, cursor: 'pointer' }}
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
              background: '#151515', border: '1px solid #D4AF37', padding: '28px',
              width: '380px', maxWidth: '92vw', borderRadius: '4px', textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
              <Brand911Logo variant="horizontal" theme="dark" showDescriptor />
            </div>
            <div style={{ color: '#F2D675', fontWeight: 700, fontSize: '1.1rem', marginBottom: '4px' }}>
              Simora POS
            </div>
            <div style={{ color: '#aaa', fontSize: '0.8rem', marginBottom: '14px' }}>
              Smart Systems. Bigger Possibilities.
            </div>
            <div style={{ color: '#777', fontSize: '0.72rem', borderTop: '1px solid #2A2A2E', paddingTop: '12px', marginBottom: '16px' }}>
              Version 0.1.0 · Publisher: 911 Systems
              <br />
              © 2026 911 Systems. All rights reserved.
            </div>
            <button
              onClick={() => setShowAboutModal(false)}
              style={{ padding: '8px 24px', background: '#D4AF37', border: 'none', color: '#0A0A0A', fontWeight: 700, cursor: 'pointer' }}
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
