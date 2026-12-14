import { useState, useEffect, useRef, useCallback } from 'react';
import { POSLayout } from '../components/layout/POSLayout';
import { useCartStore } from '../stores/cartStore';
import { useSessionStore } from '../stores/sessionStore';
import type { Variant, SalePayment, PaymentMethod, BrandSettings } from '../types/pos';
import db from '../lib/db/schema';
import { isSupabaseConfigured } from '../lib/supabase';
import { syncCatalog } from '../lib/sync/catalogSync';
import { recordSaleOffline } from '../lib/sync/outbox';
import { flushOutbox } from '../lib/sync/syncEngine';
import { validateLicense, ACTIVATION_FIXABLE_REASONS, type LicenseStatus } from '../lib/license';
import { FORCE_ACTIVATION_KEY } from './DeviceActivationScreen';
import ShiftCloseScreen from './ShiftCloseScreen';
import ReceiptView, { type ReceiptData } from '../components/receipt/ReceiptView';
import ReturnExchangeModal from '../components/pos/ReturnExchangeModal';
import DiscountOverrideModal from '../components/pos/DiscountOverrideModal';

// ─── Barcode scanner buffer (HID USB) ────────────────────────────────────────
const SCAN_TIMEOUT_MS = 80;

function useBarcodeScanner(onScan: (barcode: string) => void) {
  const buffer = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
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

// ─── Split Payment Modal ──────────────────────────────────────────────────────
function PaymentModal({
  total,
  onConfirm,
  onClose,
}: {
  total: number;
  onConfirm: (payments: SalePayment[]) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [amountInput, setAmountInput] = useState(String(Math.ceil(total)));
  const [reference, setReference] = useState('');
  const [payments, setPayments] = useState<SalePayment[]>([]);

  const paidSoFar = payments.reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, total - paidSoFar);
  const currentAmt = parseFloat(amountInput) || 0;
  const totalWithCurrent = paidSoFar + currentAmt;
  const change = Math.max(0, totalWithCurrent - total);

  function addPartialPayment() {
    if (currentAmt <= 0) return;
    const nextPayments = [
      ...payments,
      { method, amount: currentAmt, reference: reference.trim() || undefined },
    ];
    setPayments(nextPayments);
    const nextRem = Math.max(0, total - nextPayments.reduce((s, p) => s + p.amount, 0));
    setAmountInput(String(Math.ceil(nextRem)));
    setReference('');
  }

  function handleComplete() {
    const finalPayments =
      payments.length > 0 && remaining === 0
        ? payments
        : currentAmt > 0
        ? [
            ...payments,
            { method, amount: currentAmt, reference: reference.trim() || undefined },
          ]
        : payments;

    const finalSum = finalPayments.reduce((s, p) => s + p.amount, 0);
    if (finalSum < total) return;
    onConfirm(finalPayments);
  }

  const METHODS: Array<{ value: PaymentMethod; label: string }> = [
    { value: 'cash', label: 'نقدي Cash' },
    { value: 'card', label: 'بطاقة Card' },
    { value: 'instapay', label: 'InstaPay' },
    { value: 'vodafone_cash', label: 'فودافون كاش' },
  ];

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        style={{
          background: '#242424', border: '1px solid #3a3a3a', padding: '28px',
          width: '400px', borderRadius: '4px', direction: 'rtl',
        }}
      >
        <div style={{ color: '#c9a96e', fontSize: '1.1rem', fontWeight: 700, marginBottom: '16px' }}>
          تحصيل الدفع
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ color: '#aaa' }}>الإجمالي المطلوب</span>
          <span style={{ fontWeight: 700, fontSize: '1.25rem' }}>{total.toFixed(2)} EGP</span>
        </div>

        {payments.length > 0 && (
          <div style={{ marginBottom: '12px', padding: '8px', background: '#1a1a1a', borderRadius: '2px', fontSize: '0.75rem' }}>
            {payments.map((p, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: '#4ade80' }}>
                <span>{p.method}</span>
                <span>{p.amount.toFixed(2)} EGP</span>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#facc15', marginTop: '4px', borderTop: '1px solid #333', paddingTop: '4px' }}>
              <span>المتبقي</span>
              <span>{remaining.toFixed(2)} EGP</span>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px', marginBottom: '12px' }}>
          {METHODS.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setMethod(m.value)}
              style={{
                padding: '8px',
                background: method === m.value ? '#c9a96e' : '#2e2e2e',
                color: method === m.value ? '#1a1a1a' : '#f5f5f5',
                border: '1px solid #3a3a3a',
                fontWeight: 600,
                fontSize: '0.75rem',
                cursor: 'pointer',
                borderRadius: '2px',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <label style={{ color: '#aaa', fontSize: '0.75rem', display: 'block', marginBottom: '4px' }}>
          المبلغ المستلم
        </label>
        <input
          type="number" value={amountInput} onChange={(e) => setAmountInput(e.target.value)}
          autoFocus
          style={{
            width: '100%', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#f5f5f5',
            fontSize: '1.4rem', textAlign: 'center', padding: '8px', boxSizing: 'border-box',
            borderRadius: '2px', outline: 'none',
          }}
        />

        {method !== 'cash' && (
          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="رقم المرجع (اختياري)"
            style={{
              width: '100%', background: '#1a1a1a', border: '1px solid #3a3a3a', color: '#f5f5f5',
              fontSize: '0.8rem', padding: '8px', marginTop: '8px', boxSizing: 'border-box',
              borderRadius: '2px', outline: 'none',
            }}
          />
        )}

        {totalWithCurrent >= total && (
          <div
            style={{
              marginTop: '10px', padding: '8px', background: '#1a2e1a',
              border: '1px solid #2a5a2a', borderRadius: '2px', textAlign: 'center',
            }}
          >
            <span style={{ color: '#4ade80', fontSize: '1.1rem', fontWeight: 700 }}>
              الباقي للعميل: {change.toFixed(2)} EGP
            </span>
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1, padding: '10px', background: 'none', border: '1px solid #3a3a3a',
              color: '#aaa', cursor: 'pointer', borderRadius: '2px', fontSize: '0.8rem',
            }}
          >
            إلغاء
          </button>
          {currentAmt > 0 && totalWithCurrent < total && (
            <button
              type="button"
              onClick={addPartialPayment}
              style={{
                flex: 1, padding: '10px', background: '#2e2e2e', border: '1px solid #c9a96e',
                color: '#c9a96e', cursor: 'pointer', borderRadius: '2px', fontSize: '0.8rem', fontWeight: 600,
              }}
            >
              + دفعة جزئية
            </button>
          )}
          <button
            type="button"
            disabled={totalWithCurrent < total}
            onClick={handleComplete}
            style={{
              flex: 2, padding: '10px', background: totalWithCurrent >= total ? '#c9a96e' : '#3a3a3a',
              border: 'none', color: totalWithCurrent >= total ? '#1a1a1a' : '#666',
              cursor: totalWithCurrent >= total ? 'pointer' : 'not-allowed', fontWeight: 700,
              fontSize: '0.95rem', borderRadius: '2px',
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
  const { items, addItem, removeItem, updateQty, setDiscount, clearCart, computedTotals } = useCartStore();
  const { cashier, shift, clearSession, signOutAccount, lang } = useSessionStore();
  const isAr = lang === 'ar';

  // ─── Permission helpers ───────────────────────────────────────────────────
  const canReturn = cashier?.permissions?.pos_return !== false; // default allow if perm not set
  const canDiscount = cashier?.permissions?.pos_sell !== false; // selling includes discount access
  const hasUnlimitedDiscount = cashier?.role === 'owner' || cashier?.role === 'admin'
    || cashier?.permissions?.pos_discount_unlimited === true;
  const [variants, setVariants] = useState<Variant[]>([]);
  const [priceMap, setPriceMap] = useState<Record<string, number>>({});
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [undoItem, setUndoItem] = useState<{ variant: Variant; qty: number; price: number } | null>(null);
  const [showPayment, setShowPayment] = useState(false);
  const [showShiftClose, setShowShiftClose] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [lastSaleMsg, setLastSaleMsg] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ReceiptData | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [licenseInfo, setLicenseInfo] = useState<LicenseStatus>({ isValid: true, status: 'active' });
  const [brandSettings, setBrandSettings] = useState<BrandSettings>({
    brand_name: 'SIMORA',
    currency: 'EGP',
    receipt_header: 'أهلاً بكم',
    receipt_footer: 'شكراً لتسوقكم معنا',
    return_policy: 'الاستبدال والاسترجاع خلال 14 يوماً بالفاتورة',
    paper_width: 80,
  });
  const [scanMsg, setScanMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadCatalogFromDexie = useCallback(async () => {
    const prods = await db.catalog_products.toArray();
    const vars = await db.catalog_variants.toArray();
    const meta = await db.metadata.get('brand_settings');
    if (meta?.value) {
      setBrandSettings(meta.value as BrandSettings);
    }

    // Seed starter offline demo items ONLY when Supabase is not configured and catalog is empty
    if (vars.length === 0 && prods.length === 0 && !isSupabaseConfigured) {
      const nowIso = new Date().toISOString();
      const seedProds = [
        { id: '00000000-0000-0000-0000-000000000101', name_ar: 'تيشرت أسود', name_en: 'Black T-Shirt', price: 299, sale_price: null, category_name: 'تيشرتات', updated_at: nowIso },
        { id: '00000000-0000-0000-0000-000000000102', name_ar: 'جينز أزرق', name_en: 'Blue Jeans', price: 599, sale_price: null, category_name: 'بنطلونات', updated_at: nowIso },
        { id: '00000000-0000-0000-0000-000000000103', name_ar: 'هودي رمادي', name_en: 'Grey Hoodie', price: 449, sale_price: null, category_name: 'هوديز', updated_at: nowIso },
      ];
      const seedVars = [
        { id: '00000000-0000-0000-0000-000000000201', product_id: '00000000-0000-0000-0000-000000000101', sku: 'TS-BLK-M', barcode: '6281234500001', size: 'M', color: 'Black', stock: 12, name_snapshot: 'تيشرت أسود', updated_at: nowIso },
        { id: '00000000-0000-0000-0000-000000000202', product_id: '00000000-0000-0000-0000-000000000101', sku: 'TS-BLK-L', barcode: '6281234500002', size: 'L', color: 'Black', stock: 7, name_snapshot: 'تيشرت أسود', updated_at: nowIso },
        { id: '00000000-0000-0000-0000-000000000203', product_id: '00000000-0000-0000-0000-000000000102', sku: 'JN-BLU-32', barcode: '6281234500003', size: '32', color: 'Blue', stock: 3, name_snapshot: 'جينز أزرق', updated_at: nowIso },
        { id: '00000000-0000-0000-0000-000000000204', product_id: '00000000-0000-0000-0000-000000000103', sku: 'HD-GRY-XL', barcode: '6281234500004', size: 'XL', color: 'Grey', stock: 0, name_snapshot: 'هودي رمادي', updated_at: nowIso },
      ];
      await db.catalog_products.bulkPut(seedProds);
      await db.catalog_variants.bulkPut(seedVars);
      setVariants(seedVars);
      setPriceMap({
        '00000000-0000-0000-0000-000000000101': 299,
        '00000000-0000-0000-0000-000000000102': 599,
        '00000000-0000-0000-0000-000000000103': 449,
      });
      setCategoryMap({
        '00000000-0000-0000-0000-000000000101': 'تيشرتات',
        '00000000-0000-0000-0000-000000000102': 'بنطلونات',
        '00000000-0000-0000-0000-000000000103': 'هوديز',
      });
      return;
    }

    const pMap: Record<string, number> = {};
    const cMap: Record<string, string> = {};
    for (const p of prods) {
      pMap[p.id] = p.sale_price ?? p.price;
      cMap[p.id] = p.category_name || 'عام';
    }
    setPriceMap(pMap);
    setCategoryMap(cMap);
    setVariants(vars);
  }, []);

  const refreshCatalogFromServer = useCallback(async (forceFull = false) => {
    // Also validate license and store status
    try {
      const lic = await validateLicense();
      setLicenseInfo(lic);
    } catch {
      // ignore
    }

    if (!isSupabaseConfigured || !navigator.onLine) return;
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      await syncCatalog(forceFull);
      await loadCatalogFromDexie();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل تحميل المنتجات';
      setCatalogError(
        msg === 'AUTH_REQUIRED' || msg.includes('forbidden') || msg.includes('permission denied')
          ? 'اضغط على زر "🔑 تسجيل دخول المزامنة" في الأعلى وسجّل ببريد وكلمة مرور الأدمن لتحميل منتجات المخزون الحقيقية.'
          : msg
      );
    } finally {
      setCatalogLoading(false);
    }
  }, [loadCatalogFromDexie]);

  useEffect(() => {
    validateLicense().then(setLicenseInfo).catch(() => {});
    loadCatalogFromDexie().then(() => {
      if (isSupabaseConfigured && navigator.onLine) {
        refreshCatalogFromServer(false);
      }
    });
  }, [loadCatalogFromDexie, refreshCatalogFromServer]);

  const handleBarcodeScan = useCallback(
    (barcode: string) => {
      const variant = variants.find((v) => v.barcode === barcode || v.sku === barcode);
      if (variant) {
        const price = priceMap[variant.product_id] ?? 0;
        addItem(variant, 1, price);
        setScanMsg({ text: `✓ ${variant.name_snapshot} — ${variant.sku}`, ok: true });
      } else {
        setScanMsg({ text: `✗ باركود غير موجود: ${barcode}`, ok: false });
      }
      setTimeout(() => setScanMsg(null), 2500);
    },
    [variants, priceMap, addItem]
  );

  useBarcodeScanner(handleBarcodeScan);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 120);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    function onGlobalShortcut(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F4' && items.length > 0 && licenseInfo.isValid) {
        e.preventDefault();
        setShowPayment(true);
      } else if (e.key === 'F8' && items.length > 0 && canDiscount) {
        e.preventDefault();
        setShowDiscountModal(true);
      }
    }
    window.addEventListener('keydown', onGlobalShortcut);
    return () => window.removeEventListener('keydown', onGlobalShortcut);
  }, [items.length, licenseInfo.isValid, canDiscount]);

  const categories = Array.from(new Set(Object.values(categoryMap).filter(Boolean)));

  const filtered = variants.filter((v) => {
    const cat = categoryMap[v.product_id] || 'عام';
    if (selectedCategory !== 'ALL' && cat !== selectedCategory) return false;
    if (!debouncedSearch) return true;
    const q = debouncedSearch.toLowerCase();
    return (
      v.sku.toLowerCase().includes(q) ||
      v.name_snapshot.toLowerCase().includes(q) ||
      (v.barcode ?? '').toLowerCase().includes(q)
    );
  });

  const visibleVariants = filtered.slice(0, 120);

  const totals = computedTotals();

  async function handleConfirmSale(payments: SalePayment[]) {
    if (!cashier || !shift) return;

    const { receiptNo, createdAt } = await recordSaleOffline({
      device_id: cashier.device_id,
      device_prefix: cashier.device_prefix || 'P1',
      shift_id: shift.id,
      cashier_id: cashier.user_id,
      items,
      payments,
      subtotal: totals.subtotal,
      discount_total: totals.discount_total,
      total: totals.total,
    });

    const receiptData: ReceiptData = {
      receiptNo,
      createdAt,
      cashierName: cashier.full_name,
      deviceId: cashier.device_id,
      items: [...items],
      subtotal: totals.subtotal,
      discountTotal: totals.discount_total,
      total: totals.total,
      payments: [...payments],
      isCopy: false,
    };

    await loadCatalogFromDexie();
    setLastReceipt(receiptData);
    setActiveReceipt(receiptData);
    setLastSaleMsg(`✓ فاتورة ${receiptNo} — ${totals.total.toFixed(2)} EGP`);
    clearCart();
    setShowPayment(false);
    setTimeout(() => setLastSaleMsg(null), 3500);

    // Opportunistic background sync if online
    if (navigator.onLine) {
      flushOutbox().catch(() => {});
    }
  }

  // Left pane: product search + dropdowns + grid
  const leftPane = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '10px' }}>
      {catalogError && (
        <div
          style={{
            padding: '8px 12px', fontSize: '0.78rem', borderRadius: '2px',
            background: '#451a03', color: '#fde68a', border: '1px solid #92400e',
            direction: 'rtl',
          }}
        >
          ⚠ {catalogError}
        </div>
      )}
      <div style={{ display: 'flex', gap: '8px', direction: isAr ? 'rtl' : 'ltr', flexWrap: 'wrap' }}>
        <input
          ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder={isAr ? 'ابحث بالاسم أو SKU أو الباركود...' : 'Search by name, SKU or barcode...'}
          style={{
            background: '#2e2e2e', border: '1px solid #3a3a3a', color: '#f5f5f5',
            padding: '9px 12px', fontSize: '0.85rem', borderRadius: '2px', outline: 'none',
            direction: isAr ? 'rtl' : 'ltr', flex: '2 1 180px', boxSizing: 'border-box',
          }}
        />
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          style={{
            background: '#2e2e2e', border: '1px solid #3a3a3a', color: '#f5f5f5',
            padding: '9px 10px', fontSize: '0.82rem', borderRadius: '2px', outline: 'none',
            flex: '1 1 120px',
          }}
        >
          <option value="ALL">{isAr ? `كل الفئات (${variants.length})` : `All Categories (${variants.length})`}</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        <select
          value=""
          onChange={(e) => {
            const v = variants.find((item) => item.id === e.target.value);
            if (v) {
              addItem(v, 1, priceMap[v.product_id] ?? 0);
            }
          }}
          style={{
            background: '#2e2e2e', border: '1px solid #c9a96e', color: '#c9a96e',
            padding: '9px 10px', fontSize: '0.82rem', borderRadius: '2px', outline: 'none',
            flex: '1 1 160px', fontWeight: 600,
          }}
        >
          <option value="">{isAr ? '+ اختر منتج من المخزون...' : '+ Quick select product...'}</option>
          {variants.map((v) => {
            const p = priceMap[v.product_id] ?? 0;
            const label = [v.name_snapshot, v.size, v.color, `${p} EGP`, `(${v.stock})`].filter(Boolean).join(' · ');
            return (
              <option key={v.id} value={v.id} style={{ color: '#f5f5f5', background: '#242424' }}>
                {label}
              </option>
            );
          })}
        </select>
        {isSupabaseConfigured && (
          <button
            type="button"
            onClick={() => refreshCatalogFromServer(true)}
            disabled={catalogLoading}
            style={{
              background: '#242424', border: '1px solid #3a3a3a', color: '#c9a96e',
              padding: '9px 12px', fontSize: '0.8rem', borderRadius: '2px', cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {catalogLoading ? (isAr ? 'جاري التحديث...' : 'Refreshing...') : (isAr ? '↻ تحديث المخزون' : '↻ Refresh Stock')}
          </button>
        )}
      </div>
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
        {visibleVariants.map((v) => {
          const price = priceMap[v.product_id] ?? 0;
          const lowOrNeg = v.stock <= 0;
          return (
            <button
              key={v.id}
              onClick={() => addItem(v, 1, price)}
              style={{
                background: '#2e2e2e',
                border: lowOrNeg ? '1px solid #7f1d1d' : '1px solid #3a3a3a',
                borderRadius: '2px',
                padding: '10px 8px',
                cursor: 'pointer',
                textAlign: 'right',
                direction: 'rtl',
                transition: 'background 0.1s',
              }}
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
              <div style={{ fontSize: '0.65rem', color: lowOrNeg ? '#f87171' : '#888', marginTop: '4px' }}>
                {lowOrNeg
                  ? isAr
                    ? `رصيد سالب/صفر (${v.stock})`
                    : `Out/Neg (${v.stock})`
                  : isAr
                  ? `${v.stock} متاح`
                  : `${v.stock} in stock`}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', color: '#555', padding: '40px 0', fontSize: '0.85rem' }}>
            {isAr ? 'لا توجد نتائج' : 'No products found'}
          </div>
        )}
      </div>
    </div>
  );

  // Right pane: cart
  const rightPane = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '8px', direction: isAr ? 'rtl' : 'ltr' }}>
      <div style={{ color: '#c9a96e', fontWeight: 700, fontSize: '0.875rem', borderBottom: '1px solid #3a3a3a', paddingBottom: '8px' }}>
        {isAr ? `السلة (${items.length} صنف)` : `Cart (${items.length} items)`}
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {items.length === 0 ? (
          <div style={{ color: '#555', textAlign: 'center', padding: '40px 0', fontSize: '0.8rem' }}>
            {isAr ? 'السلة فارغة' : 'Cart is empty'}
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
                <button
                  onClick={() => {
                    setUndoItem({ variant: item.variant, qty: item.qty, price: item.unit_price });
                    removeItem(item.variant.id);
                    setTimeout(() => setUndoItem(null), 5000);
                  }}
                  style={{ width: '28px', height: '28px', background: 'none', border: '1px solid #5a2a2a', color: '#f87171', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px' }}
                >
                  ×
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Undo Remove Toast */}
      {undoItem && (
        <div style={{ padding: '8px 10px', background: '#1e293b', border: '1px solid #1677FF', color: '#e2e8f0', fontSize: '0.76rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: '2px' }}>
          <span>{isAr ? `تم حذف ${undoItem.variant.name_snapshot}` : `Removed ${undoItem.variant.name_snapshot}`}</span>
          <button
            type="button"
            onClick={() => {
              addItem(undoItem.variant, undoItem.qty, undoItem.price);
              setUndoItem(null);
            }}
            style={{ background: '#1677FF', border: 'none', color: '#fff', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', borderRadius: '2px' }}
          >
            {isAr ? 'تراجع Undo' : 'Undo'}
          </button>
        </div>
      )}

      {/* Keyboard Shortcuts Guide */}
      <div style={{ fontSize: '0.66rem', color: '#666', textAlign: 'center', borderTop: '1px solid #262626', paddingTop: '6px' }}>
        {isAr ? 'اختصارات: F2 بحث · F4 دفع · F8 خصم' : 'Shortcuts: F2 Scan · F4 Pay · F8 Discount'}
      </div>

      {/* Totals */}
      <div style={{ borderTop: '1px solid #3a3a3a', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#aaa' }}>
          <span>{isAr ? 'الإجمالي الجزئي' : 'Subtotal'}</span>
          <span>{totals.subtotal.toFixed(2)} EGP</span>
        </div>
        {totals.discount_total > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#f87171' }}>
            <span>{isAr ? 'خصم' : 'Discount'}</span>
            <span>−{totals.discount_total.toFixed(2)} EGP</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.1rem', color: '#f5f5f5' }}>
          <span>{isAr ? 'الإجمالي' : 'Total'}</span>
          <span>{totals.total.toFixed(2)} EGP</span>
        </div>
      </div>

      {/* Success message */}
      {lastSaleMsg && (
        <div style={{ padding: '10px', background: '#1a2e1a', border: '1px solid #2a5a2a', color: '#4ade80', fontSize: '0.85rem', textAlign: 'center', borderRadius: '2px' }}>
          {lastSaleMsg}
        </div>
      )}

      {/* License Suspension or Offline Grace Alert */}
      {!licenseInfo.isValid && (
        <div style={{ padding: '12px', background: '#3b1c1c', border: '1px solid #7f2323', color: '#fca5a5', fontSize: '0.8rem', textAlign: 'center', borderRadius: '2px', lineHeight: 1.5 }}>
          ⚠️ <strong>{isAr ? 'تنبيه النظام (وضع القراءة فقط):' : 'System Alert (Read-Only Mode):'}</strong>
          <br />
          {licenseInfo.reason || (isAr ? 'الاشتراك غير سارٍ. تم تعطيل عمليات البيع.' : 'Subscription inactive. Sales disabled.')}
          {licenseInfo.code && ACTIVATION_FIXABLE_REASONS.includes(licenseInfo.code) && (
            <div style={{ marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem(FORCE_ACTIVATION_KEY, '1');
                  window.location.reload();
                }}
                style={{ padding: '6px 14px', background: '#D4AF37', border: 'none', color: '#0A0A0A', fontWeight: 700, cursor: 'pointer', borderRadius: '2px' }}
              >
                {isAr ? '🔑 تفعيل الجهاز بكود ترخيص' : '🔑 Activate device with license code'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => setShowPayment(true)}
            disabled={items.length === 0 || !licenseInfo.isValid}
            style={{
              flex: 2, padding: '14px', background: (items.length > 0 && licenseInfo.isValid) ? '#c9a96e' : '#3a3a3a',
              border: 'none', color: (items.length > 0 && licenseInfo.isValid) ? '#1a1a1a' : '#666',
              cursor: (items.length > 0 && licenseInfo.isValid) ? 'pointer' : 'not-allowed',
              fontWeight: 700, fontSize: '1rem', borderRadius: '2px', letterSpacing: '0.05em',
            }}
          >
            {!licenseInfo.isValid ? (isAr ? '⛔ البيع موقوف' : '⛔ Sales Suspended') : (isAr ? '✓ تحصيل الدفع' : '✓ Collect Payment')}
          </button>
          <button
            onClick={() => setShowDiscountModal(true)}
            disabled={items.length === 0 || !canDiscount}
            style={{
              flex: 1, padding: '14px 8px', background: '#2e2e2e',
              border: '1px solid #c9a96e', color: (items.length > 0 && canDiscount) ? '#c9a96e' : '#666',
              cursor: (items.length > 0 && canDiscount) ? 'pointer' : 'not-allowed',
              fontWeight: 700, fontSize: '0.85rem', borderRadius: '2px',
            }}
          >
            {isAr ? '٪ خصم' : '% Discount'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={clearCart}
            style={{
              flex: 1, padding: '8px', background: 'none', border: '1px solid #5a2a2a',
              color: '#f87171', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px',
            }}
          >
            {isAr ? 'مسح السلة' : 'Clear Cart'}
          </button>
          {canReturn && (
          <button
            onClick={() => setShowReturnModal(true)}
            style={{
              flex: 1, padding: '8px', background: 'none', border: '1px solid #3a6a8a',
              color: '#60a5fa', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px',
            }}
          >
            {isAr ? '↺ مرتجع' : '↺ Return'}
          </button>
          )}
          {lastReceipt && (
            <button
              onClick={() => setActiveReceipt({ ...lastReceipt, isCopy: true })}
              style={{
                flex: 1, padding: '8px', background: 'none', border: '1px solid #c9a96e',
                color: '#c9a96e', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px',
              }}
            >
              {isAr ? '🖨 نسخة' : '🖨 Reprint'}
            </button>
          )}
          <button
            onClick={() => setShowShiftClose(true)}
            style={{
              flex: 1, padding: '8px', background: 'none', border: '1px solid #3a3a3a',
              color: '#888', cursor: 'pointer', fontSize: '0.75rem', borderRadius: '2px',
            }}
          >
            {isAr ? 'إغلاق وردية' : 'Close Shift'}
          </button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
          <button
            onClick={clearSession}
            style={{
              padding: '6px', background: 'none', border: 'none',
              color: '#777', cursor: 'pointer', fontSize: '0.68rem',
            }}
          >
            {isAr ? 'قفل الشاشة (PIN)' : 'Lock Screen (PIN)'}
          </button>
          <button
            onClick={signOutAccount}
            style={{
              padding: '6px', background: 'none', border: 'none',
              color: '#f87171', cursor: 'pointer', fontSize: '0.68rem', textDecoration: 'underline',
            }}
          >
            {isAr ? 'تسجيل خروج / تبديل الحساب' : 'Sign Out / Switch Account'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <POSLayout left={leftPane} right={rightPane} onSyncComplete={loadCatalogFromDexie} />
      {showPayment && (
        <PaymentModal
          total={totals.total}
          onConfirm={handleConfirmSale}
          onClose={() => setShowPayment(false)}
        />
      )}
      {showDiscountModal && cashier && (
        <DiscountOverrideModal
          subtotal={totals.subtotal}
          currentDiscount={totals.discount_total}
          cashierRole={cashier.role}
          cashierId={cashier.user_id}
          hasUnlimitedDiscount={hasUnlimitedDiscount}
          onApply={(amt) => {
            setDiscount(amt);
            setShowDiscountModal(false);
          }}
          onClose={() => setShowDiscountModal(false)}
        />
      )}
      {showReturnModal && cashier && (
        <ReturnExchangeModal
          deviceId={cashier.device_id}
          devicePrefix={cashier.device_prefix || 'P1'}
          cashierId={cashier.user_id}
          onComplete={async (msg) => {
            await loadCatalogFromDexie();
            setShowReturnModal(false);
            setLastSaleMsg(msg);
            setTimeout(() => setLastSaleMsg(null), 4000);
          }}
          onClose={() => setShowReturnModal(false)}
        />
      )}
      {activeReceipt && (
        <ReceiptView
          receipt={activeReceipt}
          settings={brandSettings}
          onClose={() => setActiveReceipt(null)}
        />
      )}
      {showShiftClose && <ShiftCloseScreen onCancel={() => setShowShiftClose(false)} />}
    </>
  );
}
