import { redis } from "@/lib/redis";

const memoryQuota = new Map<string, number>();

export type QuotaResult = {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  tier: "boss" | "member" | "guest";
};

function todayKeyUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Daily per-user AI quota protection (Boss = unlimited, Member = 50/day, Guest = 10/day).
 * Uses Redis with 24h TTL and falls back safely to in-memory counter if Redis is unavailable.
 */
export async function consumeAiQuota(userId: string, isOwner: boolean, isSignedIn: boolean): Promise<QuotaResult> {
  if (isOwner) {
    return { allowed: true, used: 0, limit: 999999, remaining: 999999, tier: "boss" };
  }

  const tier: "member" | "guest" = isSignedIn ? "member" : "guest";
  const limit = tier === "member" ? 50 : 10;
  const key = `nexa:quota:ai:${todayKeyUtc()}:${userId}`;

  let used = 0;
  try {
    const val = await Promise.race([
      redis.incr(key),
      new Promise<number>((_, rej) => setTimeout(() => rej(new Error("timeout")), 800)),
    ]);
    if (val === 1) {
      void redis.expire(key, 86400).catch(() => undefined);
    }
    used = val;
  } catch {
    used = (memoryQuota.get(key) ?? 0) + 1;
    memoryQuota.set(key, used);
  }

  return {
    allowed: used <= limit,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    tier,
  };
}

