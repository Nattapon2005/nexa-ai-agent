import { NextResponse } from "next/server";
import { z } from "zod";
import {
  applyLearningIntentToMemory,
  askAI,
  fetchLiveTechNewsSummary,
  parseAICommand,
  type AILearnedMemory,
  type ChatTurn,
} from "@nexa/ai";
import { auth } from "@/lib/auth";
import {
  buildDailyAgendaSummary,
  checkAndSummarizeEmails,
  executeDesktopIntent,
} from "@/lib/desktop-agent";
import { resolveCallerAuth } from "@/lib/owner";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { consumeAiQuota } from "@/lib/ai-quota";
import {
  generateExecutiveSecretaryBriefing,
  inspectFullSystemHealth,
} from "@/lib/system-health";
import {
  computeBrainAnalytics,
  getOrCreateBrainProfile,
  recordInteractionLog,
  updateBrainProfile,
  type BrainProfileRecord,
} from "@/lib/brain-profile";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  question: z.string().trim().min(1).max(4000),
  context: z.string().max(2000).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      }),
    )
    .optional(),
  memory: z
    .object({
      userName: z.string().optional(),
      favoriteTracks: z
        .array(
          z.object({
            query: z.string(),
            title: z.string().optional(),
            artist: z.string().optional(),
            count: z.number(),
          }),
        )
        .optional(),
      favoriteGenres: z.array(z.string()).optional(),
      customTriggers: z
        .array(
          z.object({
            trigger: z.string(),
            targetAction: z.enum(["music", "reply"]),
            payload: z.string(),
          }),
        )
        .optional(),
      facts: z.array(z.string()).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const t0 = Date.now();
  const session = await auth();
  const identity = session as (typeof session & { discordUserId?: string }) | null;
  const callerAuth = resolveCallerAuth(identity, request);
  const { isOwner, callerTitle } = callerAuth;

  // Rate Limiting Protection (Anti-DoS & Token Drain)
  const clientIp = getClientIp(request);
  const rateLimitKey = callerAuth.discordUserId || clientIp;
  const rateLimit = await checkRateLimit(rateLimitKey, {
    limit: isOwner ? 60 : 25,
    windowSec: 60,
    prefix: "ai_chat",
  });
  if (!rateLimit.success) {
    return NextResponse.json(
      {
        error: "Too Many Requests",
        message: "ระบบตรวจพบคำขอถี่เกินไป เพื่อความปลอดภัยกรุณารอสักครู่แล้วส่งใหม่อีกครั้งค่ะ",
        resetSec: rateLimit.resetSec,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.resetSec),
          "X-RateLimit-Limit": String(isOwner ? 60 : 25),
          "X-RateLimit-Remaining": String(rateLimit.remaining),
        },
      },
    );
  }

  // Daily Per-User AI Quota Protection (prevents API cost overrun)
  const quota = await consumeAiQuota(rateLimitKey, isOwner, Boolean(callerAuth.discordUserId));
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: "Daily Quota Exceeded",
        message: `คุณใช้โควตาผู้ช่วย AI ครบ ${quota.limit} ครั้งสำหรับวันนี้แล้วครับ (รีเซ็ตอัตโนมัติในวันพรุ่งนี้)`,
        quota,
      },
      { status: 429 },
    );
  }

  const guestName = session?.user?.name || "";
  const aiOptions = {
    isOwner,
    userName: isOwner ? "บอส" : guestName,
    callerTitle,
  };

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Question required" }, { status: 400 });
  }

  const history: ChatTurn[] = parsed.data.history ?? [];
  let memory: AILearnedMemory = parsed.data.memory ?? {};
  let dbProfile: BrainProfileRecord | null = null;

  // Hydrate memory from MySQL database profile if available
  try {
    dbProfile = await getOrCreateBrainProfile();
    memory = {
      userName: memory.userName || (isOwner ? dbProfile.callerTitle || "บอส" : guestName),
      favoriteTracks: memory.favoriteTracks?.length
        ? memory.favoriteTracks
        : (dbProfile.favoriteTracks as AILearnedMemory["favoriteTracks"]),
      favoriteGenres: memory.favoriteGenres?.length ? memory.favoriteGenres : dbProfile.favoriteGenres,
      customTriggers: memory.customTriggers?.length
        ? memory.customTriggers
        : (dbProfile.customTriggers as AILearnedMemory["customTriggers"]),
      facts: memory.facts?.length ? memory.facts : dbProfile.facts,
    };
  } catch {}

  const intent = parseAICommand(parsed.data.question, memory);

  let answer = "";
  let source = "direct";
  let desktopResult: { ok: boolean; detail: string } | null = null;

  if (intent?.type === "desktop") {
    if (!isOwner) {
      answer = `ขออภัยค่ะ ${callerTitle} คำสั่งควบคุมเครื่องคอมพิวเตอร์โดยตรงสงวนสิทธิ์ไว้เฉพาะบอสเท่านั้นค่ะ`;
      source = "desktop_restricted";
    } else {
      desktopResult = await executeDesktopIntent(intent);
      answer = intent.reply;
      source = `desktop_${intent.action}`;
    }
  } else if (intent?.type === "assistant" && intent.action === "system_check") {
    const health = await inspectFullSystemHealth(callerTitle);
    answer = health.spokenSummary;
    source = "system_diagnostics";
  } else if (intent?.type === "assistant" && intent.action === "briefing") {
    answer = await generateExecutiveSecretaryBriefing(callerTitle, dbProfile);
    source = "executive_briefing";
  } else if (intent?.type === "assistant" && intent.action === "analyze_performance") {
    try {
      const analytics = await computeBrainAnalytics();
      answer = analytics.summaryText;
      source = "database_analytics";
    } catch {
      answer = await askAI(parsed.data.question, parsed.data.context ?? "", history, memory, aiOptions);
    }
  } else if (intent?.type === "assistant" && intent.action === "tech_news") {
    answer = await fetchLiveTechNewsSummary(true, callerTitle);
    source = "live_tech_news";
  } else if (intent?.type === "assistant" && intent.action === "email_check") {
    answer = await checkAndSummarizeEmails(intent.timeframe, intent.mode, callerTitle, isOwner);
    source = `email_${intent.mode}_${intent.timeframe}`;
  } else if (intent?.type === "assistant" && intent.action === "daily_agenda") {
    const fallbackProfile: BrainProfileRecord = dbProfile ?? {
      id: "boss",
      callerTitle: "บอส",
      favoriteTracks: [],
      favoriteGenres: [],
      customTriggers: [],
      facts: memory.facts ?? [],
      notes: [],
    };
    answer = buildDailyAgendaSummary(callerTitle, fallbackProfile, parsed.data.context ?? "");
    source = "daily_agenda";
  } else {
    answer = await askAI(parsed.data.question, parsed.data.context ?? "", history, memory, aiOptions);
    source = intent ? `intent_${intent.type}` : "conversational";
  }

  const latencyMs = Math.max(1, Date.now() - t0);

  // Persist learned changes & log interaction asynchronously into MySQL
  void (async () => {
    try {
      if (isOwner) {
        const updatedMemory = intent ? applyLearningIntentToMemory(intent, memory) : memory;
        const factMatch = parsed.data.question
          .trim()
          .match(/^(?:ฉัน|ผม|เรา)(?:เป็น|ทำงานเป็น|เรียนอยู่ที่|ชอบกิน|ไม่ชอบ|แพ้|เกิดวันที่)\s*(.+)$/iu);
        const nextFacts = [...(updatedMemory.facts ?? [])];
        if (factMatch?.[0] && factMatch[0].length < 80 && !nextFacts.includes(factMatch[0])) {
          nextFacts.unshift(factMatch[0]);
        }

        await updateBrainProfile({
          callerTitle: updatedMemory.userName || "บอส",
          favoriteTracks: updatedMemory.favoriteTracks ?? [],
          favoriteGenres: updatedMemory.favoriteGenres ?? [],
          customTriggers: updatedMemory.customTriggers ?? [],
          facts: nextFacts.slice(0, 25),
        });
      }

      await recordInteractionLog({
        query: parsed.data.question,
        response: answer,
        intentType: intent ? `${intent.type}:${"action" in intent ? intent.action : "avatar"}` : "chat",
        source: isOwner ? source : (guestName ? `guest:${guestName}` : "guest"),
        latencyMs,
      });
    } catch {}
  })();

  return NextResponse.json({ answer, intent, desktopResult, latencyMs, source, isOwner });
}
