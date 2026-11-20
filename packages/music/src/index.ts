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
      .replace(/\(.*?\)|\[.*?\]/g, " ")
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
  try {
    const itunesUrl = new URL("https://itunes.apple.com/search");
    itunesUrl.searchParams.set("term", q);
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
    const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`, {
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
  return 0;
}

export async function youtubeTrack(id: string): Promise<Track | null> {
  if (!/^[\w-]{11}$/.test(id)) return null;
  const cached = trackCache.get(`youtube:${id}`);
  if (cached && cached.durationMs > 0) return { ...cached };
  const url = `https://www.youtube.com/watch?v=${id}`;

  // 1. Direct YouTube InnerTube Player API (VISIONOS) — returns exact title, author, and lengthSeconds in ~250ms
  try {
    const ytRes = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoId: id,
        context: {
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
      }),
      signal: AbortSignal.timeout(3500),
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
        return cacheTrack({
          id,
          title: vd.title,
          artist: vd.author ?? "YouTube",
          artwork: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          durationMs: lenSec > 0 ? lenSec * 1000 : await lookupDurationByTitle(vd.title),
          streamUrl: url,
          requestedBy: "",
          source: "youtube",
        });
      }
    }
  } catch {
    // Fallback to oEmbed below
  }

  // 2. Fast oEmbed metadata lookup (< 200ms) + duration lookup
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
  } catch {
    // Fallback to yt-dlp if oEmbed fails
  }

  try {
    const {stdout} = await execFileAsync(ytDlpPath(),["--no-playlist","--dump-single-json","--skip-download","--no-warnings","--no-check-certificates",url],{timeout:12000,maxBuffer:2_000_000,windowsHide:true});
    const item = JSON.parse(stdout) as {id?:string;title?:string;uploader?:string;thumbnail?:string;duration?:number;live_status?:string};
    if (item.id === id && item.live_status !== "is_live") {
      return cacheTrack({id,title:item.title ?? "Untitled",artist:item.uploader ?? "YouTube",artwork:item.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,durationMs:Math.round((item.duration ?? 0)*1000),streamUrl:url,requestedBy:"",source:"youtube"});
    }
  } catch {
    return null;
  }
  return null;
}

async function fallbackYouTubeHtmlSearch(term: string, count: number): Promise<Track[]> {
  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(term)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
    if (!match?.[1]) return [];
    const data = JSON.parse(match[1]) as Record<string, unknown>;
    const contents = (data as {
      contents?: { twoColumnSearchResultsRenderer?: { primaryContents?: { sectionListRenderer?: { contents?: Array<{ itemSectionRenderer?: { contents?: Array<{ videoRenderer?: Record<string, unknown> }> } }> } } } }
    })?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;
    if (!Array.isArray(contents)) return [];

    const out: Track[] = [];
    for (const section of contents) {
      const items = section.itemSectionRenderer?.contents ?? [];
      for (const item of items) {
        const v = item.videoRenderer as {
          videoId?: string;
          title?: { runs?: Array<{ text?: string }> };
          ownerText?: { runs?: Array<{ text?: string }> };
          lengthText?: { simpleText?: string };
        } | undefined;
        if (!v?.videoId || !/^[\w-]{11}$/.test(v.videoId)) continue;
        const title = v.title?.runs?.map(r => r.text).join("") ?? "Untitled";
        const artist = v.ownerText?.runs?.map(r => r.text).join("") ?? "YouTube";
        let durationMs = 0;
        if (v.lengthText?.simpleText) {
          const parts = v.lengthText.simpleText.split(":").map(Number);
          if (parts.every(n => !Number.isNaN(n))) {
            durationMs = parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
          }
        }
        out.push(cacheTrack({
          id: v.videoId,
          title,
          artist,
          artwork: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          durationMs,
          streamUrl: `https://www.youtube.com/watch?v=${v.videoId}`,
          requestedBy: "",
          source: "youtube",
        }));
        if (out.length >= count) return out;
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function searchYouTubeTracks(query: string, count = 4): Promise<Track[]> {
  const term = query.trim().slice(0, 120);
  if (!term) return [];
  const limit = Math.min(count, 8);
  try {
    const {stdout} = await execFileAsync(
      ytDlpPath(),
      ["--flat-playlist","--dump-single-json","--skip-download","--no-warnings","--no-check-certificates",`ytsearch${limit}:${term}`],
      {timeout:8000,maxBuffer:2_000_000,windowsHide:true}
    );
    const parsed = JSON.parse(stdout) as {entries?: Array<{id?:string;title?:string;uploader?:string;channel?:string;duration?:number;live_status?:string}>};
    const out: Track[] = [];
    for (const entry of parsed.entries ?? []) {
      const id = entry.id;
      if (!id || !/^[\w-]{11}$/.test(id) || entry.live_status === "is_live") continue;
      out.push(cacheTrack({
        id,
        title: entry.title ?? "Untitled",
        artist: entry.uploader ?? entry.channel ?? "YouTube",
        artwork: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        durationMs: Math.round((entry.duration ?? 0) * 1000),
        streamUrl: `https://www.youtube.com/watch?v=${id}`,
        requestedBy: "",
        source: "youtube",
      }));
    }
    if (out.length > 0) return out;
  } catch {
    // Fallback below
  }
  return fallbackYouTubeHtmlSearch(term, limit);
}

export async function resolveTrack(input: string): Promise<Track | null> {
  const id = youtubeVideoId(input);
  if (id) return youtubeTrack(id);
  let url: URL;
  try { url = new URL(input); } catch { return (await searchTracks(input,1))[0] ?? null; }
  if (url.protocol !== "https:") return null;
  if (["music.apple.com","itunes.apple.com"].includes(url.hostname.toLowerCase())) {
    const trackId = url.searchParams.get("i") ?? url.pathname.match(/\/id(\d+)/)?.[1];
    return trackId ? lookupTrack(trackId) : null;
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
  const term = query.trim().slice(0, 120);
  if (!term) return [];
  if (/^https?:\/\//i.test(term)) { const track = await resolveTrack(term); return track ? [track] : []; }

  const cacheKey = `${term.toLowerCase()}:${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.tracks.slice(0, limit);
  }

  // Always prioritize real YouTube tracks so "Song in Discord" plays the 100% exact full song!
  const ytPromise = searchYouTubeTracks(term, Math.min(limit, 6));

  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", term);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", String(Math.min(limit, 25)));

  let itunesTracks: Track[] = [];
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (r.ok) {
      const data = await r.json() as { results?: Array<Record<string, unknown>> };
      itunesTracks = (data.results ?? []).filter(x => typeof x.previewUrl === "string").map(x => cacheTrack({
        id: String(x.trackId), title: String(x.trackName ?? "Untitled"), artist: String(x.artistName ?? "Unknown"),
        artwork: typeof x.artworkUrl100 === "string" ? x.artworkUrl100.replace("100x100", "600x600") : null,
        durationMs: Number(x.trackTimeMillis) > 0 ? Number(x.trackTimeMillis) : 30000, streamUrl: String(x.previewUrl), requestedBy: "", source: "itunes-preview" as const
      }));
    }
  } catch {}

  const ytTracks = await ytPromise.catch(() => []);
  const combined = [...ytTracks, ...itunesTracks];

  if (combined.length > 0) {
    const deduped: Track[] = [];
    const seen = new Set<string>();
    for (const t of combined) {
      const k = `${t.title.toLowerCase().trim()}:${t.artist.toLowerCase().trim()}:${t.source}`;
      if (!seen.has(k)) {
        seen.add(k);
        deduped.push(t);
      }
    }
    const finalTracks = deduped.slice(0, limit);
    searchCache.set(cacheKey, { tracks: finalTracks, expiresAt: Date.now() + 300_000 });
    return finalTracks;
  }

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
