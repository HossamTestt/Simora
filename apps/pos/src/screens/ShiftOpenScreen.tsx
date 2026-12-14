import React, { useState } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import type { Shift } from '../types/pos';
import { recordShiftOpenOffline } from '../lib/sync/outbox';
import { getPOSText } from '../lib/i18n';

export default function ShiftOpenScreen() {
  const { cashier, setShift, clearSession, signOutAccount, lang, toggleLang } = useSessionStore();
  const t = getPOSText(lang);
  const isAr = lang === 'ar';
  const [openingCash, setOpeningCash] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleOpen(e: React.FormEvent) {
    e.preventDefault();
    const cash = parseFloat(openingCash) || 0;
    if (cash < 0) {
      setError(t.openingCashNegErr);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const shift: Shift = {
        id: crypto.randomUUID(),
        device_id: cashier?.device_id ?? 'POS-01',
        cashier_id: cashier?.user_id ?? 'unknown',
        cashier_name: cashier?.full_name ?? '',
        opening_cash: cash,
        status: 'open',
        opened_at: new Date().toISOString(),
      };
      await recordShiftOpenOffline(shift);
      setShift(shift);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل فتح الوردية');
    } finally {
      setLoading(false);
    }
  }

  const s: React.CSSProperties = {
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    minHeight: '100vh', background: 'var(--surface)', color: 'var(--text)',
    fontFamily: 'system-ui, -apple-system, sans-serif', direction: isAr ? 'rtl' : 'ltr',
    position: 'relative',
  };

  const card: React.CSSProperties = {
    background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius)',
    padding: '40px 32px', width: '360px', maxWidth: '92vw',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)',
    color: 'var(--text)', fontSize: '1.5rem', textAlign: 'center', padding: '12px',
    outline: 'none', boxSizing: 'border-box',
  };

  const btnStyle: React.CSSProperties = {
    width: '100%', padding: '14px', background: 'var(--brand)', color: 'var(--on-brand)',
    border: 'none', cursor: 'pointer', fontSize: '1rem', fontWeight: 700,
    letterSpacing: '0.1em', marginTop: '16px', borderRadius: 'var(--radius-sm)',
  };

  return (
    <div style={s}>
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

      <div style={card}>
        <div style={{ color: 'var(--brand-text)', fontSize: '1.25rem', fontWeight: 700, marginBottom: '4px' }}>
          {t.shiftOpenTitle}
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '0.8rem', marginBottom: '24px' }}>
          {cashier?.full_name} · {new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-EG')}
        </div>

        <form onSubmit={handleOpen}>
          <label style={{ display: 'block', color: 'var(--muted)', fontSize: '0.75rem', marginBottom: '8px' }}>
            {t.openingCashLabel}
          </label>
          <input
            type="number" min="0" step="0.01" value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
            style={inputStyle} placeholder="0.00" autoFocus
          />

          {error && (
            <div style={{ color: 'var(--bad)', fontSize: '0.75rem', marginTop: '8px' }}>{error}</div>
          )}

          <button type="submit" disabled={loading} style={{ ...btnStyle, opacity: loading ? 0.6 : 1 }}>
            {loading ? '...' : t.openShiftBtn}
          </button>
        </form>

        <button
          onClick={clearSession}
          style={{ marginTop: '16px', background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '0.75rem', width: '100%' }}
        >
          {t.lockPosBtn}
        </button>
        <button
          onClick={signOutAccount}
          style={{ marginTop: '8px', background: 'none', border: 'none', color: 'var(--bad)', cursor: 'pointer', fontSize: '0.72rem', width: '100%', textDecoration: 'underline' }}
        >
          {t.switchAccount}
        </button>
      </div>
    </div>
  );
}
