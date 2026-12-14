import React, { useState, useEffect } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import db from '../lib/db/schema';
import { recordShiftCloseOffline } from '../lib/sync/outbox';
import { flushOutbox } from '../lib/sync/syncEngine';

interface ShiftCloseScreenProps {
  onCancel?: () => void;
}

export default function ShiftCloseScreen({ onCancel }: ShiftCloseScreenProps) {
  const { shift, cashier, clearSession } = useSessionStore();
  const [counted, setCounted] = useState('');
  const [handoverTo, setHandoverTo] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [staffNames, setStaffNames] = useState<string[]>([]);
  const [cashSalesTotal, setCashSalesTotal] = useState(0);
  const [cardTotal, setCardTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    db.cashier_sessions
      .toArray()
      .then((list) => setStaffNames(list.map((s) => s.full_name).filter(Boolean)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!shift) return;
    let mounted = true;
    async function computeCashSales() {
      if (!shift) return;
      const shiftSales = await db.sales.where('shift_id').equals(shift.id).toArray();
      let cashSum = 0;
      let nonCashSum = 0;
      for (const s of shiftSales) {
        if (s.status === 'voided') continue;
        const payments = await db.sale_payments.where('sale_id').equals(s.id).toArray();
        for (const p of payments) {
          if (p.method === 'cash') {
            cashSum += p.amount;
          } else {
            nonCashSum += p.amount;
          }
        }
      }
      if (mounted) {
        setCashSalesTotal(cashSum);
        setCardTotal(nonCashSum);
      }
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
    if (!shift || !cashier || !handoverTo.trim()) return;
    setLoading(true);
    try {
      await recordShiftCloseOffline({
        id: shift.id,
        closed_by: cashier.user_id,
        counted_cash: countedVal,
        expected_cash: expectedCash,
        cash_sales_total: cashSalesTotal,
        cash_refunds_total: 0,
        card_total: cardTotal,
        handover_to: handoverTo.trim(),
        handover_notes: handoverNotes.trim(),
      });
      if (navigator.onLine) {
        flushOutbox().catch(() => {});
      }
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
    background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius)',
    padding: '32px', width: '400px', direction: 'rtl', fontFamily: 'system-ui, -apple-system, sans-serif',
  };

  if (closed) {
    return (
      <div style={overlayStyle}>
        <div style={cardStyle}>
          <div style={{ textAlign: 'center', color: 'var(--ok)', fontSize: '1.5rem', fontWeight: 700, marginBottom: '12px' }}>
            ✓ تم إغلاق الوردية
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '0.85rem', textAlign: 'center', marginBottom: '24px' }}>
            Z-Report: فرق الصندوق{' '}
            <span style={{ color: variance === 0 ? 'var(--ok)' : variance > 0 ? 'var(--warn)' : 'var(--bad)', fontWeight: 700 }}>
              {variance >= 0 ? '+' : ''}{variance.toFixed(2)} EGP
            </span>
          </div>
          <button
            onClick={clearSession}
            style={{
              width: '100%', padding: '14px', background: 'var(--brand)', border: 'none',
              color: 'var(--on-brand)', fontWeight: 700, cursor: 'pointer', borderRadius: 'var(--radius-sm)',
            }}
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  const row = (label: string, value: string, highlight?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--surface-2)', fontSize: '0.875rem', color: 'var(--text)' }}>
      <span style={{ color: 'var(--muted)' }}>{label}</span>
      <span style={{ fontWeight: 600, color: highlight ?? 'var(--text)' }}>{value}</span>
    </div>
  );

  return (
    <div style={overlayStyle}>
      <div style={cardStyle}>
        <div style={{ color: 'var(--brand-text)', fontSize: '1.1rem', fontWeight: 700, marginBottom: '20px' }}>
          إغلاق الوردية — Z-Report
        </div>

        {row('وقت الفتح', new Date(shift.opened_at).toLocaleString('ar-EG'))}
        {row('النقد الافتتاحي', `${openingCash.toFixed(2)} EGP`)}
        {row('مبيعات الكاش بالوردية', `${cashSalesTotal.toFixed(2)} EGP`)}
        {row('مبيعات البطاقة / InstaPay / فودافون', `${cardTotal.toFixed(2)} EGP`)}
        {row('النقد المتوقع بالدرج', `${expectedCash.toFixed(2)} EGP`, 'var(--brand)')}

        <form onSubmit={handleClose} style={{ marginTop: '16px' }}>
          <label style={{ color: 'var(--muted)', fontSize: '0.75rem', display: 'block', marginBottom: '6px' }}>
            النقد الفعلي في الدرج (أدخل المبلغ)
          </label>
          <input
            type="number" min="0" step="0.01" value={counted}
            onChange={(e) => setCounted(e.target.value)} autoFocus
            style={{
              width: '100%', background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--text)',
              fontSize: '1.5rem', textAlign: 'center', padding: '10px', boxSizing: 'border-box',
              borderRadius: 'var(--radius-sm)', outline: 'none',
            }}
            placeholder="0.00"
          />

          <label style={{ color: 'var(--muted)', fontSize: '0.75rem', display: 'block', marginTop: '12px', marginBottom: '6px' }}>
            تسليم العهدة إلى (اسم المُستلِم للوردية التالية) *
          </label>
          <input
            type="text"
            list="pos-staff-list"
            value={handoverTo}
            onChange={(e) => setHandoverTo(e.target.value)}
            required
            placeholder="اختر أو اكتب اسم المستلم..."
            style={{
              width: '100%', background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--text)',
              fontSize: '0.9rem', padding: '8px 10px', boxSizing: 'border-box',
              borderRadius: 'var(--radius-sm)', outline: 'none',
            }}
          />
          <datalist id="pos-staff-list">
            {staffNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>

          <label style={{ color: 'var(--muted)', fontSize: '0.75rem', display: 'block', marginTop: '10px', marginBottom: '4px' }}>
            ملاحظات الاستلام والتسليم (اختياري)
          </label>
          <input
            type="text"
            value={handoverNotes}
            onChange={(e) => setHandoverNotes(e.target.value)}
            placeholder="أي ملاحظات على الدرج أو العجز/الزيادة..."
            style={{
              width: '100%', background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--text)',
              fontSize: '0.8rem', padding: '8px 10px', boxSizing: 'border-box',
              borderRadius: 'var(--radius-sm)', outline: 'none',
            }}
          />

          {counted !== '' && (
            <div style={{
              marginTop: '10px', padding: '10px', borderRadius: 'var(--radius-sm)', textAlign: 'center',
              background: variance === 0 ? 'var(--ok-bg)' : variance > 0 ? 'var(--warn-bg)' : 'var(--bad-bg)',
              border: `1px solid ${variance === 0 ? 'var(--ok-line)' : variance > 0 ? 'var(--warn-line)' : 'var(--bad-line)'}`,
            }}>
              <span style={{
                fontWeight: 700, fontSize: '1.1rem',
                color: variance === 0 ? 'var(--ok)' : variance > 0 ? 'var(--warn)' : 'var(--bad)',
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
                  flex: 1, padding: '12px', background: 'none', border: '1px solid var(--line)',
                  color: 'var(--muted)', cursor: 'pointer', borderRadius: 'var(--radius-sm)',
                }}
              >
                رجوع
              </button>
            )}
            <button
              type="submit" disabled={loading || counted === '' || !handoverTo.trim()}
              style={{
                flex: 2, padding: '12px',
                background: counted !== '' && handoverTo.trim() ? 'var(--brand)' : 'var(--line)',
                border: 'none',
                color: counted !== '' && handoverTo.trim() ? 'var(--on-brand)' : 'var(--faint)',
                cursor: counted !== '' && handoverTo.trim() ? 'pointer' : 'not-allowed',
                fontWeight: 700, fontSize: '0.95rem', borderRadius: 'var(--radius-sm)',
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
