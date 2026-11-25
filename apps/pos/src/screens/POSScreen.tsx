import React, { useState, useEffect, useRef, useCallback } from 'react';
import { POSLayout } from '../components/layout/POSLayout';
import { useCartStore } from '../stores/cartStore';
import { useSessionStore } from '../stores/sessionStore';
import type { Variant, SalePayment } from '../types/pos';
import ShiftCloseScreen from './ShiftCloseScreen';

// ─── Mock catalog (replaced by Dexie in Phase 3) ─────────────────────────────
const MOCK_VARIANTS: Variant[] = [
  { id: 'v001', product_id: 'p001', sku: 'TS-BLK-M', barcode: '6281234500001', size: 'M', color: 'Black', stock: 12, name_snapshot: 'تيشرت أسود' },
  { id: 'v002', product_id: 'p001', sku: 'TS-BLK-L', barcode: '6281234500002', size: 'L', color: 'Black', stock: 7,  name_snapshot: 'تيشرت أسود' },
  { id: 'v003', product_id: 'p002', sku: 'JN-BLU-32', barcode: '6281234500003', size: '32', color: 'Blue', stock: 3, name_snapshot: 'جينز أزرق' },
  { id: 'v004', product_id: 'p003', sku: 'HD-GRY-XL', barcode: '6281234500004', size: 'XL', color: 'Grey', stock: 0, name_snapshot: 'هودي رمادي' },
];
const MOCK_PRICES: Record<string, number> = { p001: 299, p002: 599, p003: 449 };

// ─── Barcode scanner buffer (HID USB) ────────────────────────────────────────
const SCAN_TIMEOUT_MS = 80; // inter-key delay threshold

function useBarcodeScanner(onScan: (barcode: string) => void) {
  const buffer = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Only capture printable single chars + Enter; ignore if modifier held
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.key === 'Enter') {
        if (buffer.current.length >= 4) {
          onScan(buffer.current);
        }
        buffer.current = '';
        if (timer.current) clearTimeout(timer.current);
        return;
      }

      if (e.key.length === 1) {
        buffer.current += e.key;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          // Flush if no Enter came but buffer is long enough (some scanners skip Enter)
          if (buffer.current.length >= 6) {
            onScan(buffer.current);
          }
          buffer.current = '';
        }, SCAN_TIMEOUT_MS * 3);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onScan]);
}

// ─── Payment Modal ────────────────────────────────────────────────────────────
function PaymentModal({
  total,
  onConfirm,
  onClose,
}: {
  total: number;
  onConfirm: (payments: SalePayment[]) => void;
  onClose: () => void;
}) {
  const [cashInput, setCashInput] = useState(String(Math.ceil(total)));
  const cash = parseFloat(cashInput) || 0;
  const change = Math.max(0, cash - total);

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        style={{
          background: '#242424', border: '1px solid #3a3a3a', padding: '32px',
          width: '360px', borderRadius: '4px', direction: 'rtl',
        }}
      >
        <div style={{ color: '#c9a96e', fontSize: '1.1rem', fontWeight: 700, marginBottom: '20px' }}>
          تحصيل الدفع
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
          <span style={{ color: '#aaa' }}>الإجمالي المطلوب</span>
          <span style={{ fontWeight: 700, fontSize: '1.25rem' }}>{total.toFixed(2)} EGP</span>
        </div>
        <label style={{ color: '#aaa', fontSize: '0.75rem', display: 'block', marginBottom: '6px' }}>
          المبلغ المستلم نقداً
        </label>
        <input
          type="number" value={cashInput} onChange={(e) => setCashInput(e.target.value)}
          autoFocus
          style={{
            width: '100%', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#f5f5f5',
            fontSize: '1.5rem', textAlign: 'center', padding: '10px', boxSizing: 'border-box',
            borderRadius: '2px', outline: 'none',
          }}
        />
        {cash >= total && (
          <div
            style={{
              marginTop: '12px', padding: '10px', background: '#1a2e1a',
              border: '1px solid #2a5a2a', borderRadius: '2px', textAlign: 'center',
            }}
          >
            <span style={{ color: '#4ade80', fontSize: '1.25rem', fontWeight: 700 }}>
              الباقي: {change.toFixed(2)} EGP
            </span>
          </div>
        )}
        <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
          <button
            onClick={onClose}
            style={{
              flex: 1, padding: '12px', background: 'none', border: '1px solid #3a3a3a',
              color: '#aaa', cursor: 'pointer', borderRadius: '2px', fontSize: '0.875rem',
            }}
          >
            إلغاء
          </button>
          <button
            disabled={cash < total}
            onClick={() => onConfirm([{ method: 'cash', amount: cash }])}
            style={{
              flex: 2, padding: '12px', background: cash >= total ? '#c9a96e' : '#3a3a3a',
              border: 'none', color: cash >= total ? '#1a1a1a' : '#666',
              cursor: cash >= total ? 'pointer' : 'not-allowed', fontWeight: 700,
              fontSize: '1rem', borderRadius: '2px',
            }}
          >
            ✓ تأكيد البيع
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main POS Screen ──────────────────────────────────────────────────────────
export default function POSScreen() {
  const { items, addItem, removeItem, updateQty, clearCart, computedTotals } = useCartStore();
  const { clearSession } = useSessionStore();
  const [search, setSearch] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [showShiftClose, setShowShiftClose] = useState(false);
  const [lastSaleMsg, setLastSaleMsg] = useState<string | null>(null);
  const [scanMsg, setScanMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const handleBarcodeScan = useCallback(
    (barcode: string) => {
      const variant = MOCK_VARIANTS.find((v) => v.barcode === barcode || v.sku === barcode);
      if (variant) {
        const price = MOCK_PRICES[variant.product_id] ?? 0;
        addItem(variant, 1, price);
        setScanMsg({ text: `✓ ${variant.name_snapshot} — ${variant.sku}`, ok: true });
      } else {
        setScanMsg({ text: `✗ باركود غير موجود: ${barcode}`, ok: false });
      }
      setTimeout(() => setScanMsg(null), 2500);
    },
    [addItem]
  );

  useBarcodeScanner(handleBarcodeScan);

  const filtered = MOCK_VARIANTS.filter(
    (v) =>
      !search ||
      v.sku.toLowerCase().includes(search.toLowerCase()) ||
      v.name_snapshot.includes(search) ||
      (v.barcode ?? '').includes(search)
  );

  const totals = computedTotals();

  function handleConfirmSale(payments: SalePayment[]) {
    // TODO Phase 2: generate receipt_no, write to Dexie, add to outbox
    console.log('[POSScreen] Sale confirmed', { items, payments, totals });
    setLastSaleMsg(`✓ تم البيع — ${totals.total.toFixed(2)} EGP`);
    clearCart();
    setShowPayment(false);
    setTimeout(() => setLastSaleMsg(null), 3000);
  }

  // Left pane: product search + grid
  const leftPane = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '12px' }}>
      <input
        ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)}
        placeholder="ابحث بالاسم أو SKU أو الباركود..."
        style={{
          background: '#2e2e2e', border: '1px solid #3a3a3a', color: '#f5f5f5',
          padding: '10px 14px', fontSize: '0.9rem', borderRadius: '2px', outline: 'none',
          direction: 'rtl', width: '100%', boxSizing: 'border-box',
        }}
      />
      {scanMsg && (
        <div
          style={{
            padding: '8px 12px', fontSize: '0.8rem', borderRadius: '2px',
            background: scanMsg.ok ? '#1a2e1a' : '#2e1a1a',
            color: scanMsg.ok ? '#4ade80' : '#f87171',
            border: `1px solid ${scanMsg.ok ? '#2a5a2a' : '#5a2a2a'}`,
          }}
        >
          {scanMsg.text}
        </div>
      )}
      <div
        style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '8px',
          overflowY: 'auto', flex: 1,
        }}
      >
        {filtered.map((v) => {
          const price = MOCK_PRICES[v.product_id] ?? 0;
          const outOfStock = v.stock <= 0;
          return (
            <button
              key={v.id}
              onClick={() => { if (!outOfStock) addItem(v, 1, price); }}
              disabled={outOfStock}
              style={{
                background: '#2e2e2e', border: '1px solid #3a3a3a', borderRadius: '2px',
                padding: '10px 8px', cursor: outOfStock ? 'not-allowed' : 'pointer',
                textAlign: 'right', direction: 'rtl', opacity: outOfStock ? 0.4 : 1,
                transition: 'background 0.1s',
              }}
              onMouseEnter={(e) => !outOfStock && ((e.currentTarget as HTMLButtonElement).style.background = '#3e3e3e')}
              onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = '#2e2e2e')}
            >
              <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#f5f5f5', marginBottom: '4px' }}>
                {v.name_snapshot}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#888', marginBottom: '4px' }}>
                {v.size && `${v.size}`} {v.color && `· ${v.color}`}
              </div>
              <div style={{ color: '#c9a96e', fontWeight: 700, fontSize: '0.95rem' }}>
                {price.toFixed(0)} EGP
              </div>
              <div style={{ fontSize: '0.65rem', color: outOfStock ? '#ef4444' : '#888', marginTop: '4px' }}>
                {outOfStock ? 'نفد' : `${v.stock} متاح`}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', color: '#555', padding: '40px 0', fontSize: '0.85rem' }}>
            لا توجد نتائج
          </div>
        )}
      </div>
    </div>
  );

  // Right pane: cart
  const rightPane = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '8px' }}>
      <div style={{ color: '#c9a96e', fontWeight: 700, fontSize: '0.875rem', borderBottom: '1px solid #3a3a3a', paddingBottom: '8px' }}>
        السلة ({items.length} صنف)
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {items.length === 0 ? (
          <div style={{ color: '#555', textAlign: 'center', padding: '40px 0', fontSize: '0.8rem' }}>
            السلة فارغة
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.variant.id}
              style={{
                display: 'flex', alignItems: 'center', gap: '8px',
                padding: '8px 0', borderBottom: '1px solid #2a2a2a',
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{item.variant.name_snapshot}</div>
                <div style={{ fontSize: '0.65rem', color: '#888' }}>{item.variant.sku}</div>
                <div style={{ fontSize: '0.75rem', color: '#c9a96e' }}>
                  {item.unit_price.toFixed(0)} × {item.qty} = {(item.unit_price * item.qty).toFixed(0)} EGP
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <button onClick={() => updateQty(item.variant.id, item.qty - 1)}
                  style={{ width: '28px', height: '28px', background: '#3a3a3a', border: 'none', color: '#f5f5f5', cursor: 'pointer', fontSize: '1rem', borderRadius: '2px' }}>
                  −
                </button>
                <span style={{ minWidth: '24px', textAlign: 'center', fontSize: '0.875rem' }}>{item.qty}</span>
                <button onClick={() => updateQty(item.variant.id, item.qty + 1)}
                  style={{ width: '28px', height: '28px', background: '#3a3a3a', border: 'none', color: '#f5f5f5', cursor: 'pointer', fontSize: '1rem', borderRadius: '2px' }}>
                  +
                </button>
                <button onClick={() => removeItem(item.variant.id)}
                  style={{ width: '28px', height: '28px', background: 'none', border: '1px solid #5a2a2a', color: '#f87171', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px' }}>
                  ×
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Totals */}
      <div style={{ borderTop: '1px solid #3a3a3a', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#aaa' }}>
          <span>الإجمالي الجزئي</span>
          <span>{totals.subtotal.toFixed(2)} EGP</span>
        </div>
        {totals.discount_total > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#f87171' }}>
            <span>خصم</span>
            <span>−{totals.discount_total.toFixed(2)} EGP</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.1rem', color: '#f5f5f5' }}>
          <span>الإجمالي</span>
          <span>{totals.total.toFixed(2)} EGP</span>
        </div>
      </div>

      {/* Success message */}
      {lastSaleMsg && (
        <div style={{ padding: '10px', background: '#1a2e1a', border: '1px solid #2a5a2a', color: '#4ade80', fontSize: '0.85rem', textAlign: 'center', borderRadius: '2px' }}>
          {lastSaleMsg}
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <button
          onClick={() => setShowPayment(true)}
          disabled={items.length === 0}
          style={{
            padding: '14px', background: items.length > 0 ? '#c9a96e' : '#3a3a3a',
            border: 'none', color: items.length > 0 ? '#1a1a1a' : '#666',
            cursor: items.length > 0 ? 'pointer' : 'not-allowed',
            fontWeight: 700, fontSize: '1rem', borderRadius: '2px', letterSpacing: '0.05em',
          }}
        >
          ✓ تحصيل الدفع
        </button>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={clearCart}
            style={{
              flex: 1, padding: '8px', background: 'none', border: '1px solid #5a2a2a',
              color: '#f87171', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px',
            }}
          >
            مسح السلة
          </button>
          <button
            onClick={() => setShowShiftClose(true)}
            style={{
              flex: 1, padding: '8px', background: 'none', border: '1px solid #3a3a3a',
              color: '#888', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px',
            }}
          >
            إغلاق وردية
          </button>
        </div>
        <button
          onClick={clearSession}
          style={{
            padding: '6px', background: 'none', border: 'none',
            color: '#555', cursor: 'pointer', fontSize: '0.65rem',
          }}
        >
          تسجيل خروج
        </button>
      </div>
    </div>
  );

  return (
    <>
      <POSLayout left={leftPane} right={rightPane} />
      {showPayment && (
        <PaymentModal
          total={totals.total}
          onConfirm={handleConfirmSale}
          onClose={() => setShowPayment(false)}
        />
      )}
      {showShiftClose && <ShiftCloseScreen onCancel={() => setShowShiftClose(false)} />}
    </>
  );
}
