import React, { useState, useEffect } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import db from '../lib/db/schema';
import { recordShiftCloseOffline } from '../lib/sync/outbox';

interface ShiftCloseScreenProps {
  onCancel?: () => void;
}

export default function ShiftCloseScreen({ onCancel }: ShiftCloseScreenProps) {
  const { shift, cashier, clearSession } = useSessionStore();
  const [counted, setCounted] = useState('');
  const [cashSalesTotal, setCashSalesTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (!shift) return;
    let mounted = true;
    async function computeCashSales() {
      if (!shift) return;
      const shiftSales = await db.sales.where('shift_id').equals(shift.id).toArray();
      let sum = 0;
      for (const s of shiftSales) {
        if (s.status === 'voided') continue;
        const payments = await db.sale_payments.where('sale_id').equals(s.id).toArray();
        for (const p of payments) {
          if (p.method === 'cash') {
            sum += p.amount;
          }
        }
      }
      if (mounted) setCashSalesTotal(sum);
    }
    computeCashSales();
    return () => {
      mounted = false;
    };
  }, [shift]);

  if (!shift) return null;

  const openingCash = shift.opening_cash;
  const expectedCash = openingCash + cashSalesTotal;
  const countedVal = parseFloat(counted) || 0;
  const variance = countedVal - expectedCash;

  async function handleClose(e: React.FormEvent) {
    e.preventDefault();
    if (!shift || !cashier) return;
    setLoading(true);
    try {
      await recordShiftCloseOffline({
        id: shift.id,
        closed_by: cashier.user_id,
        counted_cash: countedVal,
        expected_cash: expectedCash,
      });
      setClosed(true);
    } finally {
      setLoading(false);
    }
  }

  const overlayStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999,
  };

  const cardStyle: React.CSSProperties = {
    background: '#242424', border: '1px solid #3a3a3a', borderRadius: '4px',
    padding: '32px', width: '400px', direction: 'rtl', fontFamily: 'system-ui, -apple-system, sans-serif',
  };

  if (closed) {
    return (
      <div style={overlayStyle}>
        <div style={cardStyle}>
          <div style={{ textAlign: 'center', color: '#4ade80', fontSize: '1.5rem', fontWeight: 700, marginBottom: '12px' }}>
            ✓ تم إغلاق الوردية
          </div>
          <div style={{ color: '#aaa', fontSize: '0.85rem', textAlign: 'center', marginBottom: '24px' }}>
            Z-Report: فرق الصندوق{' '}
            <span style={{ color: variance === 0 ? '#4ade80' : variance > 0 ? '#facc15' : '#f87171', fontWeight: 700 }}>
              {variance >= 0 ? '+' : ''}{variance.toFixed(2)} EGP
            </span>
          </div>
          <button
            onClick={clearSession}
            style={{
              width: '100%', padding: '14px', background: '#c9a96e', border: 'none',
              color: '#1a1a1a', fontWeight: 700, cursor: 'pointer', borderRadius: '2px',
            }}
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  const row = (label: string, value: string, highlight?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #2a2a2a', fontSize: '0.875rem', color: '#f5f5f5' }}>
      <span style={{ color: '#aaa' }}>{label}</span>
      <span style={{ fontWeight: 600, color: highlight ?? '#f5f5f5' }}>{value}</span>
    </div>
  );

  return (
    <div style={overlayStyle}>
      <div style={cardStyle}>
        <div style={{ color: '#c9a96e', fontSize: '1.1rem', fontWeight: 700, marginBottom: '20px' }}>
          إغلاق الوردية — Z-Report
        </div>

        {row('وقت الفتح', new Date(shift.opened_at).toLocaleString('ar-EG'))}
        {row('النقد الافتتاحي', `${openingCash.toFixed(2)} EGP`)}
        {row('مبيعات الكاش بالوردية', `${cashSalesTotal.toFixed(2)} EGP`)}
        {row('النقد المتوقع بالدرج', `${expectedCash.toFixed(2)} EGP`, '#c9a96e')}

        <form onSubmit={handleClose} style={{ marginTop: '16px' }}>
          <label style={{ color: '#aaa', fontSize: '0.75rem', display: 'block', marginBottom: '6px' }}>
            النقد الفعلي في الدرج (أدخل المبلغ)
          </label>
          <input
            type="number" min="0" step="0.01" value={counted}
            onChange={(e) => setCounted(e.target.value)} autoFocus
            style={{
              width: '100%', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#f5f5f5',
              fontSize: '1.5rem', textAlign: 'center', padding: '10px', boxSizing: 'border-box',
              borderRadius: '2px', outline: 'none',
            }}
            placeholder="0.00"
          />

          {counted !== '' && (
            <div style={{
              marginTop: '10px', padding: '10px', borderRadius: '2px', textAlign: 'center',
              background: variance === 0 ? '#1a2e1a' : variance > 0 ? '#1a2010' : '#2e1a1a',
              border: `1px solid ${variance === 0 ? '#2a5a2a' : variance > 0 ? '#5a4010' : '#5a2a2a'}`,
            }}>
              <span style={{
                fontWeight: 700, fontSize: '1.1rem',
                color: variance === 0 ? '#4ade80' : variance > 0 ? '#facc15' : '#f87171',
              }}>
                فرق الصندوق: {variance >= 0 ? '+' : ''}{variance.toFixed(2)} EGP
              </span>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
            {onCancel && (
              <button
                type="button" onClick={onCancel}
                style={{
                  flex: 1, padding: '12px', background: 'none', border: '1px solid #3a3a3a',
                  color: '#aaa', cursor: 'pointer', borderRadius: '2px',
                }}
              >
                رجوع
              </button>
            )}
            <button
              type="submit" disabled={loading || counted === ''}
              style={{
                flex: 2, padding: '12px',
                background: counted !== '' ? '#c9a96e' : '#3a3a3a',
                border: 'none',
                color: counted !== '' ? '#1a1a1a' : '#666',
                cursor: counted !== '' ? 'pointer' : 'not-allowed',
                fontWeight: 700, fontSize: '0.95rem', borderRadius: '2px',
              }}
            >
              {loading ? '...' : '✓ إغلاق الوردية وطباعة Z'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
