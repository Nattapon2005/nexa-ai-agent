import type { NextAuthOptions } from "next-auth";
import DiscordProvider from "next-auth/providers/discord";
import { getServerSession } from "next-auth";
import { recordWebUserLogin } from "@/lib/user-registry";

export const authOptions: NextAuthOptions = {
  providers: [DiscordProvider({
    clientId: process.env.DISCORD_CLIENT_ID ?? "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET ?? "",
    authorization: { params: { scope: "identify guilds" } },
    issuer: "https://discord.com",
    httpOptions: { timeout: 15000 }
  })],
  session: { strategy: "jwt" },
  debug: process.env.NODE_ENV === "development",
  logger: {
    error(code, metadata) {
      console.error(`[NextAuth Error] ${code}:`, metadata);
    },
    warn(code) {
      console.warn(`[NextAuth Warn] ${code}`);
    },
    debug(code, metadata) {
      console.log(`[NextAuth Debug] ${code}:`, metadata);
    }
  },
  callbacks: {
    async jwt({ token, account, user }) {
      if (account?.access_token) {
        token.discordAccessToken = account.access_token;
        const uid = token.sub || user?.id;
        if (uid) {
          void recordWebUserLogin({
            id: uid,
            name: user?.name || token.name || "Discord User",
            avatar: user?.image || token.picture || null,
          }).catch(() => undefined);
        }
      }
      return token;
    },
    async session({session,token}) { const extended = session as typeof session & { discordAccessToken?: string; discordUserId?: string }; extended.discordAccessToken = token.discordAccessToken as string | undefined; extended.discordUserId = token.sub; return session; }
  }
};
export const auth = () => process.env.NEXTAUTH_SECRET ? getServerSession(authOptions) : Promise.resolve(null);
export type DiscordGuild = { id: string; name: string; icon: string | null; permissions: string; owner: boolean };
import { isGuildAdmin } from "./guild-permissions";
export { isGuildAdmin } from "./guild-permissions";

const guildCache = new Map<string, { guilds: DiscordGuild[]; expiresAt: number }>();
const guildInflight = new Map<string, Promise<DiscordGuild[]>>();

export async function memberGuilds(existingSession?: unknown): Promise<DiscordGuild[]> {
  const session = (existingSession ?? (await auth())) as (Awaited<ReturnType<typeof auth>> & { discordAccessToken?: string }) | null;
  const token = session?.discordAccessToken;
  if (!token) {
    console.warn("[memberGuilds] No discordAccessToken found in session");
    return [];
  }
  const now = Date.now();
  const cached = guildCache.get(token);
  if (cached && cached.expiresAt > now) {
    return cached.guilds;
  }
  const existing = guildInflight.get(token);
  if (existing) return existing;

  const request = (async () => {
    try {
      const res = await fetch("https://discord.com/api/v10/users/@me/guilds", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error(`[memberGuilds] Discord API returned ${res.status}: ${errText}`);
        return cached?.guilds ?? [];
      }
      const guilds = await res.json() as DiscordGuild[];
      guildCache.set(token, { guilds, expiresAt: Date.now() + 900_000 });
      return guilds;
    } catch (err) {
      console.error("[memberGuilds] Error fetching guilds from Discord:", err);
      return cached?.guilds ?? [];
    } finally {
      guildInflight.delete(token);
    }
  })();

  guildInflight.set(token, request);
  return request;
}
export async function managedGuilds(session?: unknown) { return (await memberGuilds(session)).filter(isGuildAdmin); }
export async function canManageGuild(guildId: string, session?: unknown) { return (await managedGuilds(session)).some(g => g.id === guildId); }
export async function canAccessGuild(guildId: string, session?: unknown) { return (await memberGuilds(session)).some(g => g.id === guildId); }
