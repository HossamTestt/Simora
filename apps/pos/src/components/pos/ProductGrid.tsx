import type { Variant } from '../../types/pos';
import type { ProductGroup } from '../../lib/catalogView';
import { variantChipLabel } from '../../lib/catalogView';
import { formatMoney } from '../../lib/format';

interface ProductGridProps {
  groups: ProductGroup[];
  lang: 'ar' | 'en';
  currency: string;
  onAdd: (variant: Variant, price: number) => void;
}

export function ProductGrid({ groups, lang, currency, onAdd }: ProductGridProps) {
  const isAr = lang === 'ar';

  if (groups.length === 0) {
    return (
      <div style={{ textAlign: 'center', color: 'var(--faint)', padding: '56px 0', fontSize: '0.95rem' }}>
        {isAr ? 'مفيش منتجات مطابقة. جرّب اسم تاني أو امسح الباركود.' : 'No matching products. Try another name or scan a barcode.'}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(196px, 1fr))',
        gap: '12px',
        alignContent: 'start',
      }}
    >
      {groups.map((g) => {
        const single = g.variants.length === 1 ? g.variants[0] : null;
        const lowStock = g.totalStock > 0 && g.totalStock <= 3;
        return (
          <div
            key={g.productId}
            className="pos-card"
            role={single ? 'button' : undefined}
            tabIndex={single ? 0 : undefined}
            onClick={single ? () => onAdd(single, g.price) : undefined}
            onKeyDown={single ? (e) => { if (e.key === 'Enter') onAdd(single, g.price); } : undefined}
            style={{
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              cursor: single ? 'pointer' : 'default',
              direction: isAr ? 'rtl' : 'ltr',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.98rem', lineHeight: 1.35, }}>{g.name}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
              <span className="num" style={{ color: 'var(--brand-text)', fontWeight: 800, fontSize: '1.12rem' }}>
                {formatMoney(g.price, lang, currency)}
                {g.compareAt != null && (
                  <span style={{ color: 'var(--faint)', textDecoration: 'line-through', fontSize: '0.78rem', fontWeight: 400, marginInlineStart: '6px' }}>
                    {g.compareAt.toLocaleString('en-US')}
                  </span>
                )}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  color: g.totalStock === 0 ? 'var(--bad)' : lowStock ? 'var(--warn)' : 'var(--muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                {g.totalStock === 0
                  ? isAr ? 'نفد' : 'Out'
                  : isAr ? `${g.totalStock} قطعة` : `${g.totalStock} pcs`}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {g.variants.map((v) => {
                const out = v.stock <= 0;
                const low = !out && v.stock <= 2;
                return (
                  <button
                    key={v.id}
                    type="button"
                    className="pos-chip num"
                    title={`${v.sku}${v.color ? ' · ' + v.color : ''} — ${isAr ? 'المتاح' : 'stock'}: ${v.stock}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdd(v, g.price);
                    }}
                    style={{
                      minWidth: '40px',
                      height: '34px',
                      padding: '0 10px',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      opacity: out ? 0.4 : 1,
                    }}
                  >
                    <bdi>{variantChipLabel(v, g.multiColor)}</bdi>
                    {low && (
                      <span style={{ color: 'var(--bad)', fontSize: '0.7rem', marginInlineStart: '5px' }}>{v.stock}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default ProductGrid;
