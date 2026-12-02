import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSessionStore } from '../../stores/sessionStore';
import { Badge } from '../ui/Badge';
import { flushOutbox, getPendingCount } from '../../lib/sync/syncEngine';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { getPOSText } from '../../lib/i18n';

interface POSLayoutProps {
  left: React.ReactNode;
  right: React.ReactNode;
  onSyncComplete?: () => void;
}

export function POSLayout({ left, right, onSyncComplete }: POSLayoutProps) {
  const { cashier, shift, isOnline, lang, toggleLang } = useSessionStore();
  const t = getPOSText(lang);
  const [pendingCount, setPendingCount] = useState(0);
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
      const count = await getPendingCount();
      setPendingCount(count);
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
    background: '#1a1a1a',
    color: '#f5f5f5',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    background: '#242424',
    borderBottom: '1px solid #3a3a3a',
    height: '48px',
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
          <span style={{ color: '#c9a96e', fontWeight: 700, fontSize: '1.125rem' }}>
            SIMORA POS
          </span>
          {shift && <Badge color="gold">Shift #{shift.id.slice(0, 8)}</Badge>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={toggleLang}
            style={{
              background: '#2e2e2e',
              border: '1px solid #3a3a3a',
              color: '#c9a96e',
              padding: '4px 8px',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              borderRadius: '2px',
            }}
          >
            {lang === 'ar' ? 'EN' : 'عربي'}
          </button>
          {pendingCount > 0 && (
            <Badge color="gold">
              ⏳ {pendingCount} {t.pendingSync}
            </Badge>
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
    </div>
  );
}

export default POSLayout;
