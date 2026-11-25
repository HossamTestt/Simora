import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getPublicSettings } from "@/lib/settings";
import PrintButton from "./PrintButton";

export default async function InvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const s = await getPublicSettings();
  const supabase = await createClient();

  const { data: order } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .single();

  if (!order) notFound();

  const { data: items } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", id);

  return (
    <div className="max-w-4xl mx-auto bg-white p-6 sm:p-12 border border-line print:border-0 print:p-0">
      {/* Print Action Bar */}
      <div className="print:hidden flex items-center justify-between pb-8 mb-8 border-b border-line">
        <span className="text-xs text-muted">Previewing Printable Customer Receipt</span>
        <PrintButton />
      </div>

      {/* Invoice Header */}
      <div className="flex justify-between items-start pb-8 border-b border-line">
        <div>
          <h1 className="font-display text-3xl tracking-[0.25em] font-medium">{s.brand}</h1>
          <p className="text-xs text-muted mt-1 uppercase tracking-wider">Premium Fashion Studio</p>
          <p className="text-xs text-muted mt-0.5">Cairo, Egypt</p>
        </div>
        <div className="text-end">
          <div className="text-sm font-bold uppercase tracking-wider text-black">INVOICE</div>
          <div className="font-mono text-base font-semibold text-stone-900 mt-1">
            #{order.order_number}
          </div>
          <div className="text-xs text-muted mt-1">
            Date: {new Date(order.created_at).toLocaleDateString("en-EG", { year: "numeric", month: "short", day: "numeric" })}
          </div>
          <div className="text-xs text-muted">
            Status: <span className="uppercase font-semibold text-black">{order.status}</span>
          </div>
        </div>
      </div>

      {/* Customer & Billing Info */}
      <div className="grid grid-cols-2 gap-8 py-8 border-b border-line text-xs">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted font-bold mb-2">
            Delivered To
          </div>
          <div className="font-semibold text-sm text-black mb-1">{order.customer_name}</div>
          <div className="text-stone-700 leading-relaxed">
            {order.address}
            <br />
            {order.city}, {order.governorate}
          </div>
          <div className="font-mono text-stone-700 mt-1">Phone: {order.phone}</div>
          {order.alt_phone && (
            <div className="font-mono text-stone-500">Alt Phone: {order.alt_phone}</div>
          )}
        </div>

        <div className="text-end">
          <div className="text-[11px] uppercase tracking-wider text-muted font-bold mb-2">
            Payment Summary
          </div>
          <div className="text-stone-800">
            Method:{" "}
            <span className="font-semibold uppercase">
              {order.payment_method.replace("_", " ")}
            </span>
          </div>
          <div className="text-stone-800 mt-1">
            Payment Status:{" "}
            <span
              className={`font-semibold uppercase ${
                order.payment_status === "paid" ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {order.payment_status}
            </span>
          </div>
          {order.delivery_company && (
            <div className="text-stone-700 mt-1">
              Courier: {order.delivery_company} ({order.tracking_number || "Pending #"})
            </div>
          )}
        </div>
      </div>

      {/* Itemized Table */}
      <table className="w-full text-xs py-6 my-6 border-b border-line">
        <thead>
          <tr className="border-b border-line text-muted uppercase tracking-wider text-[10px]">
            <th className="py-3 text-start font-semibold">Item Description</th>
            <th className="py-3 text-center font-semibold">Size / Color</th>
            <th className="py-3 text-center font-semibold">Qty</th>
            <th className="py-3 text-end font-semibold">Unit Price</th>
            <th className="py-3 text-end font-semibold">Line Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {(items || []).map((it) => (
            <tr key={it.id}>
              <td className="py-3.5 font-medium text-black">{it.name_snapshot}</td>
              <td className="py-3.5 text-center text-muted">
                {[it.size, it.color].filter(Boolean).join(" / ") || "Standard"}
              </td>
              <td className="py-3.5 text-center font-mono">{it.quantity}</td>
              <td className="py-3.5 text-end font-mono">
                {Number(it.unit_price).toLocaleString()} EGP
              </td>
              <td className="py-3.5 text-end font-semibold font-mono">
                {(Number(it.unit_price) * it.quantity).toLocaleString()} EGP
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals Calculation */}
      <div className="flex justify-end pt-2">
        <div className="w-64 space-y-2 text-xs">
          <div className="flex justify-between text-stone-600">
            <span>Subtotal</span>
            <span className="font-mono">{Number(order.subtotal).toLocaleString()} EGP</span>
          </div>
          {Number(order.discount) > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Promotional Discount</span>
              <span className="font-mono">- {Number(order.discount).toLocaleString()} EGP</span>
            </div>
          )}
          <div className="flex justify-between text-stone-600">
            <span>Shipping</span>
            <span className="font-mono">{Number(order.shipping_fee).toLocaleString()} EGP</span>
          </div>
          <div className="flex justify-between text-base font-bold text-black pt-3 border-t-2 border-black">
            <span>Total Due</span>
            <span className="font-mono">{Number(order.total).toLocaleString()} EGP</span>
          </div>
        </div>
      </div>

      {/* Footer Notes */}
      <div className="mt-16 pt-8 border-t border-line text-center text-xs text-muted leading-relaxed">
        <p className="font-medium text-black mb-1">Thank you for your order with {s.brand}!</p>
        <p>
          For exchanges or returns within 14 days, please retain this invoice and contact customer support.
        </p>
      </div>
    </div>
  );
}

