import { NextResponse } from "next/server";
import { redis } from "@/lib/redis";

export const dynamic = "force-dynamic";

export type PresenceUser = {
  userId: string;
  userName: string;
  avatar: string | null;
  isBoss: boolean;
  guildId: string | null;
  guildName: string | null;
  activeTab: string;
  lastSeenAt: number;
};

const PRESENCE_REDIS_KEY = "nexa:presence:users";
const PRESENCE_TTL_MS = 45_000; // 45 seconds active window

// In-memory fallback map so presence works even if Redis is temporarily unreachable
const memoryPresence = new Map<string, PresenceUser>();

function cleanExpiredUsers(users: Record<string, PresenceUser>): PresenceUser[] {
  const now = Date.now();
  const active: PresenceUser[] = [];
  for (const [id, u] of Object.entries(users)) {
    if (now - u.lastSeenAt <= PRESENCE_TTL_MS) {
      active.push(u);
    } else {
      memoryPresence.delete(id);
    }
  }
  return active.sort((a, b) => {
    if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
    return b.lastSeenAt - a.lastSeenAt;
  });
}

export async function GET() {
  const merged: Record<string, PresenceUser> = {};

  for (const [id, u] of memoryPresence.entries()) {
    merged[id] = u;
  }

  try {
    const rawAll = await Promise.race([
      redis.hgetall(PRESENCE_REDIS_KEY),
      new Promise<Record<string, string>>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
    ]);
    const now = Date.now();
    const expiredIds: string[] = [];
    for (const [id, json] of Object.entries(rawAll)) {
      try {
        const parsed = JSON.parse(json) as PresenceUser;
        if (now - parsed.lastSeenAt <= PRESENCE_TTL_MS) {
          merged[id] = parsed;
        } else {
          expiredIds.push(id);
        }
      } catch {}
    }
    if (expiredIds.length > 0) {
      void redis.hdel(PRESENCE_REDIS_KEY, ...expiredIds).catch(() => undefined);
    }
  } catch {}

  const activeUsers = cleanExpiredUsers(merged);

  return NextResponse.json({
    ok: true,
    count: activeUsers.length,
    users: activeUsers,
    serverTime: new Date().toISOString(),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<PresenceUser>;
    const userId = String(body.userId || "guest").trim().slice(0, 64);
    const userName = String(body.userName || "Guest").trim().slice(0, 64);
    const ownerId = process.env.OWNER_DISCORD_ID?.trim() || "853481537404141608";
    const isBoss = Boolean(
      body.isBoss ||
      userId === ownerId ||
      userName.toLowerCase().includes("nutto8868"),
    );

    const entry: PresenceUser = {
      userId,
      userName,
      avatar: body.avatar ? String(body.avatar).slice(0, 512) : null,
      isBoss,
      guildId: body.guildId ? String(body.guildId).slice(0, 64) : null,
      guildName: body.guildName ? String(body.guildName).slice(0, 100) : null,
      activeTab: String(body.activeTab || "Dashboard").slice(0, 40),
      lastSeenAt: Date.now(),
    };

    memoryPresence.set(userId, entry);

    try {
      await Promise.race([
        redis
          .multi()
          .hset(PRESENCE_REDIS_KEY, userId, JSON.stringify(entry))
          .expire(PRESENCE_REDIS_KEY, 120)
          .exec(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
      ]);
    } catch {}

    const merged: Record<string, PresenceUser> = {};
    for (const [id, u] of memoryPresence.entries()) {
      merged[id] = u;
    }

    try {
      const rawAll = await Promise.race([
        redis.hgetall(PRESENCE_REDIS_KEY),
        new Promise<Record<string, string>>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1000)),
      ]);
      for (const [id, json] of Object.entries(rawAll)) {
        try {
          merged[id] = JSON.parse(json) as PresenceUser;
        } catch {}
      }
    } catch {}

    const activeUsers = cleanExpiredUsers(merged);

    return NextResponse.json({
      ok: true,
      count: activeUsers.length,
      users: activeUsers,
      serverTime: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ ok: false, count: 0, users: [] }, { status: 400 });
  }
}
