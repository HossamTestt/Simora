import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import { getPaymentProofSignedUrl } from "../actions";
import OrderDetailManager from "./OrderDetailManager";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireStaff();
  const { id } = await params;
  const supabase = await createClient();

  // Fetch order
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .single();

  if (orderError || !order) {
    notFound();
  }

  // Fetch items
  const { data: items } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", id);

  // Fetch order events (audit trail)
  const { data: events } = await supabase
    .from("order_events")
    .select("*")
    .eq("order_id", id)
    .order("created_at", { ascending: false });

  // Get payment proof URL if present
  let paymentProofUrl: string | null = null;
  if (order.payment_screenshot_path) {
    paymentProofUrl = await getPaymentProofSignedUrl(order.payment_screenshot_path);
  }

  const isOwner = session.profile.role === "owner";

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/orders"
            className="p-2 border border-line hover:bg-sand/30 text-stone-600 transition-colors"
            title="Back to Orders List"
          >
            ←
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-display tracking-wider">
                Order #{order.order_number}
              </h1>
              <span className="text-xs px-2.5 py-0.5 border border-line bg-sand/30 font-semibold uppercase">
                {order.status.replace("_", " ")}
              </span>
            </div>
            <div className="text-xs text-muted mt-1">
              Placed on {new Date(order.created_at).toLocaleString("en-EG")}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={`/admin/orders/${id}/invoice`}
            target="_blank"
            className="h-10 px-4 border border-line bg-white hover:bg-black hover:text-white text-xs tracking-wider uppercase font-medium flex items-center gap-2 transition-colors"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            <span>Print Invoice</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Items & Customer Info */}
        <div className="lg:col-span-2 space-y-6">
          {/* Order Items */}
          <div className="bg-white border border-line">
            <div className="p-4 border-b border-line flex items-center justify-between">
              <h2 className="text-xs uppercase tracking-wider font-semibold text-muted">
                Order Items ({items?.length || 0})
              </h2>
            </div>
            <div className="divide-y divide-line">
              {(items || []).map((item) => (
                <div key={item.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-sm text-black">{item.name_snapshot}</div>
                    <div className="text-xs text-muted mt-0.5 flex items-center gap-2">
                      {item.size && <span>Size: {item.size}</span>}
                      {item.size && item.color && <span>•</span>}
                      {item.color && <span>Color: {item.color}</span>}
                    </div>
                    <div className="text-[11px] text-stone-500 mt-1">
                      Qty: {item.quantity} × {Number(item.unit_price).toLocaleString()} EGP
                    </div>
                  </div>
                  <div className="text-end font-semibold text-sm">
                    {(Number(item.unit_price) * item.quantity).toLocaleString()} EGP
                  </div>
                </div>
              ))}
            </div>

            {/* Financial Totals */}
            <div className="p-4 bg-sand/10 border-t border-line space-y-2 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>{Number(order.subtotal).toLocaleString()} EGP</span>
              </div>
              {Number(order.discount) > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Discount</span>
                  <span>- {Number(order.discount).toLocaleString()} EGP</span>
                </div>
              )}
              <div className="flex justify-between text-stone-600">
                <span>Shipping Fee</span>
                <span>{Number(order.shipping_fee).toLocaleString()} EGP</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-black pt-2 border-t border-line">
                <span>Total Amount</span>
                <span>{Number(order.total).toLocaleString()} EGP</span>
              </div>
            </div>
          </div>

          {/* Customer & Shipping Details */}
          <div className="bg-white border border-line p-5">
            <h2 className="text-xs uppercase tracking-wider font-semibold text-muted mb-4">
              Customer & Delivery Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-[11px] text-muted block mb-0.5">Customer Name</span>
                <span className="font-semibold text-stone-900">{order.customer_name}</span>
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">Phone Number</span>
                <span className="font-mono text-stone-900 font-semibold">{order.phone}</span>
                {order.alt_phone && (
                  <span className="text-[11px] text-muted block font-mono">
                    Alt: {order.alt_phone}
                  </span>
                )}
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">Governorate & City</span>
                <span className="text-stone-900">
                  {order.governorate} — {order.city}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">Full Street Address</span>
                <span className="text-stone-900 leading-relaxed">{order.address}</span>
              </div>
              {order.notes && (
                <div className="sm:col-span-2 pt-2 border-t border-line">
                  <span className="text-[11px] text-muted block mb-0.5">Customer Notes</span>
                  <p className="p-2 bg-sand/20 border border-line text-stone-800 italic">
                    &ldquo;{order.notes}&rdquo;
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Audit Trail */}
          <div className="bg-white border border-line p-5">
            <h2 className="text-xs uppercase tracking-wider font-semibold text-muted mb-4">
              Audit Trail (Order Events)
            </h2>
            {events && events.length > 0 ? (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div key={ev.id} className="text-xs pb-3 border-b border-line last:border-0 last:pb-0">
                    <div className="flex items-center justify-between text-muted text-[11px]">
                      <span className="font-mono font-medium text-black uppercase">{ev.event}</span>
                      <span>{new Date(ev.created_at).toLocaleString("en-EG")}</span>
                    </div>
                    {ev.meta && (
                      <pre className="text-[10px] text-stone-600 bg-sand/10 p-2 mt-1 rounded overflow-x-auto font-mono">
                        {JSON.stringify(ev.meta, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted">No historical audit events logged yet.</p>
            )}
          </div>
        </div>

        {/* Right Column: Order Management Panel */}
        <div className="space-y-6">
          <OrderDetailManager
            orderId={order.id}
            initialStatus={order.status}
            initialPaymentStatus={order.payment_status}
            initialDeliveryCompany={order.delivery_company || ""}
            initialTrackingNumber={order.tracking_number || ""}
            initialInternalNotes={order.internal_notes || ""}
            paymentProofUrl={paymentProofUrl}
            isOwner={isOwner}
          />
        </div>
      </div>
    </div>
  );
}

