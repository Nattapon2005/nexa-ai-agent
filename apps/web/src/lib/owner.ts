import fs from "node:fs";
import path from "node:path";

let cachedOwnerId: string | null = null;
let lastReadTime = 0;

export function getOwnerDiscordId(): string {
  const fromEnv = process.env.OWNER_DISCORD_ID?.trim();
  if (fromEnv) return fromEnv;

  const now = Date.now();
  if (cachedOwnerId !== null && now - lastReadTime < 5000) {
    return cachedOwnerId;
  }

  try {
    const candidatePaths = [
      path.resolve(process.cwd(), ".env.local"),
      path.resolve(process.cwd(), ".env"),
      path.resolve(process.cwd(), "../../.env.local"),
      path.resolve(process.cwd(), "../../.env"),
    ];
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        const content = fs.readFileSync(p, "utf-8");
        const match = content.match(/^OWNER_DISCORD_ID=["']?([0-9]+)["']?/m);
        if (match?.[1]) {
          cachedOwnerId = match[1].trim();
          lastReadTime = now;
          return cachedOwnerId;
        }
      }
    }
  } catch {}

  return "853481537404141608";
}

export function isSystemAdminId(discordUserId?: string | null): boolean {
  if (!discordUserId) return false;
  const ownerId = getOwnerDiscordId();
  if (ownerId && discordUserId === ownerId) return true;
  const extraAdmins = (process.env.ADMIN_DISCORD_IDS ?? "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
  return extraAdmins.includes(discordUserId);
}

export function isLocalHostRequest(request?: Request): boolean {
  if (!request) return true;
  if (request.headers.get("x-nexa-guest") === "1") return false;
  try {
    const url = new URL(request.url);
    if (url.searchParams.get("guest") === "1") return false;
    const forwarded = request.headers.get("x-forwarded-for");
    if (forwarded && !/^(127\.0\.0\.1|::1|localhost)$/i.test(forwarded.split(",")[0]?.trim() ?? "")) {
      return false;
    }
    return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
  } catch {
    return false;
  }
}

export function resolveCallerAuth(
  session: { user?: { name?: string | null } | null; discordUserId?: string } | null,
  request?: Request,
): {
  isOwner: boolean;
  role: "owner" | "member" | "guest";
  callerTitle: string;
  userName: string;
  discordUserId: string | null;
} {
  const ownerDiscordId = getOwnerDiscordId();
  const discordUserId = session?.discordUserId ?? null;
  const callerName = session?.user?.name?.trim() || "";

  let isOwner = false;
  if (ownerDiscordId) {
    // Zero-Trust Security: When an OWNER_DISCORD_ID is configured,
    // owner status requires an authenticated Discord session matching the exact owner snowflake.
    // Anonymous/unauthenticated requests can never assume owner privileges.
    isOwner = Boolean(discordUserId && discordUserId === ownerDiscordId);
  } else {
    // Unconfigured fallback (only for local single-user testing before setting OWNER_DISCORD_ID)
    isOwner = isLocalHostRequest(request);
  }

  const role = isOwner ? "owner" : discordUserId ? "member" : "guest";
  const callerTitle = isOwner ? "บอส" : callerName ? `คุณ ${callerName}` : "สมาชิกทั่วไป";

  return {
    isOwner,
    role,
    callerTitle,
    userName: isOwner ? callerName || "Nutto" : callerName,
    discordUserId,
  };
}
