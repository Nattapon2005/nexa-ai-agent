export type LyricLine = {
  timeMs: number;
  text: string;
};

export type LyricsResult = {
  status: "synced" | "plain" | "not_found";
  lines: LyricLine[];
  plain: string | null;
};

const lyricsCache = new Map<string, LyricsResult>();

/**
 * Strip YouTube clutter such as "(Official MV)", "[Lyrics]", "ft.", "feat.", "4K", "- Topic", etc.
 */
export function cleanTrackMetadata(rawTitle: string, rawArtist: string): {
  trackName: string;
  artistName: string;
  primaryArtist: string;
  bareTrackName: string;
  fallbackQuery: string;
} {
  let title = rawTitle || "";
  let artist = rawArtist || "";

  // Remove common YouTube / Bilibili bracket/parenthesis clutter (including [IN MY ROOM SESSION], 【中字】, etc.)
  const noisePatterns: RegExp[] = [
    /\([^)]*\b(?:official|lyric|lyrics|mv|m\/v|audio|music\s*video|visualizer|live|session|performance|acoustic|special|ver\.?|version|hd|4k|hq|remaster(?:ed)?|ost|original\s*soundtrack)\b[^)]*\)/gi,
    /\[[^\]]*\b(?:official|lyric|lyrics|mv|m\/v|audio|music\s*video|visualizer|live|session|performance|acoustic|special|ver\.?|version|hd|4k|hq|remaster(?:ed)?|ost|original\s*soundtrack)\b[^\]]*\]/gi,
    /\([^)]*(?:ซับไทย|เนื้อเพลง|เพลงประกอบ|แสดงสด|ห้องนอน)[^)]*\)/gi,
    /\[[^\]]*(?:ซับไทย|เนื้อเพลง|เพลงประกอบ|แสดงสด|ห้องนอน)[^\]]*\]/gi,
    /【[^】]*】/g,
    /（[^）]*(?:中字|泰文|音译|歌词|MV|Official)[^）]*）/gi,
    /\(\s*(?:ft\.?|feat\.?|featuring|prod\.?\s*by|produced\s*by)[^)]*\)/gi,
    /\[\s*(?:ft\.?|feat\.?|featuring|prod\.?\s*by|produced\s*by)[^\]]*\]/gi,
    /\b(?:ft\.?|feat\.?|featuring|prod\.?\s*by)\s+[^-|/()[\]]+/gi,
    /\b(?:official\s+music\s+video|official\s+mv|official\s+video|official\s+audio|lyric\s+video|lyrics\s+video)\b/gi,
  ];

  for (const regex of noisePatterns) {
    title = title.replace(regex, " ");
  }

  // Clean trailing separators or pipes often used in YouTube titles (e.g. "Song | Official MV")
  title = title.replace(/\s*[|｜/]\s*.*$/, " ");

  // Clean artist channel suffixes
  artist = artist
    .replace(/\s*-\s*topic$/i, "")
    .replace(/vevo$/i, "")
    .replace(/\s*official(?:\s*channel)?$/i, "")
    .trim();

  // Collapse multiple spaces
  title = title.replace(/\s+/g, " ").trim();

  // Check if title has "Artist - Track" format
  let trackName = title;
  let artistName = artist;

  const dashSplit = title.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    const left = dashSplit[0]!.trim();
    const right = dashSplit.slice(1).join(" - ").trim();
    if (
      left &&
      right &&
      (!artistName ||
        artistName.toLowerCase().includes(left.toLowerCase()) ||
        left.toLowerCase().includes(artistName.toLowerCase()))
    ) {
      artistName = left;
      trackName = right;
    } else if (left && right) {
      trackName = right;
      if (!artistName || /^youtube|bilibili|soundcloud$/i.test(artistName)) artistName = left;
    }
  }

  // Final cleanup of quotes around track title
  trackName = trackName.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim() || rawTitle.trim();
  artistName = artistName.trim();

  // Extract primary artist before collab separators ("GAVIN:D x Violette Wautier" -> "GAVIN:D")
  const primaryArtist =
    artistName
      .split(/\s+(?:x|×|&|feat\.?|ft\.?|with|,)\s+/i)[0]
      ?.trim() || artistName;

  // Bare track name without secondary parenthetical translation (e.g. "อย่ามากกว่าฉันก็พอ (Jealous)" -> "อย่ามากกว่าฉันก็พอ")
  const bareTrackName = trackName.replace(/\s*\([^)]+\)\s*$/g, "").replace(/\s*（[^）]+）\s*$/g, "").trim() || trackName;

  const fallbackQuery = [bareTrackName, primaryArtist].filter(Boolean).join(" ").trim();

  return {
    trackName,
    artistName,
    primaryArtist,
    bareTrackName,
    fallbackQuery,
  };
}

/**
 * Parse LRC formatted string into sorted timestamped lines.
 */
export function parseLrc(lrc: string): LyricLine[] {
  if (!lrc || typeof lrc !== "string") return [];

  const lines: LyricLine[] = [];
  const rawLines = lrc.split(/\r?\n/);
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of rawLines) {
    const matches = Array.from(rawLine.matchAll(timeTagRegex));
    if (matches.length === 0) continue;

    const text = rawLine.replace(timeTagRegex, "").trim();
    if (!text) continue;

    for (const match of matches) {
      const minutes = parseInt(match[1] ?? "0", 10);
      const seconds = parseInt(match[2] ?? "0", 10);
      const fractionRaw = match[3] ?? "0";
      const fractionMs =
        fractionRaw.length === 1
          ? parseInt(fractionRaw, 10) * 100
          : fractionRaw.length === 2
            ? parseInt(fractionRaw, 10) * 10
            : parseInt(fractionRaw.slice(0, 3), 10);

      const timeMs = minutes * 60_000 + seconds * 1_000 + fractionMs;
      if (Number.isFinite(timeMs) && timeMs >= 0) {
        lines.push({ timeMs, text });
      }
    }
  }

  lines.sort((a, b) => a.timeMs - b.timeMs);
  return lines;
}

type LrcLibItem = {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
};

function pickBestCandidate(items: LrcLibItem[], targetDurationSec: number): LyricsResult | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  // Prefer items with syncedLyrics and closest duration
  const withSynced = items.filter(item => typeof item.syncedLyrics === "string" && item.syncedLyrics.trim().length > 0);
  if (withSynced.length > 0) {
    withSynced.sort((a, b) => {
      if (targetDurationSec <= 0) return 0;
      const diffA = Math.abs((a.duration ?? targetDurationSec) - targetDurationSec);
      const diffB = Math.abs((b.duration ?? targetDurationSec) - targetDurationSec);
      return diffA - diffB;
    });
    for (const candidate of withSynced) {
      const parsed = parseLrc(candidate.syncedLyrics!);
      if (parsed.length > 0) {
        return { status: "synced", lines: parsed, plain: candidate.plainLyrics ?? null };
      }
    }
  }

  // Fallback to plainLyrics if no synced LRC is available
  const withPlain = items.find(item => typeof item.plainLyrics === "string" && item.plainLyrics.trim().length > 0);
  if (withPlain && withPlain.plainLyrics) {
    const plainLines = withPlain.plainLyrics
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
      .map((text, idx) => ({ timeMs: idx * 3500, text }));
    return {
      status: "plain",
      lines: plainLines,
      plain: withPlain.plainLyrics,
    };
  }

  return null;
}

/**
 * Fetch synced LRC lyrics from LRCLIB using cleaned track title, artist, and duration.
 * Never throws; returns status: "not_found" when unavailable.
 */
export async function fetchSyncedLyrics(
  rawTitle: string,
  rawArtist: string,
  durationMs: number,
  signal?: AbortSignal,
): Promise<LyricsResult> {
  const cacheKey = `${rawTitle.trim().toLowerCase()}::${rawArtist.trim().toLowerCase()}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached) return cached;

  const { trackName, artistName, primaryArtist, bareTrackName, fallbackQuery } = cleanTrackMetadata(rawTitle, rawArtist);
  const durationSec = durationMs > 0 ? Math.round(durationMs / 1000) : 0;

  try {
    // 1. Try exact/fuzzy get endpoint with (trackName, artistName) and (bareTrackName, primaryArtist)
    const artistPairs = Array.from(new Set([artistName, primaryArtist].filter(Boolean)));
    const titlePairs = Array.from(new Set([trackName, bareTrackName].filter(Boolean)));
    for (const tName of titlePairs) {
      for (const aName of artistPairs) {
        const params = new URLSearchParams({
          track_name: tName,
          artist_name: aName,
        });
        if (durationSec > 0) {
          params.set("duration", String(durationSec));
        }
        const getRes = await fetch(`https://lrclib.net/api/get?${params.toString()}`, { signal });
        if (getRes.ok) {
          const item = (await getRes.json()) as LrcLibItem;
          const picked = pickBestCandidate([item], durationSec);
          if (picked) {
            lyricsCache.set(cacheKey, picked);
            return picked;
          }
        }
      }
    }

    // 2. Try search endpoint with track_name & primaryArtist / artistName
    for (const tName of titlePairs) {
      for (const aName of [...artistPairs, ""]) {
        const searchParams = new URLSearchParams({ track_name: tName });
        if (aName) searchParams.set("artist_name", aName);
        const searchRes = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, { signal });
        if (searchRes.ok) {
          const list = (await searchRes.json()) as LrcLibItem[];
          const picked = pickBestCandidate(list, durationSec);
          if (picked) {
            lyricsCache.set(cacheKey, picked);
            return picked;
          }
        }
      }
    }

    // 3. Fallback search by query `q`
    const queriesToTry = Array.from(new Set([fallbackQuery, bareTrackName, trackName].filter(Boolean)));
    for (const q of queriesToTry) {
      const qRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { signal });
      if (qRes.ok) {
        const list = (await qRes.json()) as LrcLibItem[];
        const picked = pickBestCandidate(list, durationSec);
        if (picked) {
          lyricsCache.set(cacheKey, picked);
          return picked;
        }
      }
    }
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw err;
    }
    // Fail gracefully on network or parse error
  }

  const notFound: LyricsResult = { status: "not_found", lines: [], plain: null };
  lyricsCache.set(cacheKey, notFound);
  return notFound;
}
