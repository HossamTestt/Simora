import React, { useState } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import type { Shift } from '../types/pos';
import { recordShiftOpenOffline } from '../lib/sync/outbox';

export default function ShiftOpenScreen() {
  const { cashier, setShift, clearSession } = useSessionStore();
  const [openingCash, setOpeningCash] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleOpen(e: React.FormEvent) {
    e.preventDefault();
    const cash = parseFloat(openingCash) || 0;
    if (cash < 0) {
      setError('لا يمكن أن يكون النقد أقل من صفر');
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
    minHeight: '100vh', background: '#1a1a1a', color: '#f5f5f5',
    fontFamily: 'system-ui, -apple-system, sans-serif', direction: 'rtl',
  };

  const card: React.CSSProperties = {
    background: '#242424', border: '1px solid #3a3a3a', borderRadius: '4px',
    padding: '40px 32px', width: '360px',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', background: '#1a1a1a', border: '1px solid #3a3a3a', borderRadius: '2px',
    color: '#f5f5f5', fontSize: '1.5rem', textAlign: 'center', padding: '12px',
    outline: 'none', boxSizing: 'border-box',
  };

  const btnStyle: React.CSSProperties = {
    width: '100%', padding: '14px', background: '#c9a96e', color: '#1a1a1a',
    border: 'none', cursor: 'pointer', fontSize: '1rem', fontWeight: 700,
    letterSpacing: '0.1em', marginTop: '16px', borderRadius: '2px',
  };

  return (
    <div style={s}>
      <div style={card}>
        <div style={{ color: '#c9a96e', fontSize: '1.25rem', fontWeight: 700, marginBottom: '4px' }}>
          فتح وردية جديدة
        </div>
        <div style={{ color: '#888', fontSize: '0.8rem', marginBottom: '24px' }}>
          {cashier?.full_name} · {new Date().toLocaleDateString('ar-EG')}
        </div>

        <form onSubmit={handleOpen}>
          <label style={{ display: 'block', color: '#aaa', fontSize: '0.75rem', marginBottom: '8px' }}>
            النقد الافتتاحي في الدرج (EGP)
          </label>
          <input
            type="number" min="0" step="0.01" value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
            style={inputStyle} placeholder="0.00" autoFocus
          />

          {error && (
            <div style={{ color: '#ef4444', fontSize: '0.75rem', marginTop: '8px' }}>{error}</div>
          )}

          <button type="submit" disabled={loading} style={{ ...btnStyle, opacity: loading ? 0.6 : 1 }}>
            {loading ? '...' : '▶ فتح الوردية'}
          </button>
        </form>

        <button
          onClick={clearSession}
          style={{ marginTop: '16px', background: 'none', border: 'none', color: '#666', cursor: 'pointer', fontSize: '0.75rem', width: '100%' }}
        >
          تسجيل خروج
        </button>
      </div>
    </div>
  );
}
