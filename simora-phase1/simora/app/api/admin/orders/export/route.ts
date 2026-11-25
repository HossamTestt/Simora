import { NextResponse, type NextRequest } from "next/server";
import { getStaffSession } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const paymentMethod = searchParams.get("payment_method");
  const paymentStatus = searchParams.get("payment_status");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const supabase = await createClient();
  let query = supabase
    .from("orders")
    .select("order_number, created_at, customer_name, phone, governorate, city, address, subtotal, discount, shipping_fee, total, status, payment_method, payment_status, delivery_company, tracking_number")
    .order("created_at", { ascending: false });

  if (status && status !== "all") query = query.eq("status", status);
  if (paymentMethod && paymentMethod !== "all") query = query.eq("payment_method", paymentMethod);
  if (paymentStatus && paymentStatus !== "all") query = query.eq("payment_status", paymentStatus);
  if (from) query = query.gte("created_at", `${from}T00:00:00Z`);
  if (to) query = query.lte("created_at", `${to}T23:59:59Z`);

  const { data: orders, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const headers = [
    "Order Number",
    "Date",
    "Customer Name",
    "Phone",
    "Governorate",
    "City",
    "Address",
    "Subtotal (EGP)",
    "Discount (EGP)",
    "Shipping (EGP)",
    "Total (EGP)",
    "Status",
    "Payment Method",
    "Payment Status",
    "Courier",
    "Tracking Number",
  ];

  const rows = (orders || []).map((o) => [
    o.order_number,
    new Date(o.created_at).toISOString().replace("T", " ").slice(0, 19),
    `"${(o.customer_name || "").replace(/"/g, '""')}"`,
    `"${(o.phone || "").replace(/"/g, '""')}"`,
    `"${(o.governorate || "").replace(/"/g, '""')}"`,
    `"${(o.city || "").replace(/"/g, '""')}"`,
    `"${(o.address || "").replace(/"/g, '""')}"`,
    o.subtotal,
    o.discount,
    o.shipping_fee,
    o.total,
    o.status,
    o.payment_method,
    o.payment_status,
    `"${(o.delivery_company || "").replace(/"/g, '""')}"`,
    `"${(o.tracking_number || "").replace(/"/g, '""')}"`,
  ]);

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

  return new NextResponse(csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="simora-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}

