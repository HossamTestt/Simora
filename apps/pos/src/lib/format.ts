import type { POSLang } from './i18n';

/** Money for the cashier: thousands separators, no decimals unless needed, local currency label. */
export function formatMoney(amount: number, lang: POSLang, currency = 'EGP'): string {
  const hasFraction = Math.round(amount * 100) % 100 !== 0;
  const n = amount.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const label = currency === 'EGP' && lang === 'ar' ? 'ج.م' : currency;
  return `${n} ${label}`;
}

/** "2:14" style elapsed time since an ISO timestamp. */
export function formatElapsed(fromIso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 60000));
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
}

/**
 * Turns a raw sync / network error into a short message a cashier can act on.
 * The raw text is kept for the tooltip and the sync-queue diagnostics, never shown as the headline.
 */
export function friendlySyncError(raw: string, lang: POSLang): string {
  const r = raw.toLowerCase();
  const ar = lang === 'ar';
  if (r.includes('failed to fetch') || r.includes('networkerror') || r.includes('network request failed') || r.includes('load failed')) {
    return ar
      ? 'مفيش اتصال بالسيرفر دلوقتي. البيع شغال عادي أوفلاين وهنزامن تلقائياً.'
      : 'Server unreachable. Selling continues offline and will sync automatically.';
  }
  if (r === 'auth_required' || r.includes('jwt') || r.includes('not authenticated')) {
    return ar ? 'محتاج تسجيل دخول المزامنة من الزرار اللي فوق.' : 'Sync sign-in needed (button at the top).';
  }
  if (r.includes('forbidden') || r.includes('permission denied')) {
    return ar ? 'الحساب ده مالوش صلاحية على الفرع ده.' : 'This account has no access to this branch.';
  }
  if (r.includes('license') || r.includes('licence')) {
    return ar ? 'ترخيص الجهاز محتاج مراجعة من صاحب الفرع.' : 'Device license needs attention from the branch owner.';
  }
  return ar ? 'حصلت مشكلة في المزامنة. البيانات محفوظة على الجهاز.' : 'Sync problem. Your data is safe on this device.';
}
