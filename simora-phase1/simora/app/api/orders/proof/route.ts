import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { dbAdmin } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/ratelimit";

const MIME: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function POST(req: Request) {
  if (!rateLimit(`proof:${clientIp(req)}`, 8)) return NextResponse.json({ error: "rate" }, { status: 429 });
  const db = dbAdmin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });

  const form = await req.formData();
  const number = Number(form.get("order_number"));
  const token = String(form.get("token") || "");
  const reference = String(form.get("reference") || "").trim().slice(0, 100).replace(/[\u0000-\u001f<>]/g, "");
  const file = form.get("file");

  if (!Number.isInteger(number) || !/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.json({ error: "notfound" }, { status: 404 });
  const hasFile = file instanceof File && file.size > 0;
  if (!reference && !hasFile) return NextResponse.json({ error: "proof" }, { status: 400 });

  const { data: order } = await db
    .from("orders")
    .select("id,payment_method,payment_status")
    .eq("order_number", number)
    .eq("public_token", token)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "notfound" }, { status: 404 });
  if (order.payment_method === "cod" || !["unpaid", "pending_verification"].includes(order.payment_status))
    return NextResponse.json({ error: "closed" }, { status: 409 });

  let path: string | null = null;
  if (hasFile) {
    const f = file as File;
    const ext = MIME[f.type];
    if (!ext || f.size > 5 * 1024 * 1024) return NextResponse.json({ error: "file" }, { status: 400 });
    path = `${order.id}/${randomUUID()}.${ext}`;
    const { error } = await db.storage.from("payment-proofs").upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type });
    if (error) {
      console.error("proof upload failed", error);
      return NextResponse.json({ error: "server" }, { status: 500 });
    }
  }

  const patch: Record<string, unknown> = { payment_status: "pending_verification" };
  if (reference) patch.payment_reference = reference;
  if (path) patch.payment_screenshot_path = path;
  const { error: upErr } = await db.from("orders").update(patch).eq("id", order.id);
  if (upErr) return NextResponse.json({ error: "server" }, { status: 500 });
  await db.from("order_events").insert({ order_id: order.id, event: "payment_proof_submitted", meta: { reference, has_file: !!path } });
  return NextResponse.json({ ok: true });
}
