// ============================================================
// SIGAP — Lightweight in-memory rate limiter untuk endpoint AI
// ============================================================
// shortcut: in-memory per instance (reset saat cold start serverless);
// upgrade ke Upstash/Redis jika trafik produksi meningkat tinggi.

import { NextRequest, NextResponse } from "next/server";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastPrune = 0;

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip") || "unknown";
}

function pruneExpired(now: number) {
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}

export function checkRateLimit(
  req: NextRequest,
  key: string,
  limit = 20,
  windowMs = 60_000
): NextResponse | null {
  const now = Date.now();
  pruneExpired(now);

  const id = `${key}:${clientIp(req)}`;
  const cur = buckets.get(id);
  if (!cur || cur.resetAt <= now) {
    buckets.set(id, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (cur.count >= limit) {
    const retrySec = Math.max(1, Math.ceil((cur.resetAt - now) / 1000));
    return NextResponse.json(
      { code: "RATE_LIMITED", error: `Terlalu banyak permintaan. Coba lagi dalam ${retrySec} detik.` },
      { status: 429, headers: { "Retry-After": String(retrySec) } }
    );
  }
  cur.count += 1;
  return null;
}
