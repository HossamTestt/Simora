// Simple in-memory limiter. Good enough to blunt abuse on a single instance.
// On serverless (Vercel) each instance has its own memory, so for stronger
// protection move this to Upstash Redis / Vercel KV later.
const hits = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    hits.set(key, arr);
    return false;
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
