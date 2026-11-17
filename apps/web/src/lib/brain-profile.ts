import { db } from "@nexa/database";
import crypto from "node:crypto";

export const DEFAULT_PROFILE_ID = "boss";

export type BrainProfileRecord = {
  id: string;
  callerTitle: string;
  favoriteTracks: unknown[];
  favoriteGenres: string[];
  customTriggers: unknown[];
  facts: string[];
  notes: unknown[];
};

export function parseJsonArr<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function getOrCreateBrainProfile(): Promise<BrainProfileRecord> {
  const hasTyped = Boolean((db as unknown as { aIBrainProfile?: unknown }).aIBrainProfile);
  if (hasTyped) {
    const existing = await db.aIBrainProfile.findUnique({ where: { id: DEFAULT_PROFILE_ID } });
    if (existing) {
      return {
        id: existing.id,
        callerTitle: existing.callerTitle,
        favoriteTracks: parseJsonArr(existing.favoriteTracks),
        favoriteGenres: parseJsonArr<string>(existing.favoriteGenres),
        customTriggers: parseJsonArr(existing.customTriggers),
        facts: parseJsonArr<string>(existing.facts),
        notes: parseJsonArr(existing.notes),
      };
    }
    const created = await db.aIBrainProfile.create({
      data: {
        id: DEFAULT_PROFILE_ID,
        callerTitle: "บอส",
        favoriteTracks: [],
        favoriteGenres: [],
        customTriggers: [],
        facts: [],
        notes: [],
      },
    });
    return {
      id: created.id,
      callerTitle: created.callerTitle,
      favoriteTracks: [],
      favoriteGenres: [],
      customTriggers: [],
      facts: [],
      notes: [],
    };
  }

  const rows = (await db.$queryRawUnsafe(
    "SELECT id, callerTitle, favoriteTracks, favoriteGenres, customTriggers, facts, notes FROM AIBrainProfile WHERE id = ? LIMIT 1",
    DEFAULT_PROFILE_ID,
  )) as Array<Record<string, unknown>>;

  if (rows[0]) {
    const r = rows[0];
    return {
      id: String(r.id ?? DEFAULT_PROFILE_ID),
      callerTitle: String(r.callerTitle ?? "บอส"),
      favoriteTracks: parseJsonArr(r.favoriteTracks),
      favoriteGenres: parseJsonArr<string>(r.favoriteGenres),
      customTriggers: parseJsonArr(r.customTriggers),
      facts: parseJsonArr<string>(r.facts),
      notes: parseJsonArr(r.notes),
    };
  }

  await db.$executeRawUnsafe(
    "INSERT IGNORE INTO AIBrainProfile (id, callerTitle, favoriteTracks, favoriteGenres, customTriggers, facts, notes, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3))",
    DEFAULT_PROFILE_ID,
    "บอส",
    "[]",
    "[]",
    "[]",
    "[]",
    "[]",
  );
  return {
    id: DEFAULT_PROFILE_ID,
    callerTitle: "บอส",
    favoriteTracks: [],
    favoriteGenres: [],
    customTriggers: [],
    facts: [],
    notes: [],
  };
}

export async function updateBrainProfile(patch: Partial<BrainProfileRecord>): Promise<BrainProfileRecord> {
  const cur = await getOrCreateBrainProfile();
  const next: BrainProfileRecord = {
    id: DEFAULT_PROFILE_ID,
    callerTitle: patch.callerTitle ?? cur.callerTitle,
    favoriteTracks: patch.favoriteTracks ?? cur.favoriteTracks,
    favoriteGenres: patch.favoriteGenres ?? cur.favoriteGenres,
    customTriggers: patch.customTriggers ?? cur.customTriggers,
    facts: patch.facts ?? cur.facts,
    notes: patch.notes ?? cur.notes,
  };

  const hasTyped = Boolean((db as unknown as { aIBrainProfile?: unknown }).aIBrainProfile);
  if (hasTyped) {
    await db.aIBrainProfile.update({
      where: { id: DEFAULT_PROFILE_ID },
      data: {
        callerTitle: next.callerTitle,
        favoriteTracks: next.favoriteTracks as object,
        favoriteGenres: next.favoriteGenres as object,
        customTriggers: next.customTriggers as object,
        facts: next.facts as object,
        notes: next.notes as object,
      },
    });
  } else {
    await db.$executeRawUnsafe(
      "UPDATE AIBrainProfile SET callerTitle = ?, favoriteTracks = ?, favoriteGenres = ?, customTriggers = ?, facts = ?, notes = ?, updatedAt = NOW(3) WHERE id = ?",
      next.callerTitle,
      JSON.stringify(next.favoriteTracks),
      JSON.stringify(next.favoriteGenres),
      JSON.stringify(next.customTriggers),
      JSON.stringify(next.facts),
      JSON.stringify(next.notes),
      DEFAULT_PROFILE_ID,
    );
  }
  return next;
}

export async function recordInteractionLog(entry: {
  query: string;
  response: string;
  intentType: string;
  source?: string;
  latencyMs?: number;
}) {
  const hasTyped = Boolean((db as unknown as { aIInteractionLog?: unknown }).aIInteractionLog);
  if (hasTyped) {
    await db.aIInteractionLog.create({
      data: {
        profileId: DEFAULT_PROFILE_ID,
        query: entry.query.slice(0, 2000),
        response: entry.response.slice(0, 2000),
        intentType: entry.intentType,
        source: entry.source ?? "direct",
        latencyMs: entry.latencyMs ?? 0,
      },
    });
  } else {
    await db.$executeRawUnsafe(
      "INSERT INTO AIInteractionLog (id, profileId, query, response, intentType, source, latencyMs, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3))",
      crypto.randomUUID(),
      DEFAULT_PROFILE_ID,
      entry.query.slice(0, 2000),
      entry.response.slice(0, 2000),
      entry.intentType,
      entry.source ?? "direct",
      entry.latencyMs ?? 0,
    );
  }
}

export async function computeBrainAnalytics() {
  const profile = await getOrCreateBrainProfile();
  const hasTyped = Boolean((db as unknown as { aIInteractionLog?: unknown }).aIInteractionLog);
  const logs = hasTyped
    ? await db.aIInteractionLog.findMany({
        where: { profileId: DEFAULT_PROFILE_ID },
        orderBy: { createdAt: "desc" },
        take: 100,
      })
    : ((await db.$queryRawUnsafe(
        "SELECT id, intentType, latencyMs, source, createdAt FROM AIInteractionLog WHERE profileId = ? ORDER BY createdAt DESC LIMIT 100",
        DEFAULT_PROFILE_ID,
      )) as Array<{ intentType: string; latencyMs: number }>);

  const totalInteractions = logs.length;
  const latencies = logs.map(l => Number(l.latencyMs ?? 0)).filter(ms => ms > 0);
  const avgLatencyMs = latencies.length
    ? Math.round(latencies.reduce((sum, n) => sum + n, 0) / latencies.length)
    : 0;
  const fastestMs = latencies.length ? Math.min(...latencies) : 0;

  const intentBreakdown: Record<string, number> = {};
  for (const l of logs) {
    intentBreakdown[l.intentType] = (intentBreakdown[l.intentType] ?? 0) + 1;
  }

  const tracks = profile.favoriteTracks as Array<{ title?: string; query: string; count: number }>;
  const topSong = tracks[0] ? `${tracks[0].title ?? tracks[0].query} (${tracks[0].count} ครั้ง)` : "ยังไม่มี";

  let statusComment = "ประสิทธิภาพตอบสนองไวมากระดับเรียลไทม์ค่ะบอส";
  if (avgLatencyMs > 1500) {
    statusComment = "ความเร็วเฉลี่ยค่อนข้างสูงจากการรอเครือข่ายภายนอก ระบบกำลังเร่งความเร็วผ่านฐานข้อมูลตรงให้ค่ะบอส";
  } else if (totalInteractions === 0) {
    statusComment = "ฐานข้อมูลพร้อมจดบันทึกและวิเคราะห์การสนทนาให้บอสแล้วค่ะ";
  }

  return {
    totalInteractions,
    avgLatencyMs,
    fastestMs,
    intentBreakdown,
    topSong,
    factsCount: profile.facts.length,
    notesCount: profile.notes.length,
    triggersCount: profile.customTriggers.length,
    summaryText: `ผลวิเคราะห์จากฐานข้อมูลค่ะบอส มีการบันทึกการคุยทั้งหมด ${totalInteractions} ครั้ง ความเร็วตอบกลับเฉลี่ย ${avgLatencyMs} มิลลิวินาที เร็วสุด ${fastestMs} มิลลิวินาที ความจำที่จดไว้ ${profile.facts.length} เรื่อง โน้ต ${profile.notes.length} รายการ และเพลงที่เปิดบ่อยสุดคือ ${topSong} ${statusComment}`,
  };
}
