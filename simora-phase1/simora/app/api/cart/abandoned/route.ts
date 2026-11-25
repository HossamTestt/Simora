import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { dbPublic } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  session_id: z.string().min(5),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  cart: z.array(z.any()),
  marketing_consent: z.boolean(),
});

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`abandoned:${ip}`, 30)) {
    return NextResponse.json({ error: "rate" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  // Explicit consent required
  if (!parsed.data.marketing_consent) {
    return NextResponse.json({ skipped: true, reason: "No consent" });
  }

  const db = dbPublic();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  const { session_id, phone, email, cart, marketing_consent } = parsed.data;

  // Insert or update abandoned cart
  const { error } = await db.from("abandoned_carts").upsert(
    {
      session_id,
      phone: phone || null,
      email: email || null,
      cart,
      marketing_consent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    // Non-fatal logging
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

