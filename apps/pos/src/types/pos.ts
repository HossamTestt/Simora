// ============================================================
// SIMORA POS — TypeScript Interfaces
// ============================================================

export interface Product {
  id: string;
  name_ar: string;
  name_en: string;
  price: number;
  sale_price: number | null;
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
  method: PaymentMethod;
  amount: number;
  reference?: string;
}

export type SaleStatus = 'pending' | 'completed' | 'voided' | 'refunded';

export interface Sale {
  id: string;
  receipt_no: string;
  device_id: string;
  shift_id: string;
  cashier_id: string;
  items: CartItem[];
  payments: SalePayment[];
  total: number;
  status: SaleStatus;
  created_at_client: string; // ISO 8601
}

export interface Shift {
  id: string;
  device_id: string;
  cashier_id: string;
  opening_cash: number;
  status: 'open' | 'closed';
  opened_at: string; // ISO 8601
}

export interface CashierSession {
  user_id: string;
  full_name: string;
  role: string;
  pin_hash: string;
  device_id: string;
  shift_id: string | null;
}

export interface SyncQueueItem {
  id: string;
  operation: 'insert' | 'update' | 'delete';
  payload: Record<string, unknown>;
  created_at: string; // ISO 8601
  attempts: number;
  last_error?: string;
}
