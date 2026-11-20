import { NextResponse } from "next/server";
import type { PlayerState } from "@nexa/shared";
import { auth } from "@/lib/auth";
import { isSystemAdminId } from "@/lib/owner";
import { redis } from "@/lib/redis";
import { listRegisteredWebUsers } from "@/lib/user-registry";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = (await auth()) as (Awaited<ReturnType<typeof auth>> & { discordUserId?: string }) | null;
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSystemAdminId(session.discordUserId)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let redisOk = false;
  let activeVoiceRooms = 0;
  let playingRooms = 0;
  let totalQueuedTracks = 0;
  let onlineWebUsers = 0;

  try {
    const [stateKeys, presenceAll] = await Promise.race([
      Promise.all([redis.keys("nexa:state:*"), redis.hgetall("nexa:presence:users")]),
      new Promise<[string[], Record<string, string>]>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1500)),
    ]);
    redisOk = true;

    const now = Date.now();
    for (const json of Object.values(presenceAll)) {
      try {
        const u = JSON.parse(json) as { lastSeenAt?: number };
        if (u.lastSeenAt && now - u.lastSeenAt <= 45_000) onlineWebUsers++;
      } catch {}
    }

    if (stateKeys.length > 0) {
      const rawStates = await redis.mget(...stateKeys);
      for (const raw of rawStates) {
        if (!raw) continue;
        try {
          const st = JSON.parse(raw) as Partial<PlayerState>;
          if (st.voiceChannelId) activeVoiceRooms++;
          if (st.current && !st.paused) playingRooms++;
          totalQueuedTracks += Array.isArray(st.upcoming) ? st.upcoming.length : 0;
        } catch {}
      }
    }
  } catch {
    redisOk = false;
  }

  const registeredUsers = await listRegisteredWebUsers();
  const mem = process.memoryUsage();
  return NextResponse.json({
    ok: true,
    redisOk,
    activeVoiceRooms,
    playingRooms,
    totalQueuedTracks,
    onlineWebUsers,
    registeredUsersCount: registeredUsers.length,
    registeredUsers,
    memoryMb: Math.round(mem.rss / 1024 / 1024),
    heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}

