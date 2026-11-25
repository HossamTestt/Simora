import { NextResponse } from "next/server";
import { dbAdmin } from "@/lib/db";
import { normalizePhone } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (!rateLimit(`track:${clientIp(req)}`, 10)) return NextResponse.json({ error: "rate" }, { status: 429 });
  const db = dbAdmin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });

  const body = await req.json().catch(() => ({}));
  const number = Number(String(body.order_number ?? "").replace(/\D/g, ""));
  const phone = normalizePhone(String(body.phone ?? ""));
  if (!Number.isInteger(number) || number < 1 || !phone) return NextResponse.json({ error: "notfound" }, { status: 404 });

  const { data } = await db
    .from("orders")
    .select(
      "order_number,status,payment_status,payment_method,total,created_at,delivery_company,tracking_number,order_items(name_snapshot,size,color,quantity)"
    )
    .eq("order_number", number)
    .eq("phone", phone)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "notfound" }, { status: 404 });
  return NextResponse.json(data);
}
