import type { CartItem, SalePayment, BrandSettings } from '../../types/pos';
import { encodeCode128Bars } from '../../lib/barcode';

export interface ReceiptData {
  receiptNo: string;
  createdAt: string;
  cashierName: string;
  deviceId: string;
  items: CartItem[];
  subtotal: number;
  discountTotal: number;
  total: number;
  payments: SalePayment[];
  isCopy?: boolean;
}

interface ReceiptViewProps {
  receipt: ReceiptData;
  settings: BrandSettings;
  onClose: () => void;
}

export default function ReceiptView({ receipt, settings, onClose }: ReceiptViewProps) {
  const widthMm = settings.paper_width === 58 ? 58 : 80;
  const totalPaid = receipt.payments.reduce((s, p) => s + p.amount, 0);
  const change = Math.max(0, totalPaid - receipt.total);
  const { pattern, width } = encodeCode128Bars(receipt.receiptNo);

  function handlePrint() {
    window.print();
  }

  return (
    <>
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #simora-thermal-receipt,
          #simora-thermal-receipt * {
            visibility: visible !important;
          }
          #simora-thermal-receipt {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: ${widthMm}mm !important;
            margin: 0 !important;
            padding: 4mm !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
            border: none !important;
          }
          @page {
            size: ${widthMm}mm auto;
            margin: 0;
          }
        }
      `}</style>

      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: '16px',
        }}
      >
        {/* Thermal Receipt Paper Preview */}
        <div
          id="simora-thermal-receipt"
          style={{
            width: `${widthMm === 58 ? 240 : 320}px`,
            maxHeight: '78vh',
            overflowY: 'auto',
            background: '#ffffff',
            color: '#000000',
            padding: '16px 12px',
            fontFamily: 'Tahoma, Arial, sans-serif',
            fontSize: widthMm === 58 ? '11px' : '12px',
            direction: 'rtl',
            borderRadius: '2px',
          }}
        >
          {/* Brand Header */}
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '8px', marginBottom: '8px' }}>
            <div style={{ fontSize: widthMm === 58 ? '16px' : '18px', fontWeight: 800, letterSpacing: '0.1em' }}>
              {settings.brand_name}
            </div>
            {settings.receipt_header && (
              <div style={{ fontSize: '10px', marginTop: '2px' }}>{settings.receipt_header}</div>
            )}
            {receipt.isCopy && (
              <div
                style={{
                  marginTop: '4px',
                  border: '1px solid #000',
                  display: 'inline-block',
                  padding: '2px 8px',
                  fontWeight: 700,
                  fontSize: '11px',
                }}
              >
                نسخة — COPY
              </div>
            )}
          </div>

          {/* Meta */}
          <div style={{ fontSize: '10px', marginBottom: '8px', lineHeight: 1.6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>رقم الفاتورة:</span>
              <strong style={{ direction: 'ltr' }}>{receipt.receiptNo}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>التاريخ:</span>
              <span>{new Date(receipt.createdAt).toLocaleString('ar-EG')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>الكاشير:</span>
              <span>{receipt.cashierName}</span>
            </div>
          </div>

          {/* Items */}
          <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: '1px dashed #000', borderBottom: '1px dashed #000', marginBottom: '8px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #ccc', fontSize: '10px' }}>
                <th style={{ textAlign: 'right', padding: '4px 0' }}>الصنف</th>
                <th style={{ textAlign: 'center', padding: '4px 0' }}>ك</th>
                <th style={{ textAlign: 'left', padding: '4px 0' }}>الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {receipt.items.map((item) => (
                <tr key={item.variant.id} style={{ fontSize: '11px' }}>
                  <td style={{ padding: '4px 0' }}>
                    <div style={{ fontWeight: 600 }}>{item.variant.name_snapshot}</div>
                    <div style={{ fontSize: '9px', color: '#444' }}>
                      {item.variant.sku} · {item.unit_price.toFixed(2)}
                    </div>
                  </td>
                  <td style={{ textAlign: 'center', padding: '4px 0' }}>{item.qty}</td>
                  <td style={{ textAlign: 'left', padding: '4px 0', fontWeight: 600 }}>
                    {(item.unit_price * item.qty - item.discount).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div style={{ fontSize: '11px', lineHeight: 1.7, marginBottom: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>الإجمالي الفرعي:</span>
              <span>{receipt.subtotal.toFixed(2)} {settings.currency}</span>
            </div>
            {receipt.discountTotal > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>الخصم:</span>
                <span>-{receipt.discountTotal.toFixed(2)} {settings.currency}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800, borderTop: '1px solid #000', paddingTop: '4px', marginTop: '4px' }}>
              <span>الإجمالي المطلوب:</span>
              <span>{receipt.total.toFixed(2)} {settings.currency}</span>
            </div>
          </div>

          {/* Payments */}
          <div style={{ fontSize: '10px', borderTop: '1px dashed #000', paddingTop: '6px', marginBottom: '8px' }}>
            {receipt.payments.map((p, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>الدفع ({p.method}):</span>
                <span>{p.amount.toFixed(2)} {settings.currency}</span>
              </div>
            ))}
            {change > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>الباقي للعميل:</span>
                <span>{change.toFixed(2)} {settings.currency}</span>
              </div>
            )}
          </div>

          {/* Barcode SVG of receipt_no */}
          <div style={{ textAlign: 'center', margin: '10px 0' }}>
            <svg
              viewBox={`0 0 ${width} 40`}
              style={{ width: '85%', height: '38px', display: 'block', margin: '0 auto' }}
              preserveAspectRatio="none"
            >
              {pattern.split('').map((bit, i) =>
                bit === '1' ? <rect key={i} x={i} y={0} width={1} height={40} fill="#000" /> : null
              )}
            </svg>
            <div style={{ fontSize: '9px', letterSpacing: '0.15em', marginTop: '2px', direction: 'ltr' }}>
              {receipt.receiptNo}
            </div>
          </div>

          {/* Policy & Footer */}
          <div style={{ textAlign: 'center', fontSize: '9px', borderTop: '1px dashed #000', paddingTop: '6px', lineHeight: 1.5 }}>
            <div>{settings.return_policy}</div>
            <div style={{ fontWeight: 700, marginTop: '4px' }}>{settings.receipt_footer}</div>
          </div>
        </div>

        {/* Modal Controls (hidden during print) */}
        <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
          <button
            type="button"
            onClick={handlePrint}
            style={{
              padding: '10px 24px',
              background: 'var(--brand)',
              color: 'var(--on-brand)',
              border: 'none',
              fontWeight: 700,
              cursor: 'pointer',
              borderRadius: '2px',
            }}
          >
            🖨 طباعة الفاتورة ({widthMm}mm)
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '10px 20px',
              background: 'var(--surface-2)',
              color: 'var(--text)',
              border: '1px solid var(--line)',
              cursor: 'pointer',
              borderRadius: '2px',
            }}
          >
            إغلاق
          </button>
        </div>
      </div>
    </>
  );
}
