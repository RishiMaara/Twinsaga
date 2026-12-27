/**
 * Distributed sliding-window rate limiter with Upstash Redis REST backend
 * and zero-config in-memory fallback.
 *
 * Uses native fetch() against Upstash Redis REST pipeline API (zero extra npm deps)
 * so Docker/Vercel builds remain minimal and resilient.
 */

export type RateLimitBackend = "upstash-redis" | "memory";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSec: number;
  backend: RateLimitBackend;
}

const memoryBuckets = new Map<string, number[]>();

// Periodic sweep prevents unbounded growth in long-running processes
setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [k, list] of memoryBuckets.entries()) {
    const fresh = list.filter((ts) => ts > cutoff);
    if (fresh.length === 0) memoryBuckets.delete(k);
    else memoryBuckets.set(k, fresh);
  }
}, 5 * 60_000).unref?.();

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

export function getRateLimitBackend(): RateLimitBackend {
  return getUpstashConfig() ? "upstash-redis" : "memory";
}

function checkMemoryRateLimit(key: string, maxReq: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const recent = (memoryBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxReq) {
    const oldest = recent[0] ?? now;
    const resetSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, limit: maxReq, remaining: 0, resetSec, backend: "memory" };
  }
  recent.push(now);
  if (memoryBuckets.size > 5000 && !memoryBuckets.has(key)) {
    const first = memoryBuckets.keys().next().value;
    if (first) memoryBuckets.delete(first);
  }
  memoryBuckets.set(key, recent);
  return {
    allowed: true,
    limit: maxReq,
    remaining: Math.max(0, maxReq - recent.length),
    resetSec: Math.ceil(windowMs / 1000),
    backend: "memory",
  };
}

export async function checkRateLimit(
  key: string,
  maxReq: number,
  windowSec = 60,
  fetchImpl: typeof fetch = fetch
): Promise<RateLimitResult> {
  const cfg = getUpstashConfig();
  if (!cfg) {
    return checkMemoryRateLimit(key, maxReq, windowSec * 1000);
  }

  // Fixed-bucket atomic counter in Redis keyed by minute slot
  const bucket = Math.floor(Date.now() / (windowSec * 1000));
  const redisKey = `twg:rl:${key}:${bucket}`;
  try {
    const res = await fetchImpl(`${cfg.url}/pipeline`, {
      method: "POST",
      signal: AbortSignal.timeout(1500),
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, windowSec + 5],
      ]),
    });
    if (!res.ok) {
      return checkMemoryRateLimit(key, maxReq, windowSec * 1000);
    }
    const json = (await res.json()) as Array<{ result?: number | string }>;
    const count = Number(json?.[0]?.result ?? 0);
    if (!Number.isFinite(count) || count <= 0) {
      return checkMemoryRateLimit(key, maxReq, windowSec * 1000);
    }
    const elapsedInBucket = Math.floor(Date.now() / 1000) % windowSec;
    const resetSec = Math.max(1, windowSec - elapsedInBucket);
    return {
      allowed: count <= maxReq,
      limit: maxReq,
      remaining: Math.max(0, maxReq - count),
      resetSec,
      backend: "upstash-redis",
    };
  } catch {
    // Graceful fallback keeps commerce API & /mcp available during transient Redis blips
    return checkMemoryRateLimit(key, maxReq, windowSec * 1000);
  }
}

export function __resetMemoryRateBuckets(): void {
  memoryBuckets.clear();
}
