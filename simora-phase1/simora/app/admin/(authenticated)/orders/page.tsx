import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";

interface OrdersPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    pm?: string;
    ps?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}

const STATUS_LABELS: Record<string, { label: string; bg: string; text: string }> = {
  new: { label: "New", bg: "bg-blue-50 border-blue-200", text: "text-blue-700" },
  pending_confirmation: { label: "Pending Confirmation", bg: "bg-amber-50 border-amber-200", text: "text-amber-700" },
  confirmed: { label: "Confirmed", bg: "bg-indigo-50 border-indigo-200", text: "text-indigo-700" },
  preparing: { label: "Preparing", bg: "bg-purple-50 border-purple-200", text: "text-purple-700" },
  ready_for_shipping: { label: "Ready to Ship", bg: "bg-cyan-50 border-cyan-200", text: "text-cyan-700" },
  shipped: { label: "Shipped", bg: "bg-sky-50 border-sky-200", text: "text-sky-700" },
  delivered: { label: "Delivered", bg: "bg-emerald-50 border-emerald-200", text: "text-emerald-700" },
  cancelled: { label: "Cancelled", bg: "bg-rose-50 border-rose-200", text: "text-rose-700" },
  returned: { label: "Returned", bg: "bg-orange-50 border-orange-200", text: "text-orange-700" },
};

const PAYMENT_STATUS_LABELS: Record<string, { label: string; bg: string; text: string }> = {
  unpaid: { label: "Unpaid", bg: "bg-stone-100 border-stone-200", text: "text-stone-700" },
  pending_verification: { label: "Verify Proof", bg: "bg-amber-100 border-amber-300", text: "text-amber-800" },
  paid: { label: "Paid", bg: "bg-emerald-100 border-emerald-300", text: "text-emerald-800" },
  refunded: { label: "Refunded", bg: "bg-rose-100 border-rose-300", text: "text-rose-800" },
};

export default async function AdminOrdersPage({ searchParams }: OrdersPageProps) {
  await requireStaff();
  const params = await searchParams;
  const q = params.q?.trim() || "";
  const status = params.status || "all";
  const pm = params.pm || "all";
  const ps = params.ps || "all";
  const from = params.from || "";
  const to = params.to || "";
  const page = Math.max(1, parseInt(params.page || "1", 10));
  const pageSize = 20;

  const supabase = await createClient();

  let query = supabase
    .from("orders")
    .select("id, order_number, created_at, customer_name, phone, governorate, city, total, status, payment_method, payment_status", {
      count: "exact",
    })
    .order("created_at", { ascending: false });

  if (q) {
    if (!isNaN(Number(q))) {
      query = query.or(`order_number.eq.${q},phone.ilike.%${q}%,customer_name.ilike.%${q}%`);
    } else {
      query = query.or(`phone.ilike.%${q}%,customer_name.ilike.%${q}%`);
    }
  }
  if (status !== "all") query = query.eq("status", status);
  if (pm !== "all") query = query.eq("payment_method", pm);
  if (ps !== "all") query = query.eq("payment_status", ps);
  if (from) query = query.gte("created_at", `${from}T00:00:00Z`);
  if (to) query = query.lte("created_at", `${to}T23:59:59Z`);

  const fromIndex = (page - 1) * pageSize;
  const toIndex = fromIndex + pageSize - 1;
  query = query.range(fromIndex, toIndex);

  const { data: orders, count, error } = await query;
  const totalCount = count || 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  const exportUrl = `/api/admin/orders/export?${new URLSearchParams({
    ...(status !== "all" ? { status } : {}),
    ...(pm !== "all" ? { payment_method: pm } : {}),
    ...(ps !== "all" ? { payment_status: ps } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  }).toString()}`;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display tracking-wider">Orders Management</h1>
          <p className="text-xs text-muted mt-1">
            Total {totalCount} {totalCount === 1 ? "order" : "orders"} found
          </p>
        </div>
        <div className="flex items-center gap-3">
          <a
            href={exportUrl}
            download
            className="h-10 px-4 border border-line bg-white hover:bg-sand/30 text-xs tracking-wider uppercase font-medium flex items-center gap-2 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* Filters Form */}
      <form method="GET" className="bg-white border border-line p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
              Search
            </label>
            <input
              type="text"
              name="q"
              defaultValue={q}
              placeholder="Order #, name, phone"
              className="w-full h-9 px-3 border border-line text-xs bg-transparent focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
              Order Status
            </label>
            <select
              name="status"
              defaultValue={status}
              className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none focus:border-black"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="pending_confirmation">Pending Confirmation</option>
              <option value="confirmed">Confirmed</option>
              <option value="preparing">Preparing</option>
              <option value="ready_for_shipping">Ready for Shipping</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
              <option value="returned">Returned</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
              Payment Method
            </label>
            <select
              name="pm"
              defaultValue={pm}
              className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none focus:border-black"
            >
              <option value="all">All Methods</option>
              <option value="cod">Cash on Delivery (COD)</option>
              <option value="instapay">InstaPay</option>
              <option value="vodafone_cash">Vodafone Cash</option>
              <option value="card">Credit Card</option>
              <option value="bnpl">Buy Now Pay Later</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
              Payment Status
            </label>
            <select
              name="ps"
              defaultValue={ps}
              className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none focus:border-black"
            >
              <option value="all">All States</option>
              <option value="unpaid">Unpaid</option>
              <option value="pending_verification">Pending Verification</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="h-9 flex-1 bg-black text-white text-xs tracking-wider uppercase font-medium hover:bg-gold transition-colors"
            >
              Filter
            </button>
            <Link
              href="/admin/orders"
              className="h-9 px-3 border border-line flex items-center justify-center text-xs text-muted hover:text-black hover:bg-sand/30"
              title="Reset Filters"
            >
              Reset
            </Link>
          </div>
        </div>
      </form>

      {/* Orders Table */}
      <div className="bg-white border border-line overflow-hidden">
        {error ? (
          <div className="p-8 text-center text-rose-700 text-sm">
            Failed to load orders: {error.message}
          </div>
        ) : !orders || orders.length === 0 ? (
          <div className="p-16 text-center">
            <div className="w-12 h-12 mx-auto mb-3 text-stone-300">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M9 12h6" />
              </svg>
            </div>
            <p className="text-sm font-medium text-stone-700">No orders found</p>
            <p className="text-xs text-muted mt-1">Try modifying your search or filter criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-line bg-sand/20 text-muted uppercase tracking-wider text-[10px]">
                  <th className="py-3.5 px-4 text-start font-semibold">Order</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Date</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Customer</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Destination</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Payment</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Total</th>
                  <th className="py-3.5 px-4 text-start font-semibold">Status</th>
                  <th className="py-3.5 px-4 text-end font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((o) => {
                  const sInfo = STATUS_LABELS[o.status] || {
                    label: o.status,
                    bg: "bg-stone-100",
                    text: "text-stone-700",
                  };
                  const pInfo = PAYMENT_STATUS_LABELS[o.payment_status] || {
                    label: o.payment_status,
                    bg: "bg-stone-100",
                    text: "text-stone-700",
                  };

                  return (
                    <tr key={o.id} className="hover:bg-sand/10 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-medium text-black">
                        #{o.order_number}
                      </td>
                      <td className="py-3.5 px-4 text-muted whitespace-nowrap">
                        {new Date(o.created_at).toLocaleDateString("en-EG", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-black">{o.customer_name}</div>
                        <div className="text-[11px] text-muted font-mono">{o.phone}</div>
                      </td>
                      <td className="py-3.5 px-4 text-stone-700">
                        <div>{o.governorate}</div>
                        <div className="text-[11px] text-muted">{o.city}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="uppercase font-medium text-[11px]">
                          {o.payment_method.replace("_", " ")}
                        </div>
                        <span
                          className={`inline-block mt-0.5 text-[9px] px-1.5 py-0.5 font-bold uppercase border ${pInfo.bg} ${pInfo.text}`}
                        >
                          {pInfo.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-black whitespace-nowrap">
                        {Number(o.total).toLocaleString()} EGP
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block text-[10px] px-2 py-0.5 font-semibold uppercase border ${sInfo.bg} ${sInfo.text}`}
                        >
                          {sInfo.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-end whitespace-nowrap">
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 border border-line text-xs hover:bg-black hover:text-white transition-colors"
                        >
                          <span>Manage</span>
                          <span>→</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-line flex items-center justify-between text-xs">
            <span className="text-muted">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              {page > 1 && (
                <Link
                  href={`/admin/orders?${new URLSearchParams({
                    ...(q ? { q } : {}),
                    ...(status !== "all" ? { status } : {}),
                    ...(pm !== "all" ? { pm } : {}),
                    ...(ps !== "all" ? { ps } : {}),
                    page: String(page - 1),
                  }).toString()}`}
                  className="px-3 py-1.5 border border-line hover:bg-sand/30"
                >
                  Previous
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={`/admin/orders?${new URLSearchParams({
                    ...(q ? { q } : {}),
                    ...(status !== "all" ? { status } : {}),
                    ...(pm !== "all" ? { pm } : {}),
                    ...(ps !== "all" ? { ps } : {}),
                    page: String(page + 1),
                  }).toString()}`}
                  className="px-3 py-1.5 border border-line hover:bg-sand/30"
                >
                  Next
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

