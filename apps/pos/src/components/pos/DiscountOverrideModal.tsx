import React, { useState } from 'react';
import db from '../../lib/db/schema';
import { hashPin } from '../../screens/LoginScreen';

const CASHIER_MAX_DISCOUNT_PCT = 10;

interface DiscountOverrideModalProps {
  subtotal: number;
  currentDiscount: number;
  cashierRole: string;
  cashierId: string;
  hasUnlimitedDiscount?: boolean;
  onApply: (discountAmount: number) => void;
  onClose: () => void;
}

export default function DiscountOverrideModal({
  subtotal,
  currentDiscount,
  cashierRole,
  cashierId,
  hasUnlimitedDiscount,
  onApply,
  onClose,
}: DiscountOverrideModalProps) {
  const [mode, setMode] = useState<'amount' | 'percent'>('percent');
  const [valueInput, setValueInput] = useState(
    currentDiscount > 0 && subtotal > 0
      ? String(Math.round((currentDiscount / subtotal) * 100))
      : ''
  );
  const [managerPin, setManagerPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const numericVal = Math.max(0, parseFloat(valueInput) || 0);
  const computedDiscount =
    mode === 'percent'
      ? Math.min(subtotal, (subtotal * Math.min(100, numericVal)) / 100)
      : Math.min(subtotal, numericVal);
  const discountPct = subtotal > 0 ? (computedDiscount / subtotal) * 100 : 0;

  const isPrivileged =
    hasUnlimitedDiscount !== undefined
      ? hasUnlimitedDiscount
      : ['owner', 'admin', 'manager', 'branch_manager'].includes(cashierRole);
  const needsOverride = !isPrivileged && discountPct > CASHIER_MAX_DISCOUNT_PCT;

  async function verifyManagerPin(pin: string): Promise<boolean> {
    if (!pin) return false;
    const pinHash = await hashPin(pin);
    try {
      const match = await db.cashier_sessions
        .where('pin_hash')
        .equals(pinHash)
        .first();
      if (
        match &&
        (match.permissions?.pos_discount_unlimited === true ||
          ['owner', 'admin', 'manager', 'branch_manager'].includes(match.role))
      ) {
        return true;
      }
    } catch {
      // Ignore
    }
    // Demo manager PIN fallback
    return pin === '9999';
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (needsOverride) {
      const ok = await verifyManagerPin(managerPin);
      if (!ok) {
        setError(`الخصم يتجاوز حد الكاشير (${CASHIER_MAX_DISCOUNT_PCT}%). أدخل PIN المدير الصحيح (تجريبي: 9999)`);
        return;
      }

      // Record override into local audit log
      try {
        const existing = (await db.metadata.get('audit_overrides'))?.value;
        const list = Array.isArray(existing) ? existing : [];
        list.push({
          id: crypto.randomUUID(),
          event: 'discount_override',
          cashier_id: cashierId,
          discount_amount: computedDiscount,
          discount_pct: Number(discountPct.toFixed(2)),
          at: new Date().toISOString(),
        });
        await db.metadata.put({ key: 'audit_overrides', value: list });
      } catch {
        // Non-blocking
      }
    }

    onApply(Number(computedDiscount.toFixed(2)));
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.8)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1150,
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          background: '#242424',
          border: '1px solid #3a3a3a',
          padding: '24px',
          width: '380px',
          borderRadius: '4px',
          direction: 'rtl',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ color: '#c9a96e', fontSize: '1.05rem', fontWeight: 700 }}>
          تطبيق خصم على الفاتورة
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setMode('percent')}
            style={{
              flex: 1,
              padding: '8px',
              background: mode === 'percent' ? '#c9a96e' : '#2e2e2e',
              color: mode === 'percent' ? '#1a1a1a' : '#f5f5f5',
              border: '1px solid #3a3a3a',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            نسبة مئوية (%)
          </button>
          <button
            type="button"
            onClick={() => setMode('amount')}
            style={{
              flex: 1,
              padding: '8px',
              background: mode === 'amount' ? '#c9a96e' : '#2e2e2e',
              color: mode === 'amount' ? '#1a1a1a' : '#f5f5f5',
              border: '1px solid #3a3a3a',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            مبلغ ثابت (EGP)
          </button>
        </div>

        <input
          type="number"
          min="0"
          step="0.01"
          value={valueInput}
          onChange={(e) => setValueInput(e.target.value)}
          placeholder={mode === 'percent' ? 'النسبة % (حد الكاشير 10%)' : 'المبلغ بالجنيه'}
          autoFocus
          style={{
            padding: '10px',
            background: '#1a1a1a',
            border: '1px solid #3a3a3a',
            color: '#fff',
            fontSize: '1.25rem',
            textAlign: 'center',
          }}
        />

        <div style={{ fontSize: '0.8rem', color: '#aaa', display: 'flex', justifyContent: 'space-between' }}>
          <span>قيمة الخصم:</span>
          <strong style={{ color: '#facc15' }}>
            {computedDiscount.toFixed(2)} EGP ({discountPct.toFixed(1)}%)
          </strong>
        </div>

        {needsOverride && (
          <div style={{ padding: '10px', background: '#2e2010', border: '1px solid #a16207' }}>
            <div style={{ fontSize: '0.75rem', color: '#fde047', marginBottom: '6px' }}>
              ⚠ يتجاوز حد الكاشير ({CASHIER_MAX_DISCOUNT_PCT}%) — مطلوب PIN المدير:
            </div>
            <input
              type="password"
              value={managerPin}
              onChange={(e) => setManagerPin(e.target.value)}
              placeholder="PIN المدير (تجريبي: 9999)"
              style={{
                width: '100%',
                padding: '8px',
                background: '#1a1a1a',
                border: '1px solid #a16207',
                color: '#fff',
                textAlign: 'center',
                boxSizing: 'border-box',
              }}
            />
          </div>
        )}

        {error && <div style={{ color: '#f87171', fontSize: '0.75rem' }}>{error}</div>}

        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ flex: 1, padding: '10px', background: 'none', border: '1px solid #3a3a3a', color: '#aaa', cursor: 'pointer' }}
          >
            إلغاء
          </button>
          <button
            type="submit"
            style={{ flex: 2, padding: '10px', background: '#c9a96e', border: 'none', color: '#1a1a1a', fontWeight: 700, cursor: 'pointer' }}
          >
            ✓ تطبيق الخصم
          </button>
        </div>
      </form>
    </div>
  );
}
