// ============================================================
// SIMORA POS — TypeScript Interfaces
// ============================================================

export interface Product {
  id: string;
  name_ar: string;
  name_en: string;
  price: number;
  sale_price: number | null;
  category_name?: string;
  is_active?: boolean;
}

export interface Variant {
  id: string;
  product_id: string;
  sku: string;
  barcode: string | null;
  size: string | null;
  color: string | null;
  stock: number;
  name_snapshot: string;
  unit_cost?: number;
}

export interface CartItem {
  variant: Variant;
  qty: number;
  unit_price: number;
  discount: number;
}

export interface Cart {
  items: CartItem[];
  discount_total: number;
  subtotal: number;
  total: number;
}

export type PaymentMethod =
  | 'cash'
  | 'card'
  | 'instapay'
  | 'vodafone_cash'
  | 'store_credit';

export interface SalePayment {
  id?: string;
  method: PaymentMethod;
  amount: number;
  reference?: string;
}

export type SaleStatus = 'pending' | 'completed' | 'voided' | 'refunded';

export interface SaleItemSnapshot {
  id: string;
  variant_id: string;
  movement_id: string;
  name_snapshot: string;
  sku: string;
  barcode: string | null;
  qty: number;
  unit_price: number;
  unit_cost: number;
  discount: number;
}

export interface Sale {
  id: string;
  receipt_no: string;
  device_id: string;
  shift_id: string;
  cashier_id: string;
  customer_id?: string | null;
  subtotal: number;
  discount_total: number;
  items: CartItem[];
  payments: SalePayment[];
  total: number;
  status: SaleStatus;
  notes?: string;
  created_at_client: string; // ISO 8601
}

export interface Shift {
  id: string;
  device_id: string;
  cashier_id: string;
  cashier_name?: string;
  opening_cash: number;
  counted_cash?: number;
  expected_cash?: number;
  cash_sales_total?: number;
  cash_refunds_total?: number;
  card_total?: number;
  handover_to?: string;
  handover_notes?: string;
  status: 'open' | 'closed';
  opened_at: string; // ISO 8601
  closed_at?: string;
}

export interface CashierSession {
  user_id: string;
  full_name: string;
  role: string;
  pin_hash: string;
  permissions?: Record<string, boolean>;
  device_id: string;
  device_prefix: string;
  shift_id: string | null;
}

export type SyncOperationType =
  | 'shift_open'
  | 'shift_close'
  | 'sale'
  | 'return'
  | 'cash_movement';

export interface SyncQueueItem {
  id: string;
  type: SyncOperationType;
  payload: Record<string, unknown>;
  created_at: string; // ISO 8601
  attempts: number;
  next_retry_at?: string;
  last_error?: string;
  /** Set when the item was rejected permanently (dead-letter). It stays in the outbox, is never
   *  retried automatically, and can be exported or requeued from the sync queue modal. */
  dead_at?: string;
}

export interface SyncItemResult {
  id: string;
  status: 'inserted' | 'duplicate' | 'error';
  anomalies?: Array<Record<string, unknown>>;
  error?: string;
}

export interface BrandSettings {
  brand_name: string;
  currency: string;
  receipt_header: string;
  receipt_footer: string;
  return_policy: string;
  paper_width: 58 | 80;
  /** Per-tenant white-label colours from the `brand_theme` setting (validated #RRGGBB). */
  theme?: { primary?: string; primaryLight?: string; accent?: string };
}
