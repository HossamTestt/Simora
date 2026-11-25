import Dexie, { type Table } from 'dexie';
import type {
  Product,
  Variant,
  Sale,
  SalePayment,
  Shift,
  CashierSession,
  SyncQueueItem,
} from '../../types/pos';

// ----------------------------------------------------------------
// Stored record shapes (may differ from API shapes with extra fields)
// ----------------------------------------------------------------

export interface StoredProduct extends Product {
  updated_at: string;
}

export interface StoredVariant extends Variant {
  updated_at: string;
}

export interface StoredSale extends Omit<Sale, 'items' | 'payments'> {
  synced_at: string | null;
}

export interface StoredSaleItem {
  id: string;
  sale_id: string;
  variant_id: string;
  qty: number;
  unit_price: number;
  discount: number;
}

export interface StoredSalePayment extends SalePayment {
  id: string;
  sale_id: string;
}

export interface StoredShift extends Shift {
  // no extra fields needed
}

export interface StoredOutboxItem extends SyncQueueItem {
  // inherited
}

export interface StoredCashierSession extends CashierSession {
  // inherited
}

// ----------------------------------------------------------------
// Dexie DB class
// ----------------------------------------------------------------

class SimoraDB extends Dexie {
  catalog_products!: Table<StoredProduct>;
  catalog_variants!: Table<StoredVariant>;
  sales!: Table<StoredSale>;
  sale_items!: Table<StoredSaleItem>;
  sale_payments!: Table<StoredSalePayment>;
  shifts!: Table<StoredShift>;
  outbox!: Table<StoredOutboxItem>;
  cashier_sessions!: Table<StoredCashierSession>;

  constructor() {
    super('simora_pos');

    this.version(1).stores({
      // Primary key first, then indexed fields
      catalog_products: 'id, name_ar, name_en, price, sale_price, updated_at',
      catalog_variants: 'id, product_id, sku, barcode, size, color, stock, updated_at',
      sales: 'id, receipt_no, shift_id, status, created_at_client, synced_at',
      sale_items: 'id, sale_id, variant_id',
      sale_payments: 'id, sale_id, method',
      shifts: 'id, device_id, status',
      outbox: 'id, operation, attempts, created_at',
      cashier_sessions: 'user_id, device_id, pin_hash',
    });

    // Request persistent storage on DB open to prevent eviction
    this.on('ready', async () => {
      if (navigator.storage && navigator.storage.persist) {
        const persisted = await navigator.storage.persist();
        if (!persisted) {
          console.warn('[SimoraDB] Persistent storage not granted by browser.');
        }
      }
    });
  }
}

export const db = new SimoraDB();
export default db;
