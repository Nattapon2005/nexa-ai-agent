import type { PlayerState, Track, LoopMode } from "@nexa/shared";
import { emptyState } from "@nexa/shared";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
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
  const candidate = path.resolve(process.cwd(), "../../.tools/yt-dlp.exe");
  if (existsSync(candidate)) return candidate;
  const rootCandidate = path.resolve(process.cwd(), ".tools/yt-dlp.exe");
  return existsSync(rootCandidate) ? rootCandidate : "yt-dlp";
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

export async function youtubeTrack(id: string): Promise<Track | null> {
  if (!/^[\w-]{11}$/.test(id)) return null;
  const cached = trackCache.get(`youtube:${id}`);
  if (cached) return { ...cached };
  const url = `https://www.youtube.com/watch?v=${id}`;
  const {stdout} = await execFileAsync(ytDlpPath(),["--no-playlist","--dump-single-json","--skip-download","--no-warnings","--no-check-certificates",url],{timeout:20000,maxBuffer:2_000_000,windowsHide:true});
  const item = JSON.parse(stdout) as {id?:string;title?:string;uploader?:string;thumbnail?:string;duration?:number;live_status?:string};
  if (item.id !== id || item.live_status === "is_live") return null;
  return cacheTrack({id,title:item.title ?? "Untitled",artist:item.uploader ?? "YouTube",artwork:item.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,durationMs:Math.round((item.duration ?? 0)*1000),streamUrl:url,requestedBy:"",source:"youtube"});
}

export async function searchYouTubeTracks(query: string, count = 4): Promise<Track[]> {
  const term = query.trim().slice(0, 120);
  if (!term) return [];
  try {
    const {stdout} = await execFileAsync(
      ytDlpPath(),
      ["--flat-playlist","--dump-single-json","--skip-download","--no-warnings","--no-check-certificates",`ytsearch${Math.min(count, 8)}:${term}`],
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
    return out;
  } catch {
    return [];
  }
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
    if (next) this.state.upcoming.unshift(track); else this.state.upcoming.push(track);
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

  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", term);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", String(Math.min(limit, 25)));

  const ytCount = limit <= 1 ? 1 : Math.min(4, limit);
  const ytPromise = searchYouTubeTracks(term, ytCount);

  let itunesTracks: Track[] = [];
  let itunesFailed = false;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error("Music search unavailable");
    const data = await r.json() as { results?: Array<Record<string, unknown>> };
    itunesTracks = (data.results ?? []).filter(x => typeof x.previewUrl === "string").map(x => cacheTrack({
      id: String(x.trackId), title: String(x.trackName ?? "Untitled"), artist: String(x.artistName ?? "Unknown"),
      artwork: typeof x.artworkUrl100 === "string" ? x.artworkUrl100.replace("100x100", "600x600") : null,
      durationMs: 30000, streamUrl: String(x.previewUrl), requestedBy: "", source: "itunes-preview" as const
    }));
  } catch {
    itunesFailed = true;
  }

  if (itunesTracks.length > 0) {
    // Warm cache with YouTube tracks in background without blocking real-time response
    void ytPromise.then(ytTracks => {
      if (ytTracks.length > 0) {
        const merged = [...itunesTracks, ...ytTracks].slice(0, Math.max(limit, 12));
        searchCache.set(cacheKey, { tracks: merged, expiresAt: Date.now() + 300_000 });
      }
    }).catch(() => undefined);
    const immediate = itunesTracks.slice(0, limit);
    searchCache.set(cacheKey, { tracks: immediate, expiresAt: Date.now() + 300_000 });
    return immediate;
  }

  const ytTracks = await ytPromise;
  if (!ytTracks.length && itunesFailed) {
    throw new Error("Music search unavailable");
  }
  const result = ytTracks.slice(0, limit);
  if (result.length > 0) {
    searchCache.set(cacheKey, { tracks: result, expiresAt: Date.now() + 300_000 });
  }
  return result;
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
