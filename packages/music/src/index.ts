import type { PlayerState, Track, LoopMode } from "@nexa/shared";
import { emptyState } from "@nexa/shared";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);
const trackCache = new Map<string, Track>();
function cacheTrack(track: Track): Track {
  if (trackCache.size >= 500) trackCache.delete(trackCache.keys().next().value!);
  trackCache.set(`${track.source}:${track.id}`, track);
  return track;
}
export function ytDlpPath(): string {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  const binName = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const candidate = path.resolve(process.cwd(), `../../.tools/${binName}`);
  if (existsSync(candidate)) return candidate;
  const rootCandidate = path.resolve(process.cwd(), `.tools/${binName}`);
  return existsSync(rootCandidate) ? rootCandidate : "yt-dlp";
}

/**
 * Resolves YouTube Netscape cookies file path from:
 * 1. YT_COOKIES_FILE env var
 * 2. Render Secret Files mounts (/etc/secrets/cookies.txt, /etc/secrets/yt-cookies.txt)
 * 3. Local root cookies.txt
 * 4. YT_COOKIES env var (raw text or base64) written to tmpdir
 */
export function getYtCookiesPath(): string | null {
  if (process.env.YT_COOKIES_FILE && existsSync(process.env.YT_COOKIES_FILE)) {
    return process.env.YT_COOKIES_FILE;
  }

  const secretCandidates = [
    "/etc/secrets/cookies.txt",
    "/etc/secrets/yt-cookies.txt",
    "/etc/secrets/youtube.com_cookies.txt",
    path.resolve(process.cwd(), "cookies.txt"),
    path.resolve(process.cwd(), "../../cookies.txt"),
  ];

  for (const sp of secretCandidates) {
    if (existsSync(sp)) {
      try {
        const stats = statSync(sp);
        if (stats.size > 20) return sp;
      } catch {}
    }
  }

  const raw = process.env.YT_COOKIES?.trim();
  if (!raw) return null;

  try {
    let cookieContent = raw;
    // Decode if base64 encoded
    if (!raw.includes("\n") && !raw.includes("\t") && raw.length > 50 && !raw.startsWith("#")) {
      try {
        const decoded = Buffer.from(raw, "base64").toString("utf8");
        if (decoded.includes("youtube.com") || decoded.includes("HttpOnly")) {
          cookieContent = decoded;
        }
      } catch {}
    }
    // Handle escaped newlines from web dashboard input
    if (cookieContent.includes("\\n") && !cookieContent.includes("\n")) {
      cookieContent = cookieContent.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
    }

    const cookiePath = path.join(tmpdir(), "nexa-yt-cookies.txt");
    writeFileSync(cookiePath, cookieContent, "utf8");
    return cookiePath;
  } catch {
    return null;
  }
}

export function youtubeVideoId(input: string): string | null {
  let url: URL;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  let id: string | undefined;
  if (host === "youtu.be") id = url.pathname.split("/")[1];
  else if (["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(host)) {
    if (url.pathname === "/watch") id = url.searchParams.get("v") ?? undefined;
    else if (/^\/(shorts|live|embed)\//.test(url.pathname)) id = url.pathname.split("/")[2];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

function cleanSongTitleForLookup(title: string): string {
  return (
    title
      .replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）/g, " ")
      .replace(/\|.*$/g, " ")
      .replace(/\b(official\s*(music\s*)?video|mv|m\/v|lyrics?|audio|hd|4k|visualizer)\b/gi, " ")
      .replace(/[-–—]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || title
  );
}

async function lookupDurationByTitle(rawTitle: string): Promise<number> {
  const q = cleanSongTitleForLookup(rawTitle);
  if (!q) return 0;
  const hyphenParts = rawTitle
    .replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）|\|.*$/g, " ")
    .split(/[-–—]/)
    .map(s => s.trim())
    .filter(s => s.length >= 2);
  const songOnly = hyphenParts.length >= 2 ? hyphenParts[hyphenParts.length - 1]! : "";
  const terms = songOnly && songOnly.toLowerCase() !== q.toLowerCase() ? [q, songOnly] : [q];

  for (const term of terms) {
    try {
      const itunesUrl = new URL("https://itunes.apple.com/search");
      itunesUrl.searchParams.set("term", term);
      itunesUrl.searchParams.set("entity", "song");
      itunesUrl.searchParams.set("limit", "1");
      const res = await fetch(itunesUrl, { signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const data = (await res.json()) as { results?: Array<{ trackTimeMillis?: number }> };
        const ms = Number(data.results?.[0]?.trackTimeMillis ?? 0);
        if (ms > 0) return ms;
      }
    } catch {
      // try deezer
    }
    try {
      const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=1`, {
        signal: AbortSignal.timeout(2000),
      });
      if (dzRes.ok) {
        const data = (await dzRes.json()) as { data?: Array<{ duration?: number }> };
        const sec = Number(data.data?.[0]?.duration ?? 0);
        if (sec > 0) return sec * 1000;
      }
    } catch {
      // ignore
    }
  }
  return 0;
}

const UNOFFICIAL_VARIANT_PATTERN =
  /\b(cover|covered\s+by|ai\s+cover|fanmade|fan\s*made|tribute|parody|karaoke|instrumental|backing\s+track|off\s*vocal|minus\s*one|remix|bootleg|mashup|flip|vip\s+mix|sped\s*up|speed\s*up|slowed|reverb|nightcore|daycore|8d|16d|bass\s*boost(?:ed)?|pitched|3cha|dj|reaction|tutorial|chord|1\s*hour|1\s*hr|10\s*hours)\b|โคฟเวอร์|คัฟเวอร์|ร้องใหม่|ร้องโดย|คาราโอเกะ|ดนตรีสด|สายย่อ|3\s*ช่า|สามช่า|รถแห่|แดนซ์|ดีเจ|โจ๊ะ|เบสหนัก|สโลว์|เร่งสปีด|แปลงเพลง|สอนเล่น|คอร์ด/i;

const LIVE_OR_ACOUSTIC_PATTERN =
  /\b(live|concert|session|acoustic|piano\s+ver|guitar\s+ver|unplugged)\b|แสดงสด|คอนเสิร์ต|อะคูสติก/i;

const COMPILATION_PATTERN =
  /\b(playlist|compilation|nonstop|non-stop|full\s+album|1\s*hour|1\s*hr|2\s*hours)\b|รวมเพลง|ฟังยาวๆ|ไม่มีโฆษณา/i;

export function isUnofficialVariantQuery(query: string): boolean {
  return UNOFFICIAL_VARIANT_PATTERN.test(query);
}

export type YouTubeSearchCandidate = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  isVerifiedArtist?: boolean;
  isVerified?: boolean;
};

/**
 * Scores a YouTube search result so genuine Official / Original Artist tracks rank #1,
 * while covers, DJ remixes, pitch-shifted/sped-up edits, karaoke, and random reuploads are demoted.
 * Higher score = better match.
 */
export function scoreYouTubeSearchCandidate(candidate: YouTubeSearchCandidate, rawQuery: string): number {
  const query = rawQuery.toLowerCase().trim();
  const title = candidate.title.toLowerCase();
  const artist = candidate.artist.toLowerCase();
  const fullCand = `${title} ${artist}`;

  const wantsVariant = UNOFFICIAL_VARIANT_PATTERN.test(query);
  const wantsLive = LIVE_OR_ACOUSTIC_PATTERN.test(query);
  const wantsCompilation = COMPILATION_PATTERN.test(query);

  let score = 100;

  // 1. Official channel & studio master boosts
  const isTopicChannel = /-\s*topic$/i.test(candidate.artist.trim());
  const isVevoOrOfficialChannel = /vevo$|\bofficial\b|\brecords\b|\bentertainment\b|\bmusic\b/i.test(candidate.artist.trim());

  if (candidate.isVerifiedArtist) score += 65;
  if (isTopicChannel) score += 60;
  if (candidate.isVerified) score += 30;
  if (isVevoOrOfficialChannel) score += 22;

  if (/\bofficial\s+audio\b/i.test(candidate.title)) score += 35;
  else if (/\bofficial\s+(?:music\s+)?video\b|\bofficial\s+mv\b|\bm\/v\b/i.test(candidate.title)) score += 28;
  else if (/\bofficial\s+lyric/i.test(candidate.title)) score += 18;

  // 2. Penalize covers, remixes, sped-up/slowed, karaoke, and reuploads when user didn't ask for them
  if (!wantsVariant) {
    if (UNOFFICIAL_VARIANT_PATTERN.test(candidate.title)) score -= 160;
    if (UNOFFICIAL_VARIANT_PATTERN.test(candidate.artist) && !candidate.isVerifiedArtist && !isTopicChannel) {
      score -= 110;
    }
  }

  if (!wantsLive && LIVE_OR_ACOUSTIC_PATTERN.test(candidate.title)) {
    score -= 45;
  }

  // 3. Penalize Shorts (<45s) and long compilations (>15m) unless explicitly requested
  if (candidate.durationMs > 0 && candidate.durationMs < 45_000) {
    score -= 130;
  } else if (!wantsCompilation && candidate.durationMs > 900_000) {
    score -= 150;
  } else if (candidate.durationMs >= 90_000 && candidate.durationMs <= 480_000) {
    score += 15;
  }

  // 4. Token recall between user's query and candidate title + channel
  const stopWords = new Set(["เพลง", "เปิดเพลง", "ฟังเพลง", "official", "mv", "video", "audio", "lyrics", "lyric", "the", "and"]);
  const queryTokens = query
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(t => t.length >= 2 && !stopWords.has(t));

  if (queryTokens.length > 0) {
    let matched = 0;
    for (const tok of queryTokens) {
      if (fullCand.includes(tok)) matched++;
    }
    const ratio = matched / queryTokens.length;
    score += Math.round(ratio * 55);
    if (ratio < 0.4) score -= 120;
  }

  return score;
}

export type SoundCloudCandidateInput = {
  title: string;
  duration: number;
  policy?: string;
  publisher_metadata?: { artist?: string; release_title?: string };
  user?: { username?: string; verified?: boolean };
};

function normalizeScTokensText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_–—-]+/g, " ")
    .toLowerCase();
}

/**
 * Scores a SoundCloud track against a requested song so genuine full-length original songs win (< 85),
 * while unofficial covers, DJ/3Cha/SaiYor remixes, sped-up/slowed/nightcore edits, and wrong songs return 999.
 */
export function scoreSoundCloudCandidate(
  candidate: SoundCloudCandidateInput,
  targetTitle: string,
  targetArtist: string,
  targetDurationMs: number,
): number {
  const fullTarget = normalizeScTokensText(`${targetTitle} ${targetArtist}`);
  const candTitle = normalizeScTokensText(candidate.title);
  const candUser = normalizeScTokensText(candidate.user?.username ?? "");
  const candPubArtist = normalizeScTokensText(candidate.publisher_metadata?.artist ?? "");

  const hardVariantPattern =
    /\b(remix|bootleg|mashup|flip|vip\s+mix|slowed|reverb|sped\s*up|speed\s*up|nightcore|daycore|8d|16d|pitched|cover|covered|ai\s+cover|karaoke|instrumental|backing\s+track|off\s*vocal|frenchcore|hardstyle|3cha|1\s*hour|1\s*hr|10\s*hours)\b|ดีเจ|แดนซ์|สายย่อ|3\s*ช่า|สามช่า|รถแห่|โจ๊ะ|ตื๊ด|เบสหนัก|กระบะ|โคฟเวอร์|คัฟเวอร์|ร้องใหม่|ร้องโดย|แปลงเพลง|คาราโอเกะ|สโลว์|เร่งสปีด/i;

  const liveOrAcousticPattern =
    /\b(live|concert|session|acoustic|unplugged|piano\s+ver|guitar\s+ver)\b|แสดงสด|คอนเสิร์ต|อะคูสติก/i;

  let penalty = 0;
  const targetHasCjk = /[\u4e00-\u9fff]/.test(fullTarget);
  if (!hardVariantPattern.test(fullTarget)) {
    if (hardVariantPattern.test(candTitle)) return 999;
    if (hardVariantPattern.test(candUser) && !candidate.user?.verified) return 999;

    const brackets = candidate.title.toLowerCase().match(/\[(.*?)\]|\((.*?)\)|【(.*?)】|「(.*?)」|『(.*?)』|（(.*?)）/g) ?? [];
    for (const b of brackets) {
      const inner = normalizeScTokensText(b.slice(1, -1)).trim();
      if (
        inner &&
        !/official|audio|video|mv|m\/v|lyric|visual|original|remaster|ost|melt|live|session|中字|中泰|双语|音译|歌词|泰文|ซับไทย|เนื้อเพลง|แปลไทย/i.test(inner) &&
        !( !targetHasCjk && /[\u4e00-\u9fff]/.test(inner) ) &&
        !fullTarget.includes(inner)
      ) {
        penalty += 35;
      }
    }
  }

  if (!liveOrAcousticPattern.test(fullTarget) && liveOrAcousticPattern.test(candidate.title)) {
    penalty += 32;
  }

  const safeIgnore = new Set([
    "official",
    "visual",
    "visualizer",
    "audio",
    "music",
    "video",
    "mv",
    "lyrics",
    "lyric",
    "ft",
    "feat",
    "by",
    "the",
    "and",
    "x",
    "prod",
    "ost",
    "records",
    "entertainment",
    "channel",
    "topic",
    "youtube",
    "unknown",
  ]);

  const targetTokens = new Set(
    fullTarget
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(t => t.length >= 2 && !safeIgnore.has(t)),
  );

  const titleOnlyTokens = normalizeScTokensText(targetTitle)
    .replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）|\|.*$/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(t => t.length >= 2 && !safeIgnore.has(t));

  const rawArtistClean = normalizeScTokensText(
    targetArtist
      .replace(/\s*-\s*topic$/i, "")
      .replace(/vevo$/i, "")
      .replace(/\bofficial(?:\s*channel)?\b/gi, ""),
  );
  const artistTokens = rawArtistClean
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(t => t.length >= 2 && !safeIgnore.has(t) && t !== "และ");

  const candTokens = candTitle
    .replace(/「.*?」|『.*?』|【.*?】/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const candFull = `${candTitle} ${candUser} ${candPubArtist}`;

  const titleNoBrackets = targetTitle.replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）|\|.*$/g, " ");
  const hyphenParts = titleNoBrackets
    .split(/[-–—]/)
    .map(s => s.trim())
    .filter(s => s.length >= 2);
  const songPartTokens =
    hyphenParts.length >= 2
      ? normalizeScTokensText(hyphenParts[hyphenParts.length - 1]!)
          .replace(/[^\p{L}\p{N}\s]/gu, " ")
          .split(/\s+/)
          .filter(t => t.length >= 2 && !safeIgnore.has(t))
      : [];

  if (titleOnlyTokens.length > 0) {
    let matchedCount = 0;
    for (const tok of titleOnlyTokens) {
      if (candFull.includes(tok)) matchedCount++;
    }
    const recall = matchedCount / titleOnlyTokens.length;
    const songPartRecall =
      songPartTokens.length > 0
        ? songPartTokens.filter(tok => candFull.includes(tok)).length / songPartTokens.length
        : 0;
    const artistMatchedForRecall = artistTokens.length === 0 || artistTokens.some(tok => candFull.includes(tok));
    const effectiveRecall = songPartRecall >= 0.8 && artistMatchedForRecall ? Math.max(recall, songPartRecall) : recall;
    if (effectiveRecall < 0.55) return 999;
    if (effectiveRecall < 0.85) penalty += (1 - effectiveRecall) * 30;
  }

  if (artistTokens.length > 0) {
    const artistMatched = artistTokens.some(tok => candFull.includes(tok));
    if (!artistMatched) penalty += 38;
  }

  let extraWords = 0;
  for (const tok of candTokens) {
    if (tok.length < 2 || safeIgnore.has(tok)) continue;
    // Do not penalize CJK subtitle/translation tags on Bilibili when target song is non-CJK
    if (!targetHasCjk && /[\u4e00-\u9fff]/.test(tok)) continue;
    if (!targetTokens.has(tok) && ![...targetTokens].some(t => t.includes(tok) || tok.includes(t))) {
      extraWords++;
    }
  }
  penalty += extraWords * 12;

  if (targetDurationMs >= 60_000) {
    const diffSec = Math.abs(candidate.duration - targetDurationMs) / 1000;
    if (diffSec > 100) return 999;
    if (diffSec <= 20) penalty += diffSec * 0.5;
    else penalty += 10 + (diffSec - 20) * 0.4;
  }

  if (candidate.user?.verified) penalty = Math.max(0, penalty - 12);
  if (candPubArtist && artistTokens.some(tok => candPubArtist.includes(tok))) {
    penalty = Math.max(0, penalty - 10);
  }

  return penalty;
}

export async function youtubeTrack(id: string): Promise<Track | null> {
  if (!/^[\w-]{11}$/.test(id)) return null;
  const cached = trackCache.get(`youtube:${id}`);
  if (cached && cached.durationMs > 0) return { ...cached };
  const url = `https://www.youtube.com/watch?v=${id}`;

  // 1. Direct YouTube InnerTube Player API (IOS -> ANDROID_VR -> VISIONOS) — exact title, author, and real lengthSeconds
  const clientProfiles: Array<{ userAgent?: string; client: Record<string, unknown> }> = [
    {
      userAgent: "com.google.ios.youtube/20.03.02 (iPhone16,2; U; CPU iOS 18_2_1 like Mac OS X;)",
      client: {
        clientName: "IOS",
        clientVersion: "20.03.02",
        deviceMake: "Apple",
        deviceModel: "iPhone16,2",
        osName: "iPhone",
        osVersion: "18.2.1.22C161",
        hl: "th",
        gl: "TH",
      },
    },
    {
      client: {
        clientName: "ANDROID_VR",
        clientVersion: "1.60.19",
        deviceMake: "Oculus",
        deviceModel: "Quest 3",
        osName: "Android",
        osVersion: "12L",
        androidSdkVersion: 32,
        hl: "th",
        gl: "TH",
      },
    },
    {
      client: {
        clientName: "VISIONOS",
        clientVersion: "0.1",
        deviceMake: "Apple",
        deviceModel: "RealityDevice14,1",
        osName: "visionOS",
        osVersion: "1.0.21N307",
        hl: "th",
        gl: "TH",
      },
    },
  ];

  for (const profile of clientProfiles) {
    try {
      const ytRes = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(profile.userAgent ? { "User-Agent": profile.userAgent } : {}),
        },
        body: JSON.stringify({ videoId: id, context: { client: profile.client }, contentCheckOk: true, racyCheckOk: true }),
        signal: AbortSignal.timeout(3000),
      });
      if (ytRes.ok) {
        const ytData = (await ytRes.json()) as {
          videoDetails?: {
            videoId?: string;
            title?: string;
            author?: string;
            lengthSeconds?: string;
            isLiveContent?: boolean;
          };
        };
        const vd = ytData.videoDetails;
        if (vd?.videoId === id && vd.title && !vd.isLiveContent) {
          const lenSec = Number(vd.lengthSeconds ?? 0);
          if (lenSec > 0) {
            return cacheTrack({
              id,
              title: vd.title,
              artist: vd.author ?? "YouTube",
              artwork: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
              durationMs: lenSec * 1000,
              streamUrl: url,
              requestedBy: "",
              source: "youtube",
            });
          }
        }
      }
    } catch {}
  }

  // 2. yt-dlp metadata lookup (supports cookies & proxy when configured)
  try {
    const args = ["--no-playlist", "--dump-single-json", "--skip-download", "--no-warnings", "--no-check-certificates"];
    const cookies = getYtCookiesPath();
    if (cookies) args.push("--cookies", cookies);
    const ytProxy = process.env.YT_PROXY?.trim();
    if (ytProxy) args.push("--proxy", ytProxy);
    args.push(url);
    const {stdout} = await execFileAsync(ytDlpPath(), args, {timeout:4500,maxBuffer:2_000_000,windowsHide:true});
    const item = JSON.parse(stdout) as {id?:string;title?:string;uploader?:string;thumbnail?:string;duration?:number;live_status?:string};
    if (item.id === id && item.live_status !== "is_live") {
      return cacheTrack({id,title:item.title ?? "Untitled",artist:item.uploader ?? "YouTube",artwork:item.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,durationMs:Math.round((item.duration ?? 0)*1000),streamUrl:url,requestedBy:"",source:"youtube"});
    }
  } catch {}

  // 4. Last-resort oEmbed lookup
  try {
    const oembedRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
      signal: AbortSignal.timeout(3000),
    });
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
      const title = data.title ?? "YouTube Video";
      const durationMs = await lookupDurationByTitle(title);
      return cacheTrack({
        id,
        title,
        artist: data.author_name ?? "YouTube",
        artwork: data.thumbnail_url ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        durationMs: durationMs || 210_000,
        streamUrl: url,
        requestedBy: "",
        source: "youtube",
      });
    }
  } catch {}

  return null;
}

function parseDurationTextToMs(simpleText?: string): number {
  if (!simpleText) return 0;
  const parts = simpleText.trim().split(":").map(Number);
  if (!parts.length || parts.some(n => Number.isNaN(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
}

function extractVideoRenderersFromYoutubeData(data: unknown): YouTubeSearchCandidate[] {
  const contents = (data as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: Array<{ videoRenderer?: Record<string, unknown> }>;
              };
            }>;
          };
        };
      };
    };
  })?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;

  if (!Array.isArray(contents)) return [];
  const candidates: YouTubeSearchCandidate[] = [];

  for (const section of contents) {
    const items = section.itemSectionRenderer?.contents ?? [];
    for (const item of items) {
      const v = item.videoRenderer as {
        videoId?: string;
        title?: { runs?: Array<{ text?: string }> };
        ownerText?: { runs?: Array<{ text?: string }> };
        longBylineText?: { runs?: Array<{ text?: string }> };
        lengthText?: { simpleText?: string };
        ownerBadges?: Array<{ metadataBadgeRenderer?: { style?: string } }>;
        badges?: Array<{ metadataBadgeRenderer?: { style?: string } }>;
      } | undefined;

      if (!v?.videoId || !/^[\w-]{11}$/.test(v.videoId)) continue;
      const isLive = (v.badges ?? []).some(b => b.metadataBadgeRenderer?.style?.includes("LIVE"));
      if (isLive || !v.lengthText?.simpleText) continue;

      const title = v.title?.runs?.map(r => r.text).join("") ?? "";
      const artist =
        v.ownerText?.runs?.map(r => r.text).join("") ??
        v.longBylineText?.runs?.map(r => r.text).join("") ??
        "YouTube";
      if (!title) continue;

      const durationMs = parseDurationTextToMs(v.lengthText.simpleText);
      const badgeStyles = (v.ownerBadges ?? []).map(b => b.metadataBadgeRenderer?.style ?? "");
      const isVerifiedArtist = badgeStyles.some(s => s.includes("ARTIST"));
      const isVerified = isVerifiedArtist || badgeStyles.some(s => s.includes("VERIFIED"));

      candidates.push({
        id: v.videoId,
        title,
        artist,
        durationMs,
        isVerifiedArtist,
        isVerified,
      });
    }
  }
  return candidates;
}

async function innerTubeYouTubeSearch(term: string): Promise<YouTubeSearchCandidate[]> {
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
      body: JSON.stringify({
        query: term,
        context: {
          client: {
            clientName: "WEB",
            clientVersion: "2.20250101.00.00",
            hl: "th",
            gl: "TH",
          },
        },
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return extractVideoRenderersFromYoutubeData(data);
  } catch {
    return [];
  }
}

async function fallbackYouTubeHtmlSearch(term: string): Promise<YouTubeSearchCandidate[]> {
  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(term)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
    if (!match?.[1]) return [];
    return extractVideoRenderersFromYoutubeData(JSON.parse(match[1]));
  } catch {
    return [];
  }
}

export async function searchYouTubeTracks(query: string, count = 6): Promise<Track[]> {
  const term = query.trim().slice(0, 160);
  if (!term) return [];
  const limit = Math.min(count, 12);

  // 1. Fast Direct InnerTube Search (~250ms, works on cloud IPs & preserves Official Artist Channel badges!)
  let candidates = await innerTubeYouTubeSearch(term);

  // 2. HTML Search fallback
  if (candidates.length === 0) {
    candidates = await fallbackYouTubeHtmlSearch(term);
  }

  // 3. yt-dlp Search fallback
  if (candidates.length === 0) {
    try {
      const {stdout} = await execFileAsync(
        ytDlpPath(),
        ["--flat-playlist","--dump-single-json","--skip-download","--no-warnings","--no-check-certificates",`ytsearch${Math.max(limit * 2, 10)}:${term}`],
        {timeout:8000,maxBuffer:2_000_000,windowsHide:true}
      );
      const parsed = JSON.parse(stdout) as {entries?: Array<{id?:string;title?:string;uploader?:string;channel?:string;duration?:number;live_status?:string}>};
      for (const entry of parsed.entries ?? []) {
        const id = entry.id;
        if (!id || !/^[\w-]{11}$/.test(id) || entry.live_status === "is_live") continue;
        candidates.push({
          id,
          title: entry.title ?? "Untitled",
          artist: entry.uploader ?? entry.channel ?? "YouTube",
          durationMs: Math.round((entry.duration ?? 0) * 1000),
        });
      }
    } catch {}
  }

  if (candidates.length === 0) return [];

  // Rank candidates so Official Audio / Official Artist Channels / - Topic originals always beat covers & remixes!
  const ranked = candidates
    .map((cand, index) => ({
      cand,
      // Slight positional tie-breaker for top YouTube relevance when scores are close
      score: scoreYouTubeSearchCandidate(cand, term) - index * 2,
    }))
    .sort((a, b) => b.score - a.score);

  const seenIds = new Set<string>();
  const out: Track[] = [];
  for (const { cand } of ranked) {
    if (seenIds.has(cand.id)) continue;
    seenIds.add(cand.id);
    out.push(
      cacheTrack({
        id: cand.id,
        title: cand.title,
        artist: cand.artist.replace(/\s*-\s*Topic$/i, "").trim() || cand.artist,
        artwork: `https://i.ytimg.com/vi/${cand.id}/hqdefault.jpg`,
        durationMs: cand.durationMs,
        streamUrl: `https://www.youtube.com/watch?v=${cand.id}`,
        requestedBy: "",
        source: "youtube",
      }),
    );
    if (out.length >= limit) break;
  }
  return out;
}

async function resolveSpotifyLinkToYouTube(url: URL): Promise<Track | null> {
  if (url.hostname.toLowerCase() !== "open.spotify.com" || !url.pathname.includes("/track/")) return null;
  try {
    const oembedRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url.toString())}`, {
      signal: AbortSignal.timeout(3500),
    });
    let searchTerm = "";
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as { title?: string };
      if (data.title) searchTerm = `${data.title} Official Audio`;
    }
    if (!searchTerm) return null;
    const ytMatches = await searchYouTubeTracks(searchTerm, 3);
    return ytMatches[0] ?? null;
  } catch {
    return null;
  }
}

export async function resolveTrack(input: string): Promise<Track | null> {
  const trimmed = input.trim();
  const id = youtubeVideoId(trimmed);
  if (id) return youtubeTrack(id);
  let url: URL;
  try { url = new URL(trimmed); } catch { return (await searchTracks(trimmed, 1))[0] ?? null; }
  if (url.protocol !== "https:") return null;
  if (url.hostname.toLowerCase() === "open.spotify.com") {
    return resolveSpotifyLinkToYouTube(url);
  }
  if (["music.apple.com","itunes.apple.com"].includes(url.hostname.toLowerCase())) {
    const trackId = url.searchParams.get("i") ?? url.pathname.match(/\/id(\d+)/)?.[1];
    if (!trackId) return null;
    const appleTrack = await lookupTrack(trackId);
    if (!appleTrack) return null;
    const ytMatch = (await searchYouTubeTracks(`${appleTrack.artist} ${appleTrack.title} Official Audio`, 2))[0];
    return ytMatch ?? appleTrack;
  }
  if (["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"].includes(url.hostname.toLowerCase())) {
    try {
      const oembedRes = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url.toString())}`, {
        signal: AbortSignal.timeout(3500),
      });
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        if (data.title) {
          const ytMatch = (await searchYouTubeTracks(`${data.title} ${data.author_name ?? ""}`.trim(), 2))[0];
          if (ytMatch) return ytMatch;
          return {
            id: `sc-${Buffer.from(url.pathname).toString("base64url").slice(0, 16)}`,
            title: data.title,
            artist: data.author_name ?? "SoundCloud",
            artwork: data.thumbnail_url ?? null,
            durationMs: 210_000,
            streamUrl: url.toString(),
            requestedBy: "",
            source: "youtube",
          };
        }
      }
    } catch {}
  }
  if (["bilibili.com", "www.bilibili.com", "m.bilibili.com"].includes(url.hostname.toLowerCase())) {
    const bvid = url.pathname.match(/(BV[\w]+)/i)?.[1];
    if (bvid) {
      try {
        const viewRes = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Referer: "https://www.bilibili.com/",
            Cookie: "buvid3=nexa-music-bot-id",
          },
          signal: AbortSignal.timeout(3500),
        });
        if (viewRes.ok) {
          const data = (await viewRes.json()) as {
            data?: { title?: string; owner?: { name?: string }; pic?: string; duration?: number };
          };
          if (data.data?.title) {
            return {
              id: `bili-${bvid}`,
              title: data.data.title,
              artist: data.data.owner?.name ?? "Bilibili",
              artwork: data.data.pic?.replace(/^http:/, "https:") ?? null,
              durationMs: Math.round((data.data.duration ?? 0) * 1000) || 210_000,
              streamUrl: `https://www.bilibili.com/video/${bvid}`,
              requestedBy: "",
              source: "youtube",
            };
          }
        }
      } catch {}
    }
  }
  return null;
}

export class GuildQueue {
  state: PlayerState;
  constructor(guildId: string) { this.state = emptyState(guildId); }
  add(track: Track, next = false): boolean {
    if (!this.state.current) { this.state.current = track; this.state.startedAt = Date.now(); return true; }
    if (next) {
      this.state.upcoming.unshift(track);
      return false;
    }
    if (this.state.fairQueue && track.requestedBy) {
      // Round-robin fair insertion: interleave tracks fairly by requester
      const userId = track.requestedBy;
      const userExistingCount = this.state.upcoming.filter(t => t.requestedBy === userId).length;
      const roundCounts = new Map<string, number>();
      let insertIdx = this.state.upcoming.length;
      for (let i = 0; i < this.state.upcoming.length; i++) {
        const owner = this.state.upcoming[i]!.requestedBy || "unknown";
        const count = roundCounts.get(owner) ?? 0;
        if (count > userExistingCount) {
          insertIdx = i;
          break;
        }
        roundCounts.set(owner, count + 1);
      }
      this.state.upcoming.splice(insertIdx, 0, track);
      return false;
    }
    this.state.upcoming.push(track);
    return false;
  }
  advance(reason: "skip" | "ended" = "skip"): Track | null {
    const s = this.state;
    if (s.current) {
      if (reason === "ended" && s.loop === "song") {
        s.startedAt = Date.now();
        return s.current;
      }
      s.previous.unshift(s.current);
      if (s.previous.length > 30) s.previous.length = 30;
      if (s.loop === "queue") s.upcoming.push(s.current);
    }
    const index = s.shuffle && s.upcoming.length ? Math.floor(Math.random() * s.upcoming.length) : 0;
    s.current = s.upcoming.splice(index, 1)[0] ?? null;
    s.startedAt = s.current ? Date.now() : null;
    s.paused = false;
    return s.current;
  }
  back(): Track | null {
    const prior = this.state.previous.shift();
    if (!prior) return null;
    if (this.state.current) this.state.upcoming.unshift(this.state.current);
    this.state.current = prior;
    this.state.startedAt = Date.now();
    this.state.paused = false;
    return prior;
  }
  pause(now = Date.now()): void { if (this.state.current && !this.state.paused) { this.state.paused = true; this.state.pausedAt = now; } }
  resume(now = Date.now()): void {
    if (!this.state.paused) return;
    if (this.state.startedAt != null && this.state.pausedAt != null) this.state.startedAt += now - this.state.pausedAt;
    this.state.paused = false; this.state.pausedAt = null;
  }
  stop(): void { this.state.current = null; this.state.upcoming = []; this.state.startedAt = null; this.state.paused = false; this.state.pausedAt = null; }
  remove(index: number): Track | undefined { return Number.isInteger(index) && index >= 0 ? this.state.upcoming.splice(index, 1)[0] : undefined; }
  setVolume(value: number): void { if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("Volume must be 0–100"); this.state.volume = value; }
  setLoop(value: LoopMode): void { this.state.loop = value; }
}

const searchCache = new Map<string, { tracks: Track[]; expiresAt: number }>();

export async function searchTracks(query: string, limit = 12): Promise<Track[]> {
  const rawTrimmed = query.trim();
  if (!rawTrimmed) return [];
  if (/^https?:\/\//i.test(rawTrimmed)) {
    const track = await resolveTrack(rawTrimmed.slice(0, 500));
    return track ? [track] : [];
  }

  const term = rawTrimmed.slice(0, 160);
  const cacheKey = `${term.toLowerCase()}:${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.tracks.slice(0, limit);
  }

  // Prioritize genuine full-length YouTube tracks (ranked Official/Original first).
  // Only fall back to 30s iTunes previews if YouTube search returns nothing.
  const ytTracks = await searchYouTubeTracks(term, limit).catch(() => []);
  if (ytTracks.length > 0) {
    const finalYt = ytTracks.slice(0, limit);
    searchCache.set(cacheKey, { tracks: finalYt, expiresAt: Date.now() + 300_000 });
    return finalYt;
  }

  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", term);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", String(Math.min(limit, 15)));

  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (r.ok) {
      const data = await r.json() as { results?: Array<Record<string, unknown>> };
      const itunesTracks = (data.results ?? []).filter(x => typeof x.previewUrl === "string").map(x => cacheTrack({
        id: String(x.trackId), title: String(x.trackName ?? "Untitled"), artist: String(x.artistName ?? "Unknown"),
        artwork: typeof x.artworkUrl100 === "string" ? x.artworkUrl100.replace("100x100", "600x600") : null,
        durationMs: 30000, streamUrl: String(x.previewUrl), requestedBy: "", source: "itunes-preview" as const
      })).slice(0, limit);
      if (itunesTracks.length > 0) {
        searchCache.set(cacheKey, { tracks: itunesTracks, expiresAt: Date.now() + 180_000 });
        return itunesTracks;
      }
    }
  } catch {}

  return [];
}

export async function lookupTrack(id: string, source: Track["source"] = "itunes-preview"): Promise<Track | null> {
  const cached = trackCache.get(`${source}:${id}`);
  if (cached) return { ...cached };
  if (source === "youtube") return youtubeTrack(id);
  if (!/^\d{1,20}$/.test(id)) return null;
  const response = await fetch(`https://itunes.apple.com/lookup?id=${id}&entity=song`, {signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error("Music lookup unavailable");
  const data = await response.json() as {results?: Array<Record<string,unknown>>};
  const item = data.results?.find(x => String(x.trackId) === id && typeof x.previewUrl === "string");
  if (!item) return null;
  return cacheTrack({id,title:String(item.trackName ?? "Untitled"),artist:String(item.artistName ?? "Unknown"),artwork:typeof item.artworkUrl100 === "string" ? item.artworkUrl100.replace("100x100","600x600") : null,durationMs:30000,streamUrl:String(item.previewUrl),requestedBy:"",source:"itunes-preview"});
}
