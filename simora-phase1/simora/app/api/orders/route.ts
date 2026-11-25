import { NextResponse } from "next/server";
import { dbAdmin } from "@/lib/db";
import { orderSchema } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (!rateLimit(`order:${clientIp(req)}`, 6)) return NextResponse.json({ error: "rate" }, { status: 429 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const parsed = orderSchema.safeParse(body);
  if (!parsed.success) {
    const phone = parsed.error.issues.some((i) => i.message === "phone");
    return NextResponse.json({ error: phone ? "phone" : "required" }, { status: 400 });
  }

  const db = dbAdmin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });

  const { data, error } = await db.rpc("place_order", { p: parsed.data });
  if (error) {
    const m = error.message || "";
    if (m.includes("out_of_stock") || m.includes("item_unavailable")) return NextResponse.json({ error: "stock" }, { status: 409 });
    if (m.includes("invalid_zone") || m.includes("payment_method_disabled") || m.includes("bad_qty"))
      return NextResponse.json({ error: "required" }, { status: 400 });
    console.error("place_order failed", error);
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
  return NextResponse.json(data);
}
