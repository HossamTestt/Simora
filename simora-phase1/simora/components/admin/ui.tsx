import type { ReactNode } from "react";

// ============================================================
// Shared admin UI primitives (911 Systems design language).
// Server-safe: no hooks, no client state.
// ============================================================

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="text-[13px] text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
  bodyClassName = "p-5",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`adm-card min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-bold text-ink">{title}</h2>}
            {subtitle && <p className="text-[12px] text-muted mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "brand";

const TONE: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-700",
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-800",
  danger: "bg-rose-50 text-rose-700",
  info: "bg-blue-50 text-blue-700",
  brand: "bg-[color-mix(in_srgb,var(--brand)_16%,white)] text-[var(--brand-text)]",
};

export function Chip({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`adm-chip ${TONE[tone]}`}>{children}</span>;
}

export function Delta({ value, isAr, suffix }: { value: number | null; isAr: boolean; suffix?: string }) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="text-[12px] text-muted">{isAr ? "لا توجد فترة سابقة للمقارنة" : "No prior period to compare"}</span>;
  }
  const up = value >= 0;
  const pct = `${up ? "+" : "−"}${Math.abs(value).toFixed(Math.abs(value) < 10 ? 1 : 0)}%`;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px]">
      <span
        className={`inline-flex items-center gap-0.5 font-semibold ${up ? "text-emerald-700" : "text-rose-700"}`}
        dir="ltr"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          {up ? <path d="M7 17L17 7M9 7h8v8" /> : <path d="M7 7l10 10M17 9v8H9" />}
        </svg>
        {pct}
      </span>
      {suffix && <span className="text-muted">{suffix}</span>}
    </span>
  );
}

export type KpiTint = "gold" | "mint" | "blue" | "peach";

export function KpiCard({
  label,
  value,
  unit,
  footer,
  icon,
  tint = "gold",
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  footer?: ReactNode;
  icon?: ReactNode;
  tint?: KpiTint;
}) {
  return (
    <div className={`adm-card adm-lift adm-tint-${tint} p-5 min-w-0`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold text-ink/70">{label}</span>
        {icon && (
          <span
            className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center bg-[#0A0A0A] shadow-md shadow-black/10"
            style={{ color: "var(--brand-light)" }}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-4 flex items-baseline gap-1.5 min-w-0">
        <span className="text-[30px] leading-none font-bold tabular-nums tracking-tight truncate text-ink">{value}</span>
        {unit && <span className="text-[13px] font-semibold text-ink/50">{unit}</span>}
      </div>
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, hint }: { icon?: ReactNode; title: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      {icon && (
        <span className="w-11 h-11 rounded-full bg-ivory text-muted flex items-center justify-center mb-3">{icon}</span>
      )}
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      {hint && <p className="text-[12px] text-muted mt-1 max-w-xs">{hint}</p>}
    </div>
  );
}

/** Online order status labels + tones (shared by dashboard widgets). */
export const ORDER_STATUS: Record<string, { ar: string; en: string; tone: Tone }> = {
  new: { ar: "جديد", en: "New", tone: "info" },
  pending_confirmation: { ar: "بانتظار التأكيد", en: "Pending confirmation", tone: "warning" },
  confirmed: { ar: "مؤكد", en: "Confirmed", tone: "info" },
  preparing: { ar: "قيد التجهيز", en: "Preparing", tone: "warning" },
  ready_for_shipping: { ar: "جاهز للشحن", en: "Ready to ship", tone: "brand" },
  shipped: { ar: "تم الشحن", en: "Shipped", tone: "info" },
  delivered: { ar: "تم التسليم", en: "Delivered", tone: "success" },
  cancelled: { ar: "ملغي", en: "Cancelled", tone: "danger" },
  returned: { ar: "مرتجع", en: "Returned", tone: "danger" },
};

export function orderStatusLabel(status: string, isAr: boolean) {
  const s = ORDER_STATUS[status];
  return s ? (isAr ? s.ar : s.en) : status.replace(/_/g, " ");
}

/** EGP formatting with Latin digits (cashier/accounting convention in Egypt). */
export function formatMoney(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** Percentage change, or null when there is no prior value to compare against. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}
