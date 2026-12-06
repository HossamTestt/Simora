import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let dbOk = false;

  try {
    const supabase = await createClient();
    const { error } = await supabase.from("tenants").select("id", { count: "exact", head: true });
    dbOk = !error;
  } catch {
    dbOk = false;
  }

  return NextResponse.json(
    {
      status: dbOk ? "ok" : "degraded",
      service: "911-systems-simora",
      appMode: process.env.APP_MODE || "default",
      dbConnected: dbOk,
      latencyMs: Date.now() - started,
      timestamp: new Date().toISOString(),
    },
    { status: dbOk ? 200 : 503 }
  );
}
