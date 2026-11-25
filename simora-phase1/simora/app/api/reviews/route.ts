import { NextResponse } from "next/server";
import { dbAdmin } from "@/lib/db";
import { reviewSchema } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (!rateLimit(`review:${clientIp(req)}`, 4)) return NextResponse.json({ error: "rate" }, { status: 429 });
  const parsed = reviewSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const db = dbAdmin();
  if (!db) return NextResponse.json({ error: "server" }, { status: 500 });
  // Always unapproved: shows publicly only after an admin approves it.
  const { error } = await db.from("reviews").insert({ ...parsed.data, is_approved: false });
  if (error) return NextResponse.json({ error: "server" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
