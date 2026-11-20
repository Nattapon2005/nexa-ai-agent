import { db } from "@nexa/database";
import { redis } from "@/lib/redis";

export type RegisteredWebUser = {
  id: string;
  name: string;
  avatar: string | null;
  firstLoginAt: number;
  lastLoginAt: number;
  loginCount: number;
};

const REGISTRY_KEY = "nexa:users:registry";
const memoryRegistry = new Map<string, RegisteredWebUser>();

export async function recordWebUserLogin(input: {
  id: string;
  name: string;
  avatar: string | null;
}): Promise<void> {
  const id = input.id.trim();
  if (!id) return;
  const now = Date.now();
  const cleanName = (input.name || "Discord User").trim().slice(0, 80);
  const cleanAvatar = input.avatar ? input.avatar.slice(0, 512) : null;

  let existing = memoryRegistry.get(id) ?? null;
  try {
    const raw = await Promise.race([
      redis.hget(REGISTRY_KEY, id),
      new Promise<string | null>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1000)),
    ]);
    if (raw) {
      existing = JSON.parse(raw) as RegisteredWebUser;
    }
  } catch {}

  const record: RegisteredWebUser = {
    id,
    name: cleanName,
    avatar: cleanAvatar,
    firstLoginAt: existing?.firstLoginAt ?? now,
    lastLoginAt: now,
    loginCount: (existing?.loginCount ?? 0) + 1,
  };

  memoryRegistry.set(id, record);

  try {
    await Promise.race([
      redis.hset(REGISTRY_KEY, id, JSON.stringify(record)),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1000)),
    ]);
  } catch {}

  // Also sync to MySQL User table when external DB is connected
  try {
    await db.user.upsert({
      where: { id },
      create: { id, name: cleanName, avatar: cleanAvatar },
      update: { name: cleanName, avatar: cleanAvatar },
    });
  } catch {
    // External MySQL may be offline on cloud free tier; Redis holds the record safely
  }
}

export async function listRegisteredWebUsers(): Promise<RegisteredWebUser[]> {
  const merged = new Map<string, RegisteredWebUser>();
  for (const [id, u] of memoryRegistry.entries()) {
    merged.set(id, u);
  }

  try {
    const rawAll = await Promise.race([
      redis.hgetall(REGISTRY_KEY),
      new Promise<Record<string, string>>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
    ]);
    for (const [id, json] of Object.entries(rawAll)) {
      try {
        const parsed = JSON.parse(json) as RegisteredWebUser;
        if (parsed?.id) merged.set(id, parsed);
      } catch {}
    }
  } catch {}

  return Array.from(merged.values()).sort((a, b) => b.lastLoginAt - a.lastLoginAt);
}

export async function deleteRegisteredWebUser(userId: string): Promise<void> {
  memoryRegistry.delete(userId);
  try {
    await Promise.race([
      redis.hdel(REGISTRY_KEY, userId),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1000)),
    ]);
  } catch {}
}

