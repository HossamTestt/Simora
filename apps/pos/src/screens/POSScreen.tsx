import React, { useState, useEffect, useRef, useCallback } from 'react';
import { POSLayout } from '../components/layout/POSLayout';
import { useCartStore } from '../stores/cartStore';
import { useSessionStore } from '../stores/sessionStore';
import type { Variant, Product, SalePayment, PaymentMethod, BrandSettings } from '../types/pos';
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
import ProductGrid from '../components/pos/ProductGrid';
import { groupVariants, filterGroups, FALLBACK_CATEGORY } from '../lib/catalogView';
import { formatMoney, friendlySyncError } from '../lib/format';
import { applyTheme, BRAND_NAME } from '../lib/theme';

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
/** Cash amounts a customer is likely to hand over: exact, then the next round notes. */
export function quickCashAmounts(total: number): number[] {
  const exact = Math.ceil(total);
  const out = new Set<number>([exact]);
  for (const step of [50, 100, 200, 500]) {
    const v = Math.ceil(total / step) * step;
    if (v > exact) out.add(v);
    if (out.size >= 4) break;
  }
  return Array.from(out).sort((x, y) => x - y);
}

function PaymentModal({
  total,
  lang,
  currency,
  onConfirm,
  onClose,
}: {
  total: number;
  lang: 'ar' | 'en';
  currency: string;
  onConfirm: (payments: SalePayment[]) => void;
  onClose: () => void;
}) {
  const isAr = lang === 'ar';
  const money = (n: number) => formatMoney(n, lang, currency);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [amountInput, setAmountInput] = useState(String(Math.ceil(total)));
  const [reference, setReference] = useState('');
  const [payments, setPayments] = useState<SalePayment[]>([]);
  // Guards against a double Enter / double click recording the same sale twice.
  const submittedRef = useRef(false);

  const paidSoFar = payments.reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, total - paidSoFar);
  const currentAmt = parseFloat(amountInput) || 0;
  const totalWithCurrent = paidSoFar + currentAmt;
  const change = Math.max(0, totalWithCurrent - total);
  const canComplete = totalWithCurrent >= total;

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
    if (finalSum < total || submittedRef.current) return;
    submittedRef.current = true;
    onConfirm(finalPayments);
  }

  const METHODS: Array<{ value: PaymentMethod; label: string }> = [
    { value: 'cash', label: isAr ? 'كاش' : 'Cash' },
    { value: 'card', label: isAr ? 'فيزا / كارت' : 'Card' },
    { value: 'instapay', label: isAr ? 'إنستاباي' : 'InstaPay' },
    { value: 'vodafone_cash', label: isAr ? 'فودافون كاش' : 'Vodafone Cash' },
  ];
  const methodLabel = (m: PaymentMethod) => METHODS.find((x) => x.value === m)?.label ?? m;

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'Enter' && canComplete) handleComplete();
      }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
    >
      <div
        style={{
          background: 'var(--surface-0)', border: '1px solid var(--line)', padding: '24px',
          width: '460px', borderRadius: '16px', direction: isAr ? 'rtl' : 'ltr',
          display: 'flex', flexDirection: 'column', gap: '14px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: '1.05rem', fontWeight: 700 }}>{isAr ? 'تحصيل الدفع' : 'Take payment'}</span>
          <span className="num" style={{ fontWeight: 800, fontSize: '1.7rem', color: 'var(--brand-text)' }}>{money(total)}</span>
        </div>

        {payments.length > 0 && (
          <div style={{ padding: '10px 12px', background: 'var(--surface)', borderRadius: 'var(--radius-sm)', fontSize: '0.85rem' }}>
            {payments.map((p, idx) => (
              <div key={idx} className="num" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--ok)' }}>
                <span>{methodLabel(p.method)}</span>
                <span>{money(p.amount)}</span>
              </div>
            ))}
            <div className="num" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--warn)', marginTop: '6px', borderTop: '1px solid var(--line)', paddingTop: '6px', fontWeight: 700 }}>
              <span>{isAr ? 'المتبقي' : 'Remaining'}</span>
              <span>{money(remaining)}</span>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
          {METHODS.map((m) => (
            <button
              key={m.value}
              type="button"
              className={method === m.value ? undefined : 'pos-chip'}
              onClick={() => setMethod(m.value)}
              style={{
                height: '48px',
                background: method === m.value ? 'var(--brand)' : undefined,
                color: method === m.value ? 'var(--on-brand)' : undefined,
                border: method === m.value ? '1px solid var(--brand)' : undefined,
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div>
          <label style={{ color: 'var(--muted)', fontSize: '0.82rem', display: 'block', marginBottom: '6px' }}>
            {method === 'cash' ? (isAr ? 'المبلغ اللي استلمته' : 'Cash received') : (isAr ? 'المبلغ' : 'Amount')}
          </label>
          <input
            type="number" inputMode="decimal" value={amountInput} onChange={(e) => setAmountInput(e.target.value)}
            onFocus={(e) => e.target.select()}
            autoFocus
            className="num"
            style={{
              width: '100%', height: '60px', background: 'var(--surface)', border: '2px solid var(--line)', color: 'var(--text)',
              fontSize: '1.7rem', fontWeight: 700, textAlign: 'center', borderRadius: 'var(--radius)',
            }}
          />
          {method === 'cash' && (
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              {quickCashAmounts(remaining || total).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="pos-chip num"
                  onClick={() => setAmountInput(String(v))}
                  style={{ flex: 1, height: '40px', borderRadius: 'var(--radius-sm)', fontWeight: 700 }}
                >
                  {v.toLocaleString('en-US')}
                </button>
              ))}
            </div>
          )}
        </div>

        {method !== 'cash' && (
          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder={isAr ? 'رقم العملية / المرجع (اختياري)' : 'Transaction reference (optional)'}
            style={{
              width: '100%', height: '44px', background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--text)',
              fontSize: '0.9rem', padding: '0 12px', borderRadius: 'var(--radius-sm)',
            }}
          />
        )}

        {canComplete && (
          <div
            className="num"
            style={{
              padding: '12px', background: 'var(--ok-bg)', borderRadius: 'var(--radius-sm)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: 'var(--ok)',
            }}
          >
            <span style={{ fontWeight: 600 }}>{isAr ? 'الباقي للعميل' : 'Change due'}</span>
            <span style={{ fontSize: '1.4rem', fontWeight: 800 }}>{money(change)}</span>
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="pos-ghost"
            onClick={onClose}
            style={{ flex: 1, height: '52px', borderRadius: 'var(--radius)', fontSize: '0.9rem' }}
          >
            {isAr ? 'رجوع' : 'Back'}
          </button>
          {currentAmt > 0 && !canComplete && (
            <button
              type="button"
              className="pos-ghost"
              onClick={addPartialPayment}
              style={{ flex: 1.4, height: '52px', borderRadius: 'var(--radius)', fontSize: '0.9rem', color: 'var(--brand-text)', borderColor: 'var(--brand)', fontWeight: 700 }}
            >
              {isAr ? '+ دفعة جزئية' : '+ Split payment'}
            </button>
          )}
          <button
            type="button"
            disabled={!canComplete}
            onClick={handleComplete}
            style={{
              flex: 2, height: '52px', background: canComplete ? 'var(--brand)' : 'var(--surface-2)',
              border: 'none', color: canComplete ? 'var(--on-brand)' : 'var(--faint)',
              cursor: canComplete ? 'pointer' : 'not-allowed', fontWeight: 800,
              fontSize: '1.05rem', borderRadius: 'var(--radius)',
            }}
          >
            {isAr ? 'تأكيد البيع ↵' : 'Complete sale ↵'}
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
  const [products, setProducts] = useState<Product[]>([]);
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
    brand_name: BRAND_NAME,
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
      const bs = meta.value as BrandSettings;
      setBrandSettings(bs);
      applyTheme(bs.theme ?? {});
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
      setProducts(seedProds);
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
      cMap[p.id] = p.category_name || FALLBACK_CATEGORY;
    }
    setPriceMap(pMap);
    setCategoryMap(cMap);
    setProducts(prods);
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
      const msg = err instanceof Error ? err.message : String(err);
      // Connectivity failures are already shown once in the header status; don't repeat them here.
      if (!/failed to fetch|networkerror|network request failed|load failed/i.test(msg)) {
        setCatalogError(msg);
      }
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

  const groups = groupVariants(variants, products, lang);
  const visibleGroups = filterGroups(groups, selectedCategory, debouncedSearch).slice(0, 120);
  const currency = brandSettings.currency || 'EGP';
  const money = (n: number) => formatMoney(n, lang, currency);
  const canPay = items.length > 0 && licenseInfo.isValid;
  const itemCount = items.reduce((n, it) => n + it.qty, 0);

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
    setLastSaleMsg(`✓ ${isAr ? 'فاتورة' : 'Receipt'} ${receiptNo} — ${money(totals.total)}`);
    clearCart();
    setShowPayment(false);
    setTimeout(() => setLastSaleMsg(null), 3500);

    // Opportunistic background sync if online
    if (navigator.onLine) {
      flushOutbox().catch(() => {});
    }
  }

  const kbd: React.CSSProperties = {
    fontSize: '0.72rem', fontFamily: 'Consolas, monospace', padding: '1px 6px',
    borderRadius: '5px', border: '1px solid currentColor', opacity: 0.6,
  };

  // Left pane: always-ready search/scan, category tabs, one card per product with size chips
  const leftPane = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '12px', direction: isAr ? 'rtl' : 'ltr' }}>
      {catalogError && (
        <div
          title={catalogError}
          style={{
            padding: '10px 14px', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)',
            background: 'var(--warn-bg)', color: 'var(--warn)', border: '1px solid rgba(251,191,36,0.35)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px',
          }}
        >
          <span>⚠ {friendlySyncError(catalogError, lang)}</span>
          <button type="button" onClick={() => setCatalogError(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>✕</button>
        </div>
      )}
      <div style={{ display: 'flex', gap: '10px' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <input
            ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? 'امسح الباركود أو اكتب اسم المنتج / SKU' : 'Scan a barcode or type product name / SKU'}
            style={{
              width: '100%', height: '52px', background: 'var(--surface)', border: '2px solid var(--line)',
              color: 'var(--text)', padding: '0 16px', paddingInlineEnd: '56px', fontSize: '1rem',
              borderRadius: 'var(--radius)', direction: isAr ? 'rtl' : 'ltr',
            }}
          />
          <span style={{ ...kbd, position: 'absolute', insetInlineEnd: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }}>F2</span>
        </div>
        {isSupabaseConfigured && (
          <button
            type="button"
            className="pos-ghost"
            onClick={() => refreshCatalogFromServer(true)}
            disabled={catalogLoading}
            title={isAr ? 'تحديث المنتجات والمخزون من السيرفر' : 'Refresh products and stock from server'}
            style={{ height: '52px', padding: '0 16px', borderRadius: 'var(--radius)', fontSize: '0.9rem', whiteSpace: 'nowrap' }}
          >
            {catalogLoading ? (isAr ? 'جاري التحديث...' : 'Refreshing...') : (isAr ? '↻ تحديث المخزون' : '↻ Refresh stock')}
          </button>
        )}
      </div>
      {scanMsg && (
        <div
          style={{
            padding: '10px 14px', fontSize: '0.9rem', borderRadius: 'var(--radius-sm)', fontWeight: 600,
            background: scanMsg.ok ? 'var(--ok-bg)' : 'var(--bad-bg)',
            color: scanMsg.ok ? 'var(--ok)' : 'var(--bad)',
          }}
        >
          {scanMsg.text}
        </div>
      )}
      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '2px', flexShrink: 0 }}>
        {['ALL', ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            className="pos-tab"
            aria-pressed={selectedCategory === cat}
            onClick={() => setSelectedCategory(cat)}
            style={{ height: '40px', padding: '0 18px', borderRadius: '999px', fontSize: '0.92rem', whiteSpace: 'nowrap' }}
          >
            {cat === 'ALL' ? (isAr ? 'الكل' : 'All') : cat}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
        <ProductGrid
          groups={visibleGroups}
          lang={lang}
          currency={currency}
          onAdd={(v, price) => addItem(v, 1, priceMap[v.product_id] ?? price)}
        />
      </div>
    </div>
  );

  const secondaryBtn: React.CSSProperties = {
    height: '42px', borderRadius: 'var(--radius-sm)', fontSize: '0.85rem', flex: 1, whiteSpace: 'nowrap',
  };

  // Right pane: the current invoice, totals and one obvious pay action
  const rightPane = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '10px', direction: isAr ? 'rtl' : 'ltr' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '10px', borderBottom: '1px solid var(--line)' }}>
        <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>
          {isAr ? 'الفاتورة' : 'Invoice'}
          <span className="num" style={{ color: 'var(--muted)', fontWeight: 500, fontSize: '0.9rem', marginInlineStart: '8px' }}>
            {isAr ? `${itemCount} قطعة` : `${itemCount} pcs`}
          </span>
        </span>
        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            style={{ background: 'none', border: 'none', color: 'var(--bad)', cursor: 'pointer', fontSize: '0.82rem' }}
          >
            {isAr ? 'مسح الفاتورة' : 'Clear'}
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', minHeight: 0 }}>
        {items.length === 0 ? (
          <div style={{ color: 'var(--faint)', textAlign: 'center', margin: 'auto 0', fontSize: '0.92rem', lineHeight: 1.8 }}>
            {isAr ? 'امسح باركود أو اختار مقاس من المنتجات' : 'Scan a barcode or tap a size to start'}
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.variant.id}
              style={{ background: 'var(--surface-2)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', display: 'flex', gap: '10px', alignItems: 'center' }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.variant.name_snapshot}
                </div>
                <div className="num" style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '2px' }}>
                  {[item.variant.size, item.variant.color].filter(Boolean).join(' · ') || item.variant.sku}
                  {item.qty > 1 && ` · ${item.unit_price.toLocaleString('en-US')} × ${item.qty}`}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button onClick={() => updateQty(item.variant.id, item.qty - 1)} className="pos-chip"
                  style={{ width: '30px', height: '30px', borderRadius: 'var(--radius-sm)', fontSize: '1rem' }}>−</button>
                <span className="num" style={{ minWidth: '22px', textAlign: 'center', fontWeight: 700 }}>{item.qty}</span>
                <button onClick={() => updateQty(item.variant.id, item.qty + 1)} className="pos-chip"
                  style={{ width: '30px', height: '30px', borderRadius: 'var(--radius-sm)', fontSize: '1rem' }}>+</button>
              </div>
              <div className="num" style={{ minWidth: '74px', textAlign: 'end', fontWeight: 700, color: 'var(--brand-text)' }}>
                {(item.unit_price * item.qty).toLocaleString('en-US')}
              </div>
              <button
                onClick={() => {
                  setUndoItem({ variant: item.variant, qty: item.qty, price: item.unit_price });
                  removeItem(item.variant.id);
                  setTimeout(() => setUndoItem(null), 5000);
                }}
                title={isAr ? 'حذف' : 'Remove'}
                style={{ width: '28px', height: '28px', background: 'none', border: 'none', color: 'var(--faint)', cursor: 'pointer', fontSize: '1rem' }}
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>

      {undoItem && (
        <div style={{ padding: '8px 12px', background: 'var(--surface-2)', border: '1px solid var(--accent)', fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: 'var(--radius-sm)' }}>
          <span>{isAr ? `اتشال ${undoItem.variant.name_snapshot}` : `Removed ${undoItem.variant.name_snapshot}`}</span>
          <button
            type="button"
            onClick={() => {
              addItem(undoItem.variant, undoItem.qty, undoItem.price);
              setUndoItem(null);
            }}
            style={{ background: 'var(--accent)', border: 'none', color: '#fff', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', borderRadius: '6px' }}
          >
            {isAr ? 'تراجع' : 'Undo'}
          </button>
        </div>
      )}

      {/* Totals */}
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: 'var(--muted)' }}>
          <span>{isAr ? 'الإجمالي قبل الخصم' : 'Subtotal'}</span>
          <span>{money(totals.subtotal)}</span>
        </div>
        {totals.discount_total > 0 && (
          <div className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: 'var(--bad)' }}>
            <span>{isAr ? 'خصم' : 'Discount'}</span>
            <span>−{money(totals.discount_total)}</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '2px' }}>
          <span style={{ fontWeight: 700, fontSize: '1rem' }}>{isAr ? 'المطلوب' : 'Total due'}</span>
          <span className="num" style={{ fontWeight: 800, fontSize: '1.9rem' }}>{money(totals.total)}</span>
        </div>
      </div>

      {lastSaleMsg && (
        <div style={{ padding: '10px', background: 'var(--ok-bg)', color: 'var(--ok)', fontSize: '0.92rem', fontWeight: 600, textAlign: 'center', borderRadius: 'var(--radius-sm)' }}>
          {lastSaleMsg}
        </div>
      )}

      {/* License Suspension or Offline Grace Alert */}
      {!licenseInfo.isValid && (
        <div style={{ padding: '12px', background: 'var(--bad-bg)', border: '1px solid var(--bad-line)', color: 'var(--bad)', fontSize: '0.85rem', textAlign: 'center', borderRadius: 'var(--radius-sm)', lineHeight: 1.6 }}>
          <strong>{isAr ? 'البيع متوقف على الجهاز ده' : 'Selling is paused on this device'}</strong>
          <br />
          {licenseInfo.reason || (isAr ? 'الاشتراك غير سارٍ. كلّم صاحب الفرع.' : 'Subscription inactive. Contact the branch owner.')}
          {licenseInfo.code && ACTIVATION_FIXABLE_REASONS.includes(licenseInfo.code) && (
            <div style={{ marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem(FORCE_ACTIVATION_KEY, '1');
                  window.location.reload();
                }}
                style={{ padding: '8px 16px', background: 'var(--brand)', border: 'none', color: 'var(--on-brand)', fontWeight: 700, cursor: 'pointer', borderRadius: 'var(--radius-sm)' }}
              >
                {isAr ? 'تفعيل الجهاز بكود ترخيص' : 'Activate with a license code'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Primary action */}
      <button
        onClick={() => setShowPayment(true)}
        disabled={!canPay}
        style={{
          height: '64px', borderRadius: '14px', border: 'none',
          background: canPay ? 'var(--brand)' : 'var(--surface-2)',
          color: canPay ? 'var(--on-brand)' : 'var(--faint)',
          cursor: canPay ? 'pointer' : 'not-allowed',
          fontWeight: 800, fontSize: '1.25rem',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px',
        }}
      >
        <span className="num">
          {!licenseInfo.isValid
            ? (isAr ? 'البيع موقوف' : 'Sales paused')
            : items.length === 0
            ? (isAr ? 'الفاتورة فاضية' : 'Invoice is empty')
            : (isAr ? `ادفع ${money(totals.total)}` : `Pay ${money(totals.total)}`)}
        </span>
        {canPay && <span style={kbd}>F4</span>}
      </button>

      {/* Secondary actions */}
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          className="pos-ghost"
          onClick={() => setShowDiscountModal(true)}
          disabled={items.length === 0 || !canDiscount}
          style={{ ...secondaryBtn, opacity: items.length === 0 || !canDiscount ? 0.45 : 1 }}
        >
          {isAr ? 'خصم' : 'Discount'} <span style={kbd}>F8</span>
        </button>
        {canReturn && (
          <button className="pos-ghost" onClick={() => setShowReturnModal(true)} style={secondaryBtn}>
            {isAr ? 'مرتجع' : 'Return'}
          </button>
        )}
        {lastReceipt && (
          <button className="pos-ghost" onClick={() => setActiveReceipt({ ...lastReceipt, isCopy: true })} style={secondaryBtn}>
            {isAr ? 'نسخة الفاتورة' : 'Reprint'}
          </button>
        )}
        <button className="pos-ghost" onClick={() => setShowShiftClose(true)} style={secondaryBtn}>
          {isAr ? 'قفل الوردية' : 'Close shift'}
        </button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          onClick={clearSession}
          style={{ padding: '4px', background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '0.8rem' }}
        >
          {isAr ? '🔒 قفل الشاشة' : '🔒 Lock screen'}
        </button>
        <button
          onClick={signOutAccount}
          style={{ padding: '4px', background: 'none', border: 'none', color: 'var(--faint)', cursor: 'pointer', fontSize: '0.8rem' }}
        >
          {isAr ? 'تبديل الحساب' : 'Switch account'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <POSLayout left={leftPane} right={rightPane} onSyncComplete={loadCatalogFromDexie} />
      {showPayment && (
        <PaymentModal
          total={totals.total}
          lang={lang}
          currency={currency}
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
