import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { Track } from "@nexa/shared";
import { auth, canAccessGuild } from "@/lib/auth";
import { isValidOrigin } from "@/lib/origin";
import { redis } from "@/lib/redis";

export const dynamic = "force-dynamic";

export type SavedPlaylist = {
  id: string;
  name: string;
  scope: "personal" | "server";
  ownerId: string;
  ownerName: string;
  guildId: string | null;
  tracks: Track[];
  createdAt: number;
};

const memoryPlaylists = new Map<string, SavedPlaylist[]>();

const saveSchema = z.object({
  name: z.string().trim().min(1).max(60),
  scope: z.enum(["personal", "server"]).default("personal"),
  guildId: z.string().optional(),
  tracks: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        artist: z.string(),
        artwork: z.string().nullable(),
        durationMs: z.number(),
        streamUrl: z.string(),
        requestedBy: z.string().optional(),
        requestedByName: z.string().optional(),
        source: z.enum(["itunes-preview", "youtube"]),
      }),
    )
    .min(1)
    .max(100),
});

const deleteSchema = z.object({
  id: z.string().min(1),
  scope: z.enum(["personal", "server"]).default("personal"),
  guildId: z.string().optional(),
});

async function readBucket(key: string): Promise<SavedPlaylist[]> {
  try {
    const raw = await Promise.race([
      redis.get(key),
      new Promise<string | null>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
    ]);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedPlaylist[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return memoryPlaylists.get(key) ?? [];
}

async function writeBucket(key: string, list: SavedPlaylist[]): Promise<void> {
  memoryPlaylists.set(key, list);
  try {
    await Promise.race([
      redis.set(key, JSON.stringify(list)),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
    ]);
  } catch {}
}

export async function GET(request: Request) {
  const session = (await auth()) as (Awaited<ReturnType<typeof auth>> & { discordUserId?: string }) | null;
  const userId = session?.discordUserId;
  if (!session?.user || !userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const guildId = new URL(request.url).searchParams.get("guildId");
  const personal = await readBucket(`nexa:playlists:user:${userId}`);
  let server: SavedPlaylist[] = [];
  if (guildId && (await canAccessGuild(guildId, session))) {
    server = await readBucket(`nexa:playlists:guild:${guildId}`);
  }

  return NextResponse.json({ ok: true, personal, server });
}

export async function POST(request: Request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const session = (await auth()) as (Awaited<ReturnType<typeof auth>> & { discordUserId?: string }) | null;
  const userId = session?.discordUserId;
  if (!session?.user || !userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "กรุณาระบุชื่อเพลย์ลิสต์และมีเพลงอย่างน้อย 1 เพลง" }, { status: 400 });
  }

  const { name, scope, guildId, tracks } = parsed.data;
  if (scope === "server") {
    if (!guildId || !(await canAccessGuild(guildId, session))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const key = scope === "server" ? `nexa:playlists:guild:${guildId}` : `nexa:playlists:user:${userId}`;
  const list = await readBucket(key);
  if (list.length >= 25) {
    return NextResponse.json({ error: "บันทึกได้สูงสุด 25 เพลย์ลิสต์" }, { status: 400 });
  }

  const entry: SavedPlaylist = {
    id: randomUUID(),
    name,
    scope,
    ownerId: userId,
    ownerName: session.user.name ?? "Member",
    guildId: scope === "server" ? guildId ?? null : null,
    tracks: tracks.map(t => ({
      ...t,
      requestedBy: t.requestedBy || userId,
      requestedByName: t.requestedByName || session.user?.name || "Member",
    })),
    createdAt: Date.now(),
  };

  const updated = [entry, ...list];
  await writeBucket(key, updated);
  return NextResponse.json({ ok: true, playlist: entry });
}

export async function DELETE(request: Request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const session = (await auth()) as (Awaited<ReturnType<typeof auth>> & { discordUserId?: string }) | null;
  const userId = session?.discordUserId;
  if (!session?.user || !userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { id, scope, guildId } = parsed.data;
  if (scope === "server" && (!guildId || !(await canAccessGuild(guildId, session)))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const key = scope === "server" ? `nexa:playlists:guild:${guildId}` : `nexa:playlists:user:${userId}`;
  const list = await readBucket(key);
  const filtered = list.filter(p => p.id !== id);
  await writeBucket(key, filtered);

  return NextResponse.json({ ok: true });
}

