import { NextResponse } from "next/server";
import { auth, canAccessGuild } from "@/lib/auth";
import { redis } from "@/lib/redis";

export type ChannelInfo = {
  id: string;
  name: string;
  type: number;
  isVoice: boolean;
  position: number;
  isCurrent?: boolean;
};

export async function GET(_request: Request, { params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!await canAccessGuild(guildId)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const token = process.env.DISCORD_TOKEN ?? process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "Discord bot token not configured" }, { status: 500 });
  }

  try {
    const [discordRes, rawState] = await Promise.all([
      fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        headers: {
          Authorization: `Bot ${token}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }),
      redis.get(`nexa:state:${guildId}`).catch(() => null),
    ]);

    if (!discordRes.ok) {
      const errText = await discordRes.text().catch(() => "");
      return NextResponse.json(
        { error: `Discord API error: ${discordRes.statusText} (${errText})` },
        { status: discordRes.status },
      );
    }

    const allChannels = (await discordRes.json()) as Array<{
      id: string;
      name: string;
      type: number;
      position?: number;
      parent_id?: string | null;
    }>;

    const state = rawState ? JSON.parse(rawState) : null;
    const currentVoiceChannelId = state?.voiceChannelId ?? null;

    // Type 2 = GUILD_VOICE, Type 13 = GUILD_STAGE_VOICE
    const voiceChannels: ChannelInfo[] = allChannels
      .filter(c => c.type === 2 || c.type === 13)
      .map(c => ({
        id: c.id,
        name: c.name,
        type: c.type,
        isVoice: true,
        position: c.position ?? 0,
        isCurrent: c.id === currentVoiceChannelId,
      }))
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));

    // Type 0 = GUILD_TEXT, Type 5 = GUILD_ANNOUNCEMENT
    const textChannels: ChannelInfo[] = allChannels
      .filter(c => c.type === 0 || c.type === 5)
      .map(c => ({
        id: c.id,
        name: c.name,
        type: c.type,
        isVoice: false,
        position: c.position ?? 0,
      }))
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));

    return NextResponse.json({
      guildId,
      voiceChannels,
      textChannels,
      currentVoiceChannelId,
    });
  } catch (error) {
    console.error("Failed to fetch guild channels:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load channels" },
      { status: 500 },
    );
  }
}

