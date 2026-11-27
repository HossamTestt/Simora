import db from '../db/schema';
import type { CartItem, SalePayment, Shift } from '../../types/pos';
import { nextReceiptNumber, nextReturnNumber } from '../receipt';

export interface RecordSaleInput {
  device_id: string;
  device_prefix: string;
  shift_id: string;
  cashier_id: string;
  customer_id?: string | null;
  items: CartItem[];
  payments: SalePayment[];
  subtotal: number;
  discount_total: number;
  total: number;
  notes?: string;
}

export async function recordSaleOffline(input: RecordSaleInput) {
  const saleId = crypto.randomUUID();
  const receiptNo = await nextReceiptNumber(input.device_prefix);
  const nowIso = new Date().toISOString();

  const preparedItems = input.items.map((item) => ({
    id: crypto.randomUUID(),
    movement_id: crypto.randomUUID(),
    sale_id: saleId,
    variant_id: item.variant.id,
    name_snapshot: item.variant.name_snapshot,
    sku: item.variant.sku,
    barcode: item.variant.barcode,
    qty: item.qty,
    unit_price: item.unit_price,
    unit_cost: item.variant.unit_cost ?? 0,
    discount: item.discount,
  }));

  const preparedPayments = input.payments.map((p) => ({
    id: p.id ?? crypto.randomUUID(),
    sale_id: saleId,
    method: p.method,
    amount: p.amount,
    reference: p.reference,
  }));

  const payload = {
    id: saleId,
    receipt_no: receiptNo,
    device_id: input.device_id,
    shift_id: input.shift_id,
    cashier_id: input.cashier_id,
    customer_id: input.customer_id ?? null,
    subtotal: input.subtotal,
    discount_total: input.discount_total,
    total: input.total,
    status: 'completed',
    notes: input.notes ?? '',
    created_at_client: nowIso,
    items: preparedItems,
    payments: preparedPayments,
  };

  await db.transaction(
    'rw',
    [db.sales, db.sale_items, db.sale_payments, db.stock_movements, db.catalog_variants, db.outbox],
    async () => {
      await db.sales.add({
        id: saleId,
        receipt_no: receiptNo,
        device_id: input.device_id,
        shift_id: input.shift_id,
        cashier_id: input.cashier_id,
        customer_id: input.customer_id ?? null,
        subtotal: input.subtotal,
        discount_total: input.discount_total,
        total: input.total,
        status: 'completed',
        notes: input.notes,
        created_at_client: nowIso,
        synced_at: null,
      });

      await db.sale_items.bulkAdd(preparedItems);
      await db.sale_payments.bulkAdd(preparedPayments);

      // Append-only ledger movement & local stock update (negative stock allowed per policy)
      for (const item of preparedItems) {
        await db.stock_movements.add({
          id: item.movement_id,
          variant_id: item.variant_id,
          qty_delta: -item.qty,
          reason: 'sale',
          ref_id: receiptNo,
          device_id: input.device_id,
          created_by: input.cashier_id,
          created_at_client: nowIso,
          synced_at: null,
        });

        const variant = await db.catalog_variants.get(item.variant_id);
        if (variant) {
          await db.catalog_variants.update(item.variant_id, {
            stock: variant.stock - item.qty,
          });
        }
      }

      await db.outbox.add({
        id: crypto.randomUUID(),
        type: 'sale',
        payload,
        created_at: nowIso,
        attempts: 0,
      });
    }
  );

  return { saleId, receiptNo, createdAt: nowIso };
}

export async function recordShiftOpenOffline(shift: Shift) {
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.shifts, db.outbox], async () => {
    await db.shifts.put({ ...shift, synced_at: null });
    await db.outbox.add({
      id: crypto.randomUUID(),
      type: 'shift_open',
      payload: {
        id: shift.id,
        device_id: shift.device_id,
        cashier_id: shift.cashier_id,
        cashier_name: shift.cashier_name ?? '',
        opening_cash: shift.opening_cash,
        opened_at: shift.opened_at,
      },
      created_at: nowIso,
      attempts: 0,
    });
  });
}

export async function recordShiftCloseOffline(params: {
  id: string;
  closed_by: string;
  counted_cash: number;
  expected_cash: number;
  cash_sales_total?: number;
  cash_refunds_total?: number;
  card_total?: number;
  handover_to?: string;
  handover_notes?: string;
  notes?: string;
}) {
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.shifts, db.outbox], async () => {
    await db.shifts.update(params.id, {
      status: 'closed',
      counted_cash: params.counted_cash,
      expected_cash: params.expected_cash,
      cash_sales_total: params.cash_sales_total ?? 0,
      cash_refunds_total: params.cash_refunds_total ?? 0,
      card_total: params.card_total ?? 0,
      handover_to: params.handover_to ?? '',
      handover_notes: params.handover_notes ?? '',
      closed_at: nowIso,
    });

    await db.outbox.add({
      id: crypto.randomUUID(),
      type: 'shift_close',
      payload: {
        id: params.id,
        closed_by: params.closed_by,
        counted_cash: params.counted_cash,
        expected_cash: params.expected_cash,
        cash_sales_total: params.cash_sales_total ?? 0,
        cash_refunds_total: params.cash_refunds_total ?? 0,
        card_total: params.card_total ?? 0,
        handover_to: params.handover_to ?? '',
        handover_notes: params.handover_notes ?? '',
        notes: params.handover_notes ?? params.notes ?? '',
        closed_at: nowIso,
      },
      created_at: nowIso,
      attempts: 0,
    });
  });
}

export async function recordReturnOffline(params: {
  device_id: string;
  device_prefix: string;
  cashier_id: string;
  sale_id: string | null;
  refund_method: 'cash' | 'store_credit';
  items: Array<{
    variant_id: string;
    qty: number;
    refund_unit_price: number;
  }>;
}) {
  const returnId = crypto.randomUUID();
  const returnNo = await nextReturnNumber(params.device_prefix);
  const nowIso = new Date().toISOString();
  const refundTotal = params.items.reduce((sum, i) => sum + i.qty * i.refund_unit_price, 0);

  const preparedItems = params.items.map((item) => ({
    id: crypto.randomUUID(),
    movement_id: crypto.randomUUID(),
    variant_id: item.variant_id,
    qty: item.qty,
    refund_unit_price: item.refund_unit_price,
  }));

  await db.transaction(
    'rw',
    [db.stock_movements, db.catalog_variants, db.outbox],
    async () => {
      for (const item of preparedItems) {
        await db.stock_movements.add({
          id: item.movement_id,
          variant_id: item.variant_id,
          qty_delta: item.qty,
          reason: 'return',
          ref_id: returnNo,
          device_id: params.device_id,
          created_by: params.cashier_id,
          created_at_client: nowIso,
          synced_at: null,
        });

        const variant = await db.catalog_variants.get(item.variant_id);
        if (variant) {
          await db.catalog_variants.update(item.variant_id, {
            stock: variant.stock + item.qty,
          });
        }
      }

      await db.outbox.add({
        id: crypto.randomUUID(),
        type: 'return',
        payload: {
          id: returnId,
          return_no: returnNo,
          sale_id: params.sale_id,
          device_id: params.device_id,
          cashier_id: params.cashier_id,
          refund_total: refundTotal,
          refund_method: params.refund_method,
          created_at_client: nowIso,
          items: preparedItems,
        },
        created_at: nowIso,
        attempts: 0,
      });
    }
  );

  return { returnId, returnNo, refundTotal };
}
