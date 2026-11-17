import { redis } from "./redis";

interface RateLimitOptions {
  limit: number;
  windowSec: number;
  prefix?: string;
}

interface RateLimitResult {
  success: boolean;
  remaining: number;
  resetSec: number;
}

// In-memory sliding window fallback if Redis is unavailable
const memoryStore = new Map<string, { count: number; expiresAt: number }>();

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}

export async function checkRateLimit(
  identifier: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const { limit, windowSec, prefix = "general" } = options;
  const key = `nexa:ratelimit:${prefix}:${identifier}`;
  const now = Date.now();

  // 1. Try Redis first
  try {
    const multi = redis.multi();
    multi.incr(key);
    multi.ttl(key);
    const results = await multi.exec();

    if (results && results[0] && !results[0][0]) {
      const count = Number(results[0][1]);
      let ttl = Number(results[1]?.[1] ?? -1);

      if (ttl === -1) {
        await redis.expire(key, windowSec);
        ttl = windowSec;
      }

      const remaining = Math.max(0, limit - count);
      return {
        success: count <= limit,
        remaining,
        resetSec: Math.max(1, ttl),
      };
    }
  } catch {
    // Redis error: fall through to in-memory store seamlessly
  }

  // 2. In-Memory fallback store
  const existing = memoryStore.get(key);
  if (!existing || existing.expiresAt <= now) {
    memoryStore.set(key, { count: 1, expiresAt: now + windowSec * 1000 });
    return {
      success: true,
      remaining: limit - 1,
      resetSec: windowSec,
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, limit - existing.count);
  const resetSec = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));

  // Periodically clean up expired memory keys
  if (memoryStore.size > 2000) {
    for (const [k, v] of memoryStore.entries()) {
      if (v.expiresAt <= now) memoryStore.delete(k);
    }
  }

  return {
    success: existing.count <= limit,
    remaining,
    resetSec,
  };
}

