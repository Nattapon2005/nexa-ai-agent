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
          return JSON.stringify({
            ...base,
            ...parsed,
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
        if (!closed) timer = setInterval(() => {
          void redis.get("nexa:state:" + guildId)
            .then(current => send(current ?? ""))
            .catch(finish);
        },5000);
      } catch { finish(); }
    },
    cancel() { cleanup(); }
  });
  return new Response(stream,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-cache, no-transform","Connection":"keep-alive","X-Accel-Buffering":"no"}});
}
