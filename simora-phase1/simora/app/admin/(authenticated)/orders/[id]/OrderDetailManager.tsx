"use client";

import { useState } from "react";
import {
  updateOrderStatus,
  updatePaymentStatus,
  updateDeliveryInfo,
  updateInternalNotes,
} from "../actions";
import { VALID_STATUS_TRANSITIONS } from "@/lib/orders/constants";

interface OrderDetailManagerProps {
  orderId: string;
  initialStatus: string;
  initialPaymentStatus: string;
  initialDeliveryCompany: string;
  initialTrackingNumber: string;
  initialInternalNotes: string;
  paymentProofUrl: string | null;
  isOwner: boolean;
}

const ALL_STATUSES = [
  { value: "new", label: "New (جديد)" },
  { value: "pending_confirmation", label: "Pending Confirmation (قيد التأكيد)" },
  { value: "confirmed", label: "Confirmed (مؤكد)" },
  { value: "preparing", label: "Preparing (قيد التجهيز)" },
  { value: "ready_for_shipping", label: "Ready for Shipping (جاهز للشحن)" },
  { value: "shipped", label: "Shipped (تم الشحن)" },
  { value: "delivered", label: "Delivered (تم التوصيل)" },
  { value: "cancelled", label: "Cancelled (ملغي)" },
  { value: "returned", label: "Returned (مرتجع)" },
];

export default function OrderDetailManager({
  orderId,
  initialStatus,
  initialPaymentStatus,
  initialDeliveryCompany,
  initialTrackingNumber,
  initialInternalNotes,
  paymentProofUrl,
  isOwner,
}: OrderDetailManagerProps) {
  const [status, setStatus] = useState(initialStatus);
  const [paymentStatus, setPaymentStatus] = useState(initialPaymentStatus);
  const [deliveryCompany, setDeliveryCompany] = useState(initialDeliveryCompany);
  const [trackingNumber, setTrackingNumber] = useState(initialTrackingNumber);
  const [notes, setNotes] = useState(initialInternalNotes);

  const [loadingStatus, setLoadingStatus] = useState(false);
  const [loadingPayment, setLoadingPayment] = useState(false);
  const [loadingDelivery, setLoadingDelivery] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const allowedNextStatuses = isOwner
    ? ALL_STATUSES.map((s) => s.value)
    : VALID_STATUS_TRANSITIONS[status] || [];

  async function handleStatusChange(next: string) {
    if (!confirm(`Are you sure you want to change order status to "${next}"?`)) return;
    setLoadingStatus(true);
    setMsg(null);
    try {
      await updateOrderStatus(orderId, next);
      setStatus(next);
      setMsg({ text: `Status updated to ${next}` });
    } catch (err: unknown) {
      setMsg({ text: err instanceof Error ? err.message : "Failed to update status", error: true });
    } finally {
      setLoadingStatus(false);
    }
  }

  async function handlePaymentChange(next: string, reason?: string) {
    setLoadingPayment(true);
    setMsg(null);
    try {
      await updatePaymentStatus(orderId, next, reason);
      setPaymentStatus(next);
      setMsg({ text: `Payment marked as ${next}` });
    } catch (err: unknown) {
      setMsg({ text: err instanceof Error ? err.message : "Failed to update payment", error: true });
    } finally {
      setLoadingPayment(false);
    }
  }

  async function handleSaveDelivery(e: React.FormEvent) {
    e.preventDefault();
    setLoadingDelivery(true);
    setMsg(null);
    try {
      await updateDeliveryInfo(orderId, deliveryCompany, trackingNumber);
      setMsg({ text: "Delivery info saved." });
    } catch (err: unknown) {
      setMsg({ text: err instanceof Error ? err.message : "Failed to save delivery info", error: true });
    } finally {
      setLoadingDelivery(false);
    }
  }

  async function handleSaveNotes(e: React.FormEvent) {
    e.preventDefault();
    setLoadingNotes(true);
    setMsg(null);
    try {
      await updateInternalNotes(orderId, notes);
      setMsg({ text: "Internal notes saved." });
    } catch (err: unknown) {
      setMsg({ text: err instanceof Error ? err.message : "Failed to save notes", error: true });
    } finally {
      setLoadingNotes(false);
    }
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`p-3 text-xs border ${
            msg.error
              ? "bg-rose-50 border-rose-200 text-rose-700"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Status Transitions */}
      <div className="bg-white border border-line p-5">
        <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-3">
          Update Order Status
        </h3>
        <div className="flex flex-wrap gap-2 items-center">
          {ALL_STATUSES.map((st) => {
            const isCurrent = status === st.value;
            const isAllowed = allowedNextStatuses.includes(st.value);

            return (
              <button
                key={st.value}
                onClick={() => handleStatusChange(st.value)}
                disabled={isCurrent || !isAllowed || loadingStatus}
                className={`px-3 py-2 text-xs border font-medium transition-colors ${
                  isCurrent
                    ? "bg-black text-white border-black"
                    : isAllowed
                    ? "bg-white border-line hover:border-black text-stone-800"
                    : "bg-stone-50 border-stone-200 text-stone-400 opacity-40 cursor-not-allowed"
                }`}
              >
                {st.label} {isCurrent && "✓"}
              </button>
            );
          })}
        </div>
        {!isOwner && allowedNextStatuses.length === 0 && (
          <p className="text-[11px] text-muted mt-2">
            This order has reached a terminal status ({status}). Transitions are locked.
          </p>
        )}
      </div>

      {/* Payment Verification & Status */}
      <div className="bg-white border border-line p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs uppercase tracking-wider font-semibold text-muted">
            Payment Verification
          </h3>
          <span className="text-xs font-mono font-bold uppercase px-2 py-0.5 border border-line bg-sand/30">
            Current: {paymentStatus}
          </span>
        </div>

        {paymentProofUrl ? (
          <div className="space-y-4 mb-4">
            <div className="text-xs text-stone-600 font-medium">Customer Uploaded Receipt:</div>
            <div className="border border-line p-2 bg-sand/10 max-w-sm rounded">
              <a href={paymentProofUrl} target="_blank" rel="noreferrer" title="Click to view full size">
                <img
                  src={paymentProofUrl}
                  alt="Payment receipt proof"
                  className="max-h-64 object-contain mx-auto hover:opacity-95 cursor-zoom-in"
                />
              </a>
              <div className="text-[10px] text-center text-muted mt-2">
                Click image to view high-resolution proof in new tab
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => handlePaymentChange("paid", "Payment proof verified by staff")}
                disabled={loadingPayment || paymentStatus === "paid"}
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-medium tracking-wider uppercase hover:bg-emerald-800 disabled:opacity-50"
              >
                Verify & Mark Paid
              </button>
              <button
                onClick={() => handlePaymentChange("unpaid", "Payment proof rejected")}
                disabled={loadingPayment || paymentStatus === "unpaid"}
                className="px-4 py-2 border border-rose-300 text-rose-700 text-xs font-medium tracking-wider uppercase hover:bg-rose-50 disabled:opacity-50"
              >
                Reject Proof
              </button>
            </div>
          </div>
        ) : (
          <div className="text-xs text-muted mb-4">
            No screenshot proof attached. Manual verification can be marked below:
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
          {["unpaid", "pending_verification", "paid", "refunded"].map((ps) => (
            <button
              key={ps}
              onClick={() => handlePaymentChange(ps)}
              disabled={loadingPayment || paymentStatus === ps}
              className={`px-3 py-1.5 text-xs border font-medium ${
                paymentStatus === ps
                  ? "bg-black text-white border-black"
                  : "border-line hover:border-black text-stone-700"
              }`}
            >
              Mark {ps.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Courier & Tracking */}
      <form onSubmit={handleSaveDelivery} className="bg-white border border-line p-5">
        <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-3">
          Courier & Tracking Information
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-3">
          <div>
            <label className="block text-[11px] text-muted mb-1">Delivery Company</label>
            <input
              type="text"
              value={deliveryCompany}
              onChange={(e) => setDeliveryCompany(e.target.value)}
              placeholder="e.g. Bosta, Aramex, Mylerz"
              className="w-full h-9 px-3 border border-line text-xs focus:outline-none focus:border-black"
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted mb-1">Tracking Number</label>
            <input
              type="text"
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="e.g. BST-982348"
              className="w-full h-9 px-3 border border-line text-xs focus:outline-none focus:border-black font-mono"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={loadingDelivery}
          className="px-4 py-2 bg-black text-white text-xs tracking-wider uppercase font-medium hover:bg-gold transition-colors disabled:opacity-50"
        >
          {loadingDelivery ? "Saving..." : "Save Delivery Info"}
        </button>
      </form>

      {/* Internal Staff Notes */}
      <form onSubmit={handleSaveNotes} className="bg-white border border-line p-5">
        <h3 className="text-xs uppercase tracking-wider font-semibold text-muted mb-3">
          Internal Staff Notes (Not visible to customer)
        </h3>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Customer requested evening delivery; confirmed size over WhatsApp..."
          className="w-full p-3 border border-line text-xs focus:outline-none focus:border-black mb-3"
        />
        <button
          type="submit"
          disabled={loadingNotes}
          className="px-4 py-2 border border-line text-xs tracking-wider uppercase font-medium hover:bg-black hover:text-white transition-colors disabled:opacity-50"
        >
          {loadingNotes ? "Saving..." : "Save Notes"}
        </button>
      </form>
    </div>
  );
}

