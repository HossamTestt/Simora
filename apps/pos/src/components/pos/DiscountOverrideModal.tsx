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
    return import.meta.env.DEV && pin === '9999';
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (needsOverride) {
      const ok = await verifyManagerPin(managerPin);
      if (!ok) {
        setError(`الخصم يتجاوز حد الكاشير (${CASHIER_MAX_DISCOUNT_PCT}%). أدخل PIN المدير الصحيح`);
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
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          padding: '24px',
          width: '380px',
          borderRadius: 'var(--radius)',
          direction: 'rtl',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ color: 'var(--brand-text)', fontSize: '1.05rem', fontWeight: 700 }}>
          تطبيق خصم على الفاتورة
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setMode('percent')}
            style={{
              flex: 1,
              padding: '8px',
              background: mode === 'percent' ? 'var(--brand)' : 'var(--surface-2)',
              color: mode === 'percent' ? 'var(--on-brand)' : 'var(--text)',
              border: '1px solid var(--line)',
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
              background: mode === 'amount' ? 'var(--brand)' : 'var(--surface-2)',
              color: mode === 'amount' ? 'var(--on-brand)' : 'var(--text)',
              border: '1px solid var(--line)',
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
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            color: '#fff',
            fontSize: '1.25rem',
            textAlign: 'center',
          }}
        />

        <div style={{ fontSize: '0.8rem', color: 'var(--muted)', display: 'flex', justifyContent: 'space-between' }}>
          <span>قيمة الخصم:</span>
          <strong style={{ color: 'var(--warn)' }}>
            {computedDiscount.toFixed(2)} EGP ({discountPct.toFixed(1)}%)
          </strong>
        </div>

        {needsOverride && (
          <div style={{ padding: '10px', background: 'var(--warn-bg)', border: '1px solid var(--warn-line)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--warn)', marginBottom: '6px' }}>
              ⚠ يتجاوز حد الكاشير ({CASHIER_MAX_DISCOUNT_PCT}%) — مطلوب PIN المدير:
            </div>
            <input
              type="password"
              value={managerPin}
              onChange={(e) => setManagerPin(e.target.value)}
              placeholder="PIN المدير"
              style={{
                width: '100%',
                padding: '8px',
                background: 'var(--surface)',
                border: '1px solid var(--warn-line)',
                color: '#fff',
                textAlign: 'center',
                boxSizing: 'border-box',
              }}
            />
          </div>
        )}

        {error && <div style={{ color: 'var(--bad)', fontSize: '0.75rem' }}>{error}</div>}

        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ flex: 1, padding: '10px', background: 'none', border: '1px solid var(--line)', color: 'var(--muted)', cursor: 'pointer' }}
          >
            إلغاء
          </button>
          <button
            type="submit"
            style={{ flex: 2, padding: '10px', background: 'var(--brand)', border: 'none', color: 'var(--on-brand)', fontWeight: 700, cursor: 'pointer' }}
          >
            ✓ تطبيق الخصم
          </button>
        </div>
      </form>
    </div>
  );
}
