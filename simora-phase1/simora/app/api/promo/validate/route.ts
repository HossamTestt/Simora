import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { dbPublic } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  code: z.string().min(1).max(30),
  phone: z.string().optional(),
  subtotal: z.number().min(0),
});

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`promo:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please try again in a minute." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const { code, phone, subtotal } = parsed.data;
  const db = dbPublic();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  // Try calling validate_promo_code RPC
  const { data: rpcData, error: rpcError } = await db.rpc("validate_promo_code", {
    p_code: code,
    p_phone: phone || "",
    p_subtotal: subtotal,
  });

  if (!rpcError && rpcData) {
    if (!rpcData.valid) {
      const messages: Record<string, string> = {
        invalid_or_inactive: "This promo code is invalid or inactive.",
        not_started_yet: "This promotional campaign has not started yet.",
        expired: "This promo code has expired.",
        min_order_not_met: `Minimum order of ${rpcData.min_order_value || 0} EGP is required to use this code.`,
        usage_limit_reached: "This promotional code has reached its total usage limit.",
        customer_limit_exceeded: "You have already used this promo code the maximum allowed times.",
      };
      return NextResponse.json(
        { valid: false, error: messages[rpcData.error] || "Promo code cannot be applied." },
        { status: 400 }
      );
    }
    return NextResponse.json(rpcData);
  }

  // Direct table fallback
  const { data: promo, error: fetchErr } = await db
    .from("promo_codes")
    .select("*")
    .ilike("code", code)
    .single();

  if (fetchErr || !promo || !promo.is_active) {
    return NextResponse.json({ valid: false, error: "Invalid or inactive promo code." }, { status: 400 });
  }

  const now = new Date();
  if (promo.starts_at && now < new Date(promo.starts_at)) {
    return NextResponse.json({ valid: false, error: "Promo code is not active yet." }, { status: 400 });
  }
  if (promo.expires_at && now > new Date(promo.expires_at)) {
    return NextResponse.json({ valid: false, error: "Promo code has expired." }, { status: 400 });
  }
  if (promo.min_order_value && subtotal < promo.min_order_value) {
    return NextResponse.json({ valid: false, error: `Minimum order value of ${promo.min_order_value} EGP required.` }, { status: 400 });
  }
  if (promo.max_total_uses && promo.used_count >= promo.max_total_uses) {
    return NextResponse.json({ valid: false, error: "Promo code usage limit reached." }, { status: 400 });
  }

  let discount = promo.type === "percent" ? Math.round((subtotal * promo.value) / 100) : promo.value;
  if (promo.max_discount && discount > promo.max_discount) discount = promo.max_discount;
  if (discount > subtotal) discount = subtotal;

  return NextResponse.json({
    valid: true,
    code: promo.code,
    type: promo.type,
    value: promo.value,
    discount,
  });
}

