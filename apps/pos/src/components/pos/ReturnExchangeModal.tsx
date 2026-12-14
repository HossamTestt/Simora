import { useState, useEffect } from 'react';
import db, { type StoredSale, type StoredSaleItem } from '../../lib/db/schema';
import { recordReturnOffline } from '../../lib/sync/outbox';
import { flushOutbox } from '../../lib/sync/syncEngine';

interface ReturnExchangeModalProps {
  deviceId: string;
  devicePrefix: string;
  cashierId: string;
  onComplete: (msg: string) => void;
  onClose: () => void;
}

export default function ReturnExchangeModal({
  deviceId,
  devicePrefix,
  cashierId,
  onComplete,
  onClose,
}: ReturnExchangeModalProps) {
  const [receiptQuery, setReceiptQuery] = useState('');
  const [recentSales, setRecentSales] = useState<StoredSale[]>([]);
  const [selectedSale, setSelectedSale] = useState<StoredSale | null>(null);
  const [saleItems, setSaleItems] = useState<StoredSaleItem[]>([]);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [refundMethod, setRefundMethod] = useState<'cash' | 'store_credit'>('cash');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    db.sales
      .orderBy('created_at_client')
      .reverse()
      .limit(5)
      .toArray()
      .then(setRecentSales)
      .catch(() => {});
  }, []);

  async function selectSaleByReceipt(receiptNo: string) {
    setError(null);
    const trimmed = receiptNo.trim();
    if (!trimmed) return;
    const found = await db.sales.where('receipt_no').equalsIgnoreCase(trimmed).first();
    if (!found) {
      setError(`لم يتم العثور على فاتورة برقم ${trimmed} في السجل المحلي`);
      setSelectedSale(null);
      setSaleItems([]);
      return;
    }
    const items = await db.sale_items.where('sale_id').equals(found.id).toArray();
    setSelectedSale(found);
    setSaleItems(items);
    const initialQtys: Record<string, number> = {};
    for (const it of items) {
      initialQtys[it.id] = 0;
    }
    setReturnQtys(initialQtys);
  }

  const itemsToReturn = saleItems.filter((it) => (returnQtys[it.id] ?? 0) > 0);
  const refundTotal = itemsToReturn.reduce(
    (sum, it) => sum + (returnQtys[it.id] ?? 0) * it.unit_price,
    0
  );

  async function handleConfirmReturn() {
    if (!selectedSale || itemsToReturn.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await recordReturnOffline({
        device_id: deviceId,
        device_prefix: devicePrefix,
        cashier_id: cashierId,
        sale_id: selectedSale.id,
        refund_method: refundMethod,
        items: itemsToReturn.map((it) => ({
          variant_id: it.variant_id,
          qty: returnQtys[it.id] ?? 0,
          refund_unit_price: it.unit_price,
        })),
      });

      if (navigator.onLine) {
        flushOutbox().catch(() => {});
      }

      onComplete(
        `✓ تم تسجيل مرتجع ${res.returnNo} بقيمة ${res.refundTotal.toFixed(2)} EGP (${
          refundMethod === 'cash' ? 'نقدي' : 'رصيد عميل'
        })`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل تسجيل المرتجع');
    } finally {
      setLoading(false);
    }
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
      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          padding: '24px',
          width: '480px',
          maxHeight: '85vh',
          overflowY: 'auto',
          borderRadius: 'var(--radius)',
          direction: 'rtl',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <span style={{ color: 'var(--brand-text)', fontSize: '1.1rem', fontWeight: 700 }}>
            ↺ مرتجع / استبدال فاتورة
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '1.2rem' }}
          >
            ✕
          </button>
        </div>

        {/* Search bar */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
          <input
            type="text"
            value={receiptQuery}
            onChange={(e) => setReceiptQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                selectSaleByReceipt(receiptQuery);
              }
            }}
            placeholder="أدخل رقم الفاتورة (مثال: P1-00001)"
            style={{
              flex: 1,
              padding: '10px',
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              color: '#fff',
              direction: 'ltr',
              borderRadius: 'var(--radius-sm)',
            }}
          />
          <button
            type="button"
            onClick={() => selectSaleByReceipt(receiptQuery)}
            style={{
              padding: '10px 16px',
              background: 'var(--brand)',
              color: 'var(--on-brand)',
              border: 'none',
              fontWeight: 700,
              cursor: 'pointer',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            بحث
          </button>
        </div>

        {/* Recent local sales quick-pick */}
        {!selectedSale && recentSales.length > 0 && (
          <div style={{ marginBottom: '12px' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginBottom: '6px' }}>
              آخر الفواتير على هذا الجهاز:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {recentSales.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setReceiptQuery(s.receipt_no);
                    selectSaleByReceipt(s.receipt_no);
                  }}
                  style={{
                    padding: '6px 10px',
                    background: 'var(--surface-2)',
                    border: '1px solid var(--line)',
                    color: 'var(--text)',
                    fontSize: '0.75rem',
                    cursor: 'pointer',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {s.receipt_no} ({s.total.toFixed(0)} EGP)
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div style={{ padding: '8px', background: 'var(--bad-bg)', color: 'var(--bad)', fontSize: '0.8rem', marginBottom: '12px' }}>
            {error}
          </div>
        )}

        {selectedSale && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ padding: '10px', background: 'var(--surface)', border: '1px solid var(--line)', fontSize: '0.8rem' }}>
              <div>فاتورة: <strong style={{ color: 'var(--brand-text)' }}>{selectedSale.receipt_no}</strong></div>
              <div style={{ color: 'var(--muted)', fontSize: '0.72rem' }}>
                التاريخ: {new Date(selectedSale.created_at_client).toLocaleString('ar-EG')} · الإجمالي: {selectedSale.total.toFixed(2)} EGP
              </div>
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>حدد الكمية المرتجعة من كل صنف:</div>
            {saleItems.map((item) => {
              const qty = returnQtys[item.id] ?? 0;
              return (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px',
                    background: 'var(--surface-2)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{item.name_snapshot}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>
                      {item.sku} · المباع: {item.qty} × {item.unit_price.toFixed(0)} EGP
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setReturnQtys((q) => ({ ...q, [item.id]: Math.max(0, (q[item.id] ?? 0) - 1) }))
                      }
                      style={{ width: '28px', height: '28px', background: 'var(--line)', border: 'none', color: '#fff', cursor: 'pointer' }}
                    >
                      −
                    </button>
                    <span style={{ minWidth: '20px', textAlign: 'center' }}>{qty}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setReturnQtys((q) => ({
                          ...q,
                          [item.id]: Math.min(item.qty, (q[item.id] ?? 0) + 1),
                        }))
                      }
                      style={{ width: '28px', height: '28px', background: 'var(--line)', border: 'none', color: '#fff', cursor: 'pointer' }}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Refund method */}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setRefundMethod('cash')}
                style={{
                  flex: 1,
                  padding: '8px',
                  background: refundMethod === 'cash' ? 'var(--brand)' : 'var(--surface-2)',
                  color: refundMethod === 'cash' ? 'var(--on-brand)' : 'var(--text)',
                  border: '1px solid var(--line)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                رد نقدي (Cash)
              </button>
              <button
                type="button"
                onClick={() => setRefundMethod('store_credit')}
                style={{
                  flex: 1,
                  padding: '8px',
                  background: refundMethod === 'store_credit' ? 'var(--brand)' : 'var(--surface-2)',
                  color: refundMethod === 'store_credit' ? 'var(--on-brand)' : 'var(--text)',
                  border: '1px solid var(--line)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                رصيد استبدال (Store Credit)
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1rem', paddingTop: '8px', borderTop: '1px solid var(--line)' }}>
              <span>إجمالي المرتجع:</span>
              <span style={{ color: 'var(--ok)' }}>{refundTotal.toFixed(2)} EGP</span>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{ flex: 1, padding: '10px', background: 'none', border: '1px solid var(--line)', color: 'var(--muted)', cursor: 'pointer' }}
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={loading || itemsToReturn.length === 0}
                onClick={handleConfirmReturn}
                style={{
                  flex: 2,
                  padding: '10px',
                  background: itemsToReturn.length > 0 ? 'var(--brand)' : 'var(--line)',
                  color: itemsToReturn.length > 0 ? 'var(--on-brand)' : 'var(--faint)',
                  border: 'none',
                  fontWeight: 700,
                  cursor: itemsToReturn.length > 0 ? 'pointer' : 'not-allowed',
                }}
              >
                {loading ? 'جاري التسجيل...' : '✓ تأكيد المرتجع وإعادة للمخزون'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
