import { Redis } from "ioredis";
import { canAccessGuild } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { emptyState } from "@nexa/shared";
export const dynamic = "force-dynamic";
export async function GET(request: Request, {params}:{params:Promise<{guildId:string}>}) {
  const {guildId} = await params;
  if (!await canAccessGuild(guildId)) return new Response("Forbidden",{status:403});
  const subscriber = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379",{maxRetriesPerRequest:2});
  const channel = "nexa:events:" + guildId;
  const encoder = new TextEncoder();
  let closed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let finish = () => {};
  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    request.signal.removeEventListener("abort",finish);
    subscriber.disconnect();
  };
  const stream = new ReadableStream({
    async start(controller) {
      finish = () => { cleanup(); try { controller.close(); } catch {} };
      request.signal.addEventListener("abort",finish,{once:true});
      if (request.signal.aborted) { finish(); return; }
      const normalize = (raw: string | null) => {
        const base = emptyState(guildId);
        if (!raw) return JSON.stringify(base);
        try {
          const parsed = JSON.parse(raw);
          const now = Date.now();
          let positionMs = parsed?.positionMs;
          if (
            parsed?.current &&
            !parsed?.paused &&
            parsed?.startedAt != null &&
            typeof positionMs === "number" &&
            typeof parsed?.serverNow === "number"
          ) {
            const elapsedSinceSave = Math.max(0, now - parsed.serverNow);
            const maxDur = Number(parsed.current.durationMs ?? 0);
            positionMs = maxDur > 0 ? Math.min(maxDur, positionMs + elapsedSinceSave) : positionMs + elapsedSinceSave;
          }
          return JSON.stringify({
            ...base,
            ...parsed,
            serverNow: now,
            ...(typeof positionMs === "number" ? { positionMs } : {}),
            upcoming: Array.isArray(parsed?.upcoming) ? parsed.upcoming : [],
            previous: Array.isArray(parsed?.previous) ? parsed.previous : [],
          });
        } catch {
          return JSON.stringify(base);
        }
      };
      const send = (message:string) => { if (!closed) controller.enqueue(encoder.encode("data: " + normalize(message) + "\n\n")); };
      controller.enqueue(encoder.encode("retry: 2000\n\n"));
      let receivedLive = false;
      subscriber.on("message",(received,message) => { if (received === channel) { receivedLive = true; send(message); } });
      subscriber.on("error",finish);
      try {
        await subscriber.subscribe(channel);
        const snapshot = await redis.get("nexa:state:" + guildId);
        if (!receivedLive) send(snapshot ?? "");
        // Send lightweight SSE comment heartbeat instead of re-sending stale Redis snapshots every 5s!
        if (!closed) timer = setInterval(() => {
          if (!closed) {
            try { controller.enqueue(encoder.encode(": keepalive\n\n")); } catch { finish(); }
          }
        }, 15000);
      } catch { finish(); }
    },
    cancel() { cleanup(); }
  });
  return new Response(stream,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive","X-Accel-Buffering":"no"}});
}
