import { NextResponse } from "next/server";
import { z } from "zod";
import { auth, canAccessGuild } from "@/lib/auth";
import { db } from "@nexa/database";
import { askAI, parseAICommand, type AILearnedMemory, type ChatTurn } from "@nexa/ai";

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

async function identity(guildId: string) {
  const session = await auth();
  if (!session?.user || !(await canAccessGuild(guildId))) return null;
  const userId = (session as typeof session & { discordUserId?: string }).discordUserId;
  if (!userId) return null;
  return { userId, name: session.user.name ?? "User" };
}

export async function GET(_request: Request, { params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const user = await identity(guildId);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const messages = await db.aIMessage.findMany({
      where: { conversation: { guildId, userId: user.userId } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { id: true, role: true, content: true, createdAt: true },
    });
    return NextResponse.json({ messages: messages.reverse() });
  } catch {
    return NextResponse.json({ messages: [] });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const user = await identity(guildId);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Question required" }, { status: 400 });
  try {
    let history: ChatTurn[] = parsed.data.history ?? [];
    if (!history.length) {
      try {
        const recent = await db.aIMessage.findMany({
          where: { conversation: { guildId, userId: user.userId } },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { role: true, content: true },
        });
        history = recent
          .reverse()
          .map(m => ({ role: (m.role === "assistant" ? "assistant" : "user") as "user" | "assistant", content: m.content }));
      } catch {}
    }

    const intent = parseAICommand(parsed.data.question, parsed.data.memory);
    const answer = await askAI(parsed.data.question, parsed.data.context ?? "", history, parsed.data.memory);
    try {
      await db.guild.upsert({ where: { id: guildId }, create: { id: guildId, name: guildId }, update: {} });
      await db.user.upsert({ where: { id: user.userId }, create: { id: user.userId, name: user.name }, update: { name: user.name } });
      let conversation = await db.aIConversation.findFirst({ where: { guildId, userId: user.userId }, orderBy: { createdAt: "desc" } });
      if (!conversation) conversation = await db.aIConversation.create({ data: { guildId, userId: user.userId } });
      await db.aIMessage.createMany({
        data: [
          { conversationId: conversation.id, role: "user", content: parsed.data.question },
          { conversationId: conversation.id, role: "assistant", content: answer },
        ],
      });
    } catch {}
    return NextResponse.json({ answer, intent });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI unavailable" }, { status: 503 });
  }
}
