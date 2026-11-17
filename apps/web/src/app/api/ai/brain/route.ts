import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { resolveCallerAuth } from "@/lib/owner";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  computeBrainAnalytics,
  getOrCreateBrainProfile,
  recordInteractionLog,
  updateBrainProfile,
  type BrainProfileRecord,
} from "@/lib/brain-profile";

export const dynamic = "force-dynamic";

const syncSchema = z.object({
  callerTitle: z.string().max(40).optional(),
  favoriteTracks: z.array(z.any()).optional(),
  favoriteGenres: z.array(z.string()).optional(),
  customTriggers: z.array(z.any()).optional(),
  facts: z.array(z.string()).optional(),
  notes: z.array(z.any()).optional(),
  log: z
    .object({
      query: z.string().max(2000),
      response: z.string().max(2000),
      intentType: z.string().max(80),
      source: z.string().max(50).optional(),
      latencyMs: z.number().int().min(0).optional(),
    })
    .optional(),
});

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = await checkRateLimit(clientIp, {
    limit: 60,
    windowSec: 60,
    prefix: "brain_get",
  });
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Too many requests to brain API", retryAfter: rateLimit.resetSec },
      { status: 429 },
    );
  }

  const session = await auth();
  const identity = session as (typeof session & { discordUserId?: string }) | null;
  const caller = resolveCallerAuth(identity, request);
  if (!caller.isOwner) {
    return NextResponse.json(
      { error: "Unauthorized: only the bot owner can access AI brain profile" },
      { status: 403 },
    );
  }

  try {
    const url = new URL(request.url);
    if (url.searchParams.get("analytics") === "true") {
      const analytics = await computeBrainAnalytics();
      return NextResponse.json({ success: true, analytics });
    }

    const profile = await getOrCreateBrainProfile();
    return NextResponse.json({ success: true, profile });
  } catch (error) {
    console.error("GET /api/ai/brain error:", error);
    return NextResponse.json({ error: "Failed to fetch brain profile" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = await checkRateLimit(clientIp, {
    limit: 30,
    windowSec: 60,
    prefix: "brain_post",
  });
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Too many brain sync requests", retryAfter: rateLimit.resetSec },
      { status: 429 },
    );
  }

  const session = await auth();
  const identity = session as (typeof session & { discordUserId?: string }) | null;
  const caller = resolveCallerAuth(identity, request);
  if (!caller.isOwner) {
    return NextResponse.json(
      { error: "Unauthorized: only the bot owner can update AI brain profile" },
      { status: 403 },
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid body", details: parsed.error.issues }, { status: 400 });
    }

    const { log, ...profilePatch } = parsed.data;

    let updatedProfile: BrainProfileRecord | undefined;
    if (Object.keys(profilePatch).length > 0) {
      updatedProfile = await updateBrainProfile(profilePatch);
    }

    if (log) {
      await recordInteractionLog(log);
    }

    return NextResponse.json({
      success: true,
      profile: updatedProfile ?? (await getOrCreateBrainProfile()),
    });
  } catch (error) {
    console.error("POST /api/ai/brain error:", error);
    return NextResponse.json({ error: "Failed to sync brain profile" }, { status: 500 });
  }
}
