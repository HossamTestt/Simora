import { NextResponse } from "next/server";
import { z } from "zod";
import { dbAdmin } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (!rateLimit(`news:${clientIp(req)}`, 5)) return NextResponse.json({ error: "rate" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const parsed = z.string().trim().toLowerCase().email().max(200).safeParse(body.email);
  if (!parsed.success) return NextResponse.json({ error: "email" }, { status: 400 });
  const db = dbAdmin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });
  const { error } = await db.from("newsletter_subscribers").upsert({ email: parsed.data }, { onConflict: "email", ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: "server" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
