import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth, canAccessGuild } from "@/lib/auth";
import { isValidOrigin } from "@/lib/origin";
import { redis } from "@/lib/redis";
const bodySchema = z.object({
  action: z.enum([
    "play",
    "pause",
    "resume",
    "skip",
    "previous",
    "stop",
    "volume",
    "shuffle",
    "loop",
    "remove",
    "clear",
    "join_channel",
    "leave_channel",
  ]),
  track: z
    .object({
      id: z.string(),
      title: z.string(),
      artist: z.string(),
      artwork: z.string().nullable(),
      durationMs: z.number(),
      streamUrl: z.string().url(),
      requestedBy: z.string(),
      source: z.enum(["itunes-preview", "youtube"]),
    })
    .refine(t => (t.source === "youtube" ? /^[\w-]{11}$/.test(t.id) : /^\d{1,20}$/.test(t.id)))
    .optional(),
  value: z.union([z.number(), z.string()]).optional(),
  voiceChannelId: z.string().optional(),
});

const waiterPool: Array<ReturnType<typeof redis.duplicate>> = [];
function acquireWaiter() {
  while (waiterPool.length > 0) {
    const conn = waiterPool.pop()!;
    if (conn.status === "ready" || conn.status === "connecting" || conn.status === "connect") {
      return conn;
    }
    try { conn.disconnect(); } catch {}
  }
  return redis.duplicate();
}
function releaseWaiter(conn: ReturnType<typeof redis.duplicate>) {
  if (waiterPool.length < 4 && (conn.status === "ready" || conn.status === "connect")) {
    waiterPool.push(conn);
  } else {
    try { conn.disconnect(); } catch {}
  }
}

const userBuckets = new Map<string, number[]>();
const guildBuckets = new Map<string, number[]>();

function isRateLimited(map: Map<string, number[]>, key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (map.get(key) ?? []).filter(ts => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    map.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  map.set(key, timestamps);
  if (map.size > 1000) {
    const firstKey = map.keys().next().value;
    if (firstKey) map.delete(firstKey);
  }
  return false;
}

export async function POST(request: Request, {params}:{params:Promise<{guildId:string}>}) {
  const {guildId} = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({error:"Unauthorized"},{status:401});
  if (!await canAccessGuild(guildId, session)) return NextResponse.json({error:"Forbidden"},{status:403});
  if (!isValidOrigin(request)) return NextResponse.json({error:"Invalid origin"},{status:403});
  const parsed = bodySchema.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({error:"Invalid command"},{status:400});
  if (parsed.data.action === "play" && !parsed.data.track) return NextResponse.json({error:"Track required"},{status:400});

  const userId = (session as typeof session & {discordUserId?:string}).discordUserId ?? "web";
  const userMax = parsed.data.action === "volume" ? 25 : 12;
  if (isRateLimited(userBuckets, `${guildId}:${userId}`, userMax, 10_000) || isRateLimited(guildBuckets, guildId, 35, 10_000)) {
    return NextResponse.json({error:"คำสั่งถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง"},{status:429});
  }

  const requestId = randomUUID();
  const command = {...parsed.data,requestId,guildId,userId,userName:session.user.name ?? "Member"};
  const waiter = acquireWaiter();
  try {
    const subscribers = await redis.publish("nexa:commands",JSON.stringify(command));
    if (!subscribers) return NextResponse.json({error:"Music bot is offline. Start the bot and try again."},{status:503});
    const reply = await waiter.blpop("nexa:result:" + requestId,60);
    if (!reply) return NextResponse.json({error:"The bot has not confirmed this command. Check the player before retrying."},{status:504});
    const result = JSON.parse(reply[1]) as {ok:boolean;error?:string};
    return NextResponse.json(result,{status:result.ok ? 200 : 422});
  } catch {
    return NextResponse.json({error:"Music service unavailable"},{status:503});
  } finally { releaseWaiter(waiter); }
}
