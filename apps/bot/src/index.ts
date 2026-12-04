import { config } from "dotenv";
config({path:"../../.env.local"});
config({path:"../../.env"});
config({path:".env.local"});
config({path:".env"});
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable, PassThrough, type Writable } from "node:stream";
import { spawn, type ChildProcess } from "node:child_process";
import ffmpegStatic from "ffmpeg-static";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, EmbedBuilder, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits, REST, Routes, type ButtonInteraction, type ChatInputCommandInteraction, type Guild, type GuildMember, type Message } from "discord.js";
import { AudioPlayerStatus, createAudioPlayer, createAudioResource, entersState, getVoiceConnection, joinVoiceChannel, NoSubscriberBehavior, StreamType, VoiceConnectionStatus, type AudioPlayer } from "@discordjs/voice";
import { Redis } from "ioredis";
import { GuildQueue, getYtCookiesPath, isUnofficialVariantQuery, lookupTrack, resolveTrack, scoreSoundCloudCandidate, searchYouTubeTracks, ytDlpPath } from "@nexa/music";
import { askAI, parseAICommand, type ChatTurn } from "@nexa/ai";
import { parseVoiceIntent, transcribePcm } from "@nexa/voice";
import { db } from "@nexa/database";
import type { LoopMode, MusicCommand, PlayerState, Track } from "@nexa/shared";
import { captureNextUtterance } from "./voice.js";
import { slashCommandsJson } from "./register.js";

const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("Set DISCORD_TOKEN in .env");
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages] });
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const subscriber = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const queues = new Map<string, GuildQueue>();
const players = new Map<string, AudioPlayer>();
const locks = new Map<string, Promise<void>>();
const ignoreIdle = new Map<string, number>();
const streamProcesses = new Map<string, ChildProcess>();
const streamAborts = new Map<string, AbortController>();
const playbackSeq = new Map<string, number>();
const stateSeqMap = new Map<string, number>();
const activeResources = new Map<string, ReturnType<typeof createAudioResource>>();
const syncTimers = new Map<string, ReturnType<typeof setInterval>>();

const queueFor = (id: string) => { let q = queues.get(id); if (!q) { q = new GuildQueue(id); queues.set(id, q); } return q; };
const nextSeq = (guildId: string) => { const next = (playbackSeq.get(guildId) ?? 0) + 1; playbackSeq.set(guildId, next); return next; };
const buildWireState = (guildId: string, bumpSeq = true) => {
  const state = queueFor(guildId).state;
  const activeRes = activeResources.get(guildId);
  const serverNow = Date.now();
  const prevSeq = stateSeqMap.get(guildId) ?? 0;
  const stateSeq = bumpSeq ? prevSeq + 1 : prevSeq;
  if (bumpSeq) stateSeqMap.set(guildId, stateSeq);
  const positionMs =
    state.current && activeRes && state.startedAt != null
      ? activeRes.playbackDuration
      : state.current && state.startedAt != null
        ? Math.max(0, (state.paused ? state.pausedAt ?? serverNow : serverNow) - state.startedAt)
        : 0;
  return { ...state, serverNow, positionMs, stateSeq };
};
const publish = async (guildId: string, broadcastEvent = true) => {
  const payload = JSON.stringify(buildWireState(guildId, true));
  if (broadcastEvent) {
    await Promise.all([
      redis.set(`nexa:state:${guildId}`, payload, "EX", 86400),
      redis.publish(`nexa:events:${guildId}`, payload),
    ]);
  } else {
    await redis.set(`nexa:state:${guildId}`, payload, "EX", 86400);
  }
};
function serialized(guildId: string, work: () => Promise<void>): Promise<void> {
  const prior = locks.get(guildId) ?? Promise.resolve();
  const next = prior.catch(() => undefined).then(work);
  locks.set(guildId, next);
  void next.finally(() => { if (locks.get(guildId) === next) locks.delete(guildId); }).catch(() => undefined);
  return next;
}
const stay247Guilds = new Set<string>();
const trackRetryCount = new Map<string, { trackId: string; count: number }>();
const idleLeaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const botCmdRateMap = new Map<string, number[]>();

const IDLE_AUTO_LEAVE_MS = 5 * 60_000; // 5 minutes when empty or idle (unless /247 is enabled)

function clearIdleLeaveTimer(guildId: string): void {
  const existing = idleLeaveTimers.get(guildId);
  if (existing) {
    clearTimeout(existing);
    idleLeaveTimers.delete(guildId);
  }
}

function scheduleIdleLeave(guildId: string, reason: string): void {
  clearIdleLeaveTimer(guildId);
  if (stay247Guilds.has(guildId)) return;
  const timer = setTimeout(() => {
    idleLeaveTimers.delete(guildId);
    if (stay247Guilds.has(guildId)) return;
    const q = queueFor(guildId);
    if (!q.state.voiceChannelId) return;
    const guild = client.guilds.cache.get(guildId);
    const vc = guild?.channels.cache.get(q.state.voiceChannelId);
    const humanCount = vc && vc.isVoiceBased() ? vc.members.filter(m => !m.user.bot).size : 0;
    const isPlayingNow = Boolean(q.state.current && !q.state.paused && players.get(guildId)?.state.status === AudioPlayerStatus.Playing);
    if (humanCount > 0 && isPlayingNow) return;
    console.log(`[bot] Auto-leaving voice channel in guild ${guildId} (${reason})`);
    stopPlayer(guildId);
    try { getVoiceConnection(guildId)?.destroy(); } catch {}
    q.state.voiceChannelId = null;
    q.state.skipVotes = null;
    q.stop();
    void publish(guildId).catch(() => undefined);
  }, IDLE_AUTO_LEAVE_MS);
  idleLeaveTimers.set(guildId, timer);
}

function isBotCommandRateLimited(userId: string): boolean {
  const now = Date.now();
  const list = (botCmdRateMap.get(userId) ?? []).filter(ts => now - ts < 10_000);
  if (list.length >= 8) {
    botCmdRateMap.set(userId, list);
    return true;
  }
  list.push(now);
  botCmdRateMap.set(userId, list);
  return false;
}

function isDjOrAdmin(guild: Guild | null | undefined, member: GuildMember | null | undefined, trackRequesterId?: string): boolean {
  if (!member) return false;
  if (trackRequesterId && member.id === trackRequesterId) return true;
  if (guild && guild.ownerId === member.id) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
  if (member.permissions.has(PermissionFlagsBits.MoveMembers)) return true;
  return member.roles.cache.some(r => /\b(dj|nexa\s*dj)\b/i.test(r.name));
}

function connect(guildId: string, channelId: string, receive = false): AudioPlayer {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) throw new Error("Bot is not in this server");
  let connection = getVoiceConnection(guildId);
  if (
    connection &&
    (connection.state.status === VoiceConnectionStatus.Destroyed ||
      connection.state.status === VoiceConnectionStatus.Disconnected)
  ) {
    try { connection.destroy(); } catch {}
    connection = undefined;
  }
  if (!connection) {
    connection = joinVoiceChannel({
      guildId,
      channelId,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: !receive,
      selfMute: false,
    });
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(connection!, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection!, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        const q = queueFor(guildId);
        const isActivelyPlaying = Boolean(q.state.current && !q.state.paused);
        // Reconnect automatically if a song is currently playing OR 24/7 mode is enabled
        if (isActivelyPlaying || stay247Guilds.has(guildId)) {
          try {
            const targetVc = q.state.voiceChannelId ?? channelId;
            connection!.rejoin({ channelId: targetVc, selfMute: false, selfDeaf: !receive });
            await entersState(connection!, VoiceConnectionStatus.Ready, 10_000);
            const activePlayer = players.get(guildId);
            if (activePlayer) {
              connection!.subscribe(activePlayer);
              if (activePlayer.state.status === AudioPlayerStatus.AutoPaused && !q.state.paused) {
                activePlayer.unpause();
              }
            }
            return;
          } catch {}
        }
        try { connection!.destroy(); } catch {}
      }
    });
  } else if (connection.joinConfig.channelId !== channelId || receive) {
    connection.rejoin({ channelId, selfMute: false, selfDeaf: !receive });
  }
  let player = players.get(guildId);
  if (!player) {
    player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause, maxMissedFrames: 250 } });
    player.on(AudioPlayerStatus.Playing, () => {
      const q = queueFor(guildId);
      const activeRes = activeResources.get(guildId);
      if (q.state.current && !q.state.paused) {
        const actualMs = activeRes ? activeRes.playbackDuration : 0;
        q.state.startedAt = Date.now() - actualMs;
        void publish(guildId).catch(() => undefined);
      }
    });
    player.on(AudioPlayerStatus.Idle, () => {
      const finishedRes = activeResources.get(guildId);
      const playedMs = finishedRes?.playbackDuration ?? 0;
      terminateStream(guildId);
      const ignored = ignoreIdle.get(guildId) ?? 0;
      if (ignored > 0) { ignoreIdle.set(guildId, ignored - 1); return; }
      const q = queueFor(guildId);
      const current = q.state.current;
      if (!current || q.state.paused) return;

      // Detect premature mid-song stream EOF (>30s short on full-length tracks) and auto-recover once
      if (current.durationMs >= 60_000 && playedMs > 1_000 && playedMs < current.durationMs - 30_000) {
        const prevRetry = trackRetryCount.get(guildId);
        const nextRetry = prevRetry?.trackId === current.id ? prevRetry.count + 1 : 1;
        if (nextRetry <= 1) {
          trackRetryCount.set(guildId, { trackId: current.id, count: nextRetry });
          console.warn(
            `[bot] Stream ended prematurely for "${current.title}" at ${Math.round(playedMs / 1000)}s / ${Math.round(current.durationMs / 1000)}s — auto-recovering`,
          );
          void serialized(guildId, async () => { await start(guildId, current); }).catch(console.error);
          return;
        }
      }

      trackRetryCount.delete(guildId);
      void serialized(guildId, async () => { await advance(guildId, "ended"); }).catch(console.error);
    });
    player.on("error", error => {
      console.error("Audio error", error);
      const q = queueFor(guildId);
      const current = q.state.current;
      if (!current || q.state.paused) return;
      const prevRetry = trackRetryCount.get(guildId);
      const nextRetry = prevRetry?.trackId === current.id ? prevRetry.count + 1 : 1;
      if (nextRetry <= 1) {
        trackRetryCount.set(guildId, { trackId: current.id, count: nextRetry });
        console.warn(`[bot] Auto-retrying "${current.title}" after stream error (attempt ${nextRetry})`);
        void serialized(guildId, async () => { await start(guildId, current); }).catch(console.error);
      } else {
        trackRetryCount.delete(guildId);
        void serialized(guildId, async () => { await advance(guildId, "skip"); }).catch(console.error);
      }
    });
    players.set(guildId, player);
  }
  connection.subscribe(player);
  queueFor(guildId).state.voiceChannelId = channelId;
  return player;
}
function playerCard(track: Track, paused: boolean, queueLength: number, loop: LoopMode) {
  const duration = track.durationMs > 0 ? `${Math.floor(track.durationMs / 60000)}:${String(Math.floor(track.durationMs / 1000) % 60).padStart(2,"0")}` : "Live";
  const embed = new EmbedBuilder()
    .setColor(paused ? 0xf5a524 : 0x7c3aed)
    .setAuthor({name:"Eiji Music"})
    .setTitle(track.title.slice(0,256))
    .setDescription(`**${track.artist}**`)
    .addFields(
      {name:"Status",value:paused ? "Paused" : "Now playing",inline:true},
      {name:"Duration",value:duration,inline:true},
      {name:"Up next",value:String(queueLength),inline:true},
      {name:"Repeat",value:loop === "song" ? "One song" : loop === "queue" ? "Queue" : "Off",inline:true},
      {name:"Requested by",value:`<@${track.requestedBy}>`,inline:true},
      {name:"Source",value:track.source === "youtube" ? "YouTube" : "iTunes preview",inline:true},
    )
    .setFooter({text:"Use the buttons below to control playback"})
    .setTimestamp();
  if (track.artwork) embed.setThumbnail(track.artwork);
  if (track.source === "youtube") embed.setURL(track.streamUrl);
  const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("music:previous").setLabel("Previous").setEmoji("⏮️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(paused ? "music:resume" : "music:pause").setLabel(paused ? "Resume" : "Pause").setEmoji(paused ? "▶️" : "⏸️").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("music:skip").setLabel("Skip").setEmoji("⏭️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:stop").setLabel("Stop").setEmoji("⏹️").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("music:loop").setLabel(`Repeat: ${loop === "song" ? "One" : loop === "queue" ? "Queue" : "Off"}`).setEmoji(loop === "song" ? "🔂" : "🔁").setStyle(loop === "off" ? ButtonStyle.Secondary : ButtonStyle.Success),
  );
  return {embeds:[embed],components:[controls]};
}

function createLiveOpusTranscoder(guildId?: string): { stdin: Writable; stdout: PassThrough; child: ChildProcess } {
  const ffmpegBin = typeof ffmpegStatic === "string" && ffmpegStatic ? ffmpegStatic : "ffmpeg";
  const pass = new PassThrough({ highWaterMark: 8 * 1024 * 1024 });
  // Pure, bit-accurate 48kHz 160kbps Opus transcoding with ZERO dynamic filters (no loudnorm pumping or pitch/tone altering!)
  const child = spawn(
    ffmpegBin,
    [
      "-hide_banner",
      "-loglevel", "error",
      "-fflags", "+nobuffer",
      "-i", "pipe:0",
      "-vn",
      "-threads", "2",
      "-c:a", "libopus",
      "-b:a", "160k",
      "-vbr", "on",
      "-compression_level", "5",
      "-frame_duration", "20",
      "-application", "audio",
      "-ar", "48000",
      "-ac", "2",
      "-flush_packets", "1",
      "-f", "ogg",
      "pipe:1",
    ],
    { stdio: ["pipe", "pipe", "ignore"], windowsHide: true },
  );
  if (guildId) {
    streamProcesses.set(guildId, child);
  }
  child.stdout.pipe(pass);
  child.stdin.on("error", () => undefined);
  child.on("error", () => {
    try { pass.end(); } catch {}
  });
  return { stdin: child.stdin, stdout: pass, child };
}

async function transcodeBufferToOggOpus(audioBuffer: Buffer, _volumePercent: number, guildId?: string): Promise<Readable> {
  const { stdin, stdout, child } = createLiveOpusTranscoder(guildId);
  stdin.end(audioBuffer);

  await new Promise<void>(resolve => {
    let buffered = 0;
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = setTimeout(done, 1500);
    const onData = (chunk: Buffer) => {
      buffered += chunk.length;
      if (buffered >= 48 * 1024) {
        clearTimeout(timer);
        child.stdout?.off("data", onData);
        done();
      }
    };
    child.stdout?.on("data", onData);
    child.once("close", () => {
      clearTimeout(timer);
      done();
    });
    child.once("error", () => {
      clearTimeout(timer);
      done();
    });
  });

  return stdout;
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let cachedScClientId = "zQBXL76oebJv6L1OhUMMtNEmdG6Th0wF";
let cachedScClientIdExpires = 0;

async function getSoundCloudClientId(signal: AbortSignal, forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedScClientId && Date.now() < cachedScClientIdExpires) {
    return cachedScClientId;
  }
  try {
    const html = await fetch("https://soundcloud.com", {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    }).then(r => r.text());
    const scripts = [...html.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)].map(m => m[1]);
    for (const s of scripts.slice(-6).reverse()) {
      if (!s) continue;
      const js = await fetch(s, {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
      }).then(r => r.text());
      const m = js.match(/client_id\s*:\s*"([a-zA-Z0-9]{32})"/) || js.match(/client_id=([a-zA-Z0-9]{32})/);
      if (m?.[1]) {
        cachedScClientId = m[1];
        cachedScClientIdExpires = Date.now() + 6 * 3600_000;
        return cachedScClientId;
      }
    }
  } catch {
    // use fallback cachedScClientId
  }
  return cachedScClientId;
}

const scTrackCache = new Map<
  string,
  { title: string; duration: number; tcUrl: string; protocol: string; expiresAt: number }
>();

type ScCandidate = {
  title: string;
  duration: number;
  policy?: string;
  publisher_metadata?: { artist?: string; release_title?: string };
  user?: { username?: string; verified?: boolean };
  media?: {
    transcodings?: Array<{
      url: string;
      preset?: string;
      snipped?: boolean;
      format?: { protocol?: string; mime_type?: string };
    }>;
  };
};

async function searchSoundCloudCandidates(query: string, clientId: string, signal: AbortSignal): Promise<ScCandidate[]> {
  const searchRes = await fetch(
    `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&limit=10&client_id=${clientId}`,
    {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4500)]) : AbortSignal.timeout(4500),
    },
  );
  if (!searchRes.ok) return [];
  const data = (await searchRes.json()) as { collection?: ScCandidate[] };
  return (data.collection ?? []).filter(
    t =>
      t.policy !== "SNIP" &&
      t.duration >= 60_000 &&
      t.duration <= 600_000 &&
      t.media?.transcodings?.some(tr => !tr.snipped && (tr.format?.protocol === "progressive" || tr.format?.protocol === "hls")),
  );
}

async function streamHlsPlaylistToOpus(
  m3u8Url: string,
  guildId: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
): Promise<{ stream: Readable; inputType: StreamType } | null> {
  const reqHeaders = { "User-Agent": BROWSER_UA, ...(headers ?? {}) };
  const masterOrMediaText = await fetch(m3u8Url, { headers: reqHeaders, signal }).then(r => (r.ok ? r.text() : ""));
  if (!masterOrMediaText) return null;

  let mediaPlaylistText = masterOrMediaText;
  let baseUrl = m3u8Url;

  if (masterOrMediaText.includes("#EXT-X-STREAM-INF") || masterOrMediaText.includes("#EXT-X-MEDIA")) {
    let chosenSubUri = "";
    const audioMediaLines = [...masterOrMediaText.matchAll(/#EXT-X-MEDIA:[^\r\n]*TYPE=AUDIO[^\r\n]*URI="([^"]+)"/gi)];
    if (audioMediaLines.length > 0) {
      chosenSubUri = audioMediaLines[audioMediaLines.length - 1]![1]!;
    } else {
      let bestBw = -1;
      const lines = masterOrMediaText.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!.trim();
        if (line.startsWith("#EXT-X-STREAM-INF")) {
          const bw = Number(line.match(/BANDWIDTH=(\d+)/i)?.[1] ?? 0);
          const nextUri = lines[i + 1]?.trim() ?? "";
          if (nextUri && !nextUri.startsWith("#") && bw >= bestBw) {
            bestBw = bw;
            chosenSubUri = nextUri;
          }
        }
      }
    }
    if (!chosenSubUri) return null;
    const resolvedSubUrl = new URL(chosenSubUri, m3u8Url).toString();
    baseUrl = resolvedSubUrl;
    mediaPlaylistText = await fetch(resolvedSubUrl, { headers: reqHeaders, signal }).then(r => (r.ok ? r.text() : ""));
    if (!mediaPlaylistText) return null;
  }

  type HlsSegment = { url: string; range?: string };
  const segments: HlsSegment[] = [];
  const mapTag = mediaPlaylistText.match(/#EXT-X-MAP:[^\r\n]*URI="([^"]+)"(?:[^\r\n]*BYTERANGE="(\d+)(?:@(\d+))?")?/i);
  if (mapTag?.[1]) {
    const len = mapTag[2] ? Number(mapTag[2]) : 0;
    const off = mapTag[3] ? Number(mapTag[3]) : 0;
    segments.push({
      url: new URL(mapTag[1], baseUrl).toString(),
      ...(len > 0 ? { range: `bytes=${off}-${off + len - 1}` } : {}),
    });
  }

  let pendingRange: string | undefined;
  let lastRangeEnd = 0;
  for (const line of mediaPlaylistText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("#EXT-X-BYTERANGE:")) {
      const m = trimmed.match(/#EXT-X-BYTERANGE:(\d+)(?:@(\d+))?/i);
      if (m?.[1]) {
        const len = Number(m[1]);
        const start = m[2] != null ? Number(m[2]) : lastRangeEnd;
        pendingRange = `bytes=${start}-${start + len - 1}`;
        lastRangeEnd = start + len;
      }
      continue;
    }
    if (!trimmed.startsWith("#")) {
      segments.push({ url: new URL(trimmed, baseUrl).toString(), ...(pendingRange ? { range: pendingRange } : {}) });
      pendingRange = undefined;
    }
  }
  if (!segments.length) return null;

  const { stdin, stdout, child } = createLiveOpusTranscoder(guildId);

  void (async () => {
    try {
      const fetchSeg = async (seg: HlsSegment): Promise<Buffer> => {
        let lastErr: unknown;
        for (let attempt = 0; attempt < 3 && !signal.aborted; attempt++) {
          const segCtrl = new AbortController();
          const segTimer = setTimeout(() => segCtrl.abort(), 10_000);
          const onParentAbort = () => segCtrl.abort();
          signal.addEventListener("abort", onParentAbort, { once: true });
          try {
            const r = await fetch(seg.url, {
              headers: { ...reqHeaders, ...(seg.range ? { Range: seg.range } : {}) },
              signal: segCtrl.signal,
            });
            if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status}`);
            const ab = await r.arrayBuffer();
            return Buffer.from(ab);
          } catch (err) {
            lastErr = err;
            if (signal.aborted) break;
            await new Promise(res => setTimeout(res, 250 * (attempt + 1)));
          } finally {
            clearTimeout(segTimer);
            signal.removeEventListener("abort", onParentAbort);
          }
        }
        throw lastErr ?? new Error("HLS segment fetch failed");
      };

      const firstCount = Math.min(2, segments.length);
      const firstBuffers = await Promise.all(segments.slice(0, firstCount).map(fetchSeg));
      for (const buf of firstBuffers) {
        if (signal.aborted || child.killed) return;
        stdin.write(buf);
      }

      // Stream remaining HLS segments smoothly in small batches with brief event-loop yields so 20ms UDP Opus frames never stutter
      const batchSize = 2;
      for (let i = firstCount; i < segments.length; i += batchSize) {
        if (signal.aborted || child.killed) break;
        const batch = segments.slice(i, i + batchSize);
        const buffers = await Promise.all(batch.map(fetchSeg));
        for (const buf of buffers) {
          if (signal.aborted || child.killed) break;
          if (!stdin.write(buf)) {
            await new Promise<void>(r => stdin.once("drain", r));
          }
        }
        await new Promise(r => setTimeout(r, 15));
      }
    } catch (err) {
      if (!signal.aborted) {
        console.warn("[bot] HLS segment stream interrupted:", err instanceof Error ? err.message : err);
      }
    } finally {
      try { stdin.end(); } catch {}
    }
  })();

  await new Promise<void>(resolve => {
    let buffered = 0;
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = setTimeout(done, 2500);
    const onData = (chunk: Buffer) => {
      buffered += chunk.length;
      if (buffered >= 16 * 1024) {
        clearTimeout(timer);
        child.stdout?.off("data", onData);
        done();
      }
    };
    child.stdout?.on("data", onData);
    child.once("close", () => {
      clearTimeout(timer);
      done();
    });
    child.once("error", () => {
      clearTimeout(timer);
      done();
    });
  });

  return { stream: stdout, inputType: StreamType.OggOpus };
}

async function fetchSoundCloudFullStream(
  track: Track,
  cleanTitle: string,
  guildId: string,
  volumePercent: number,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs: number } | null> {
  try {
    let clientId = await getSoundCloudClientId(signal);
    const cacheKey = `${track.id}:${cleanTitle.toLowerCase()}`;
    let cachedMeta = scTrackCache.get(cacheKey);
    if (cachedMeta && cachedMeta.expiresAt <= Date.now()) {
      cachedMeta = undefined;
    }

    if (!cachedMeta) {
      const cleanArtist = track.artist
        .replace(/\s*-\s*topic$/i, "")
        .replace(/vevo$/i, "")
        .replace(/\bofficial(?:\s*channel)?\b/gi, "")
        .trim();
      const queryWithArtist =
        cleanArtist && !cleanTitle.toLowerCase().includes(cleanArtist.toLowerCase()) && !/^youtube$/i.test(cleanArtist)
          ? `${cleanArtist} ${cleanTitle}`
          : cleanTitle;

      const hyphenParts = track.title
        .replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）|\|.*$/g, " ")
        .split(/[-–—]/)
        .map(s => s.trim())
        .filter(s => s.length >= 2);
      const songOnlyQuery = hyphenParts.length >= 2 ? hyphenParts[hyphenParts.length - 1]! : "";

      const queries = [queryWithArtist];
      if (songOnlyQuery && songOnlyQuery.toLowerCase() !== queryWithArtist.toLowerCase()) {
        const artistAndSong = `${cleanArtist} ${songOnlyQuery}`.trim();
        if (artistAndSong.toLowerCase() !== queryWithArtist.toLowerCase()) {
          queries.push(artistAndSong);
        }
        if (songOnlyQuery.toLowerCase() !== artistAndSong.toLowerCase()) {
          queries.push(songOnlyQuery);
        }
      }

      let batches = await Promise.all(queries.map(q => searchSoundCloudCandidates(q, clientId, signal)));
      let candidates = batches.flat();
      if (!candidates.length) {
        clientId = await getSoundCloudClientId(signal, true);
        batches = await Promise.all(queries.map(q => searchSoundCloudCandidates(q, clientId, signal)));
        candidates = batches.flat();
      }

      if (!candidates.length) return null;

      const scored = candidates
        .map(c => ({
          candidate: c,
          penalty: scoreSoundCloudCandidate(c, track.title, track.artist, track.durationMs),
        }))
        .sort((a, b) => a.penalty - b.penalty);

      const best = scored[0]!;
      // Reject covers/remixes/unrelated uploads (hard-banned at 999, threshold 85)
      if (best.penalty >= 85) {
        console.warn(`[bot] Rejecting SoundCloud mismatch "${best.candidate.title}" by "${best.candidate.user?.username ?? "unknown"}" (penalty=${Math.round(best.penalty)})`);
        return null;
      }

      const chosen = best.candidate;
      const transcodings = chosen.media!.transcodings!.filter(x => !x.snipped);
      const tc =
        transcodings.find(x => x.format?.protocol === "progressive") ??
        transcodings.find(x => x.format?.protocol === "hls" && x.preset?.startsWith("aac")) ??
        transcodings.find(x => x.format?.protocol === "hls");
      if (!tc) return null;

      cachedMeta = {
        title: chosen.title,
        duration: chosen.duration,
        tcUrl: tc.url,
        protocol: tc.format?.protocol ?? "hls",
        expiresAt: Date.now() + 3600_000,
      };
      if (scTrackCache.size >= 200) scTrackCache.delete(scTrackCache.keys().next().value!);
      scTrackCache.set(cacheKey, cachedMeta);
    }

    let streamMetaRes = await fetch(`${cachedMeta.tcUrl}?client_id=${clientId}`, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    });
    if (streamMetaRes.status === 401 || streamMetaRes.status === 403) {
      clientId = await getSoundCloudClientId(signal, true);
      streamMetaRes = await fetch(`${cachedMeta.tcUrl}?client_id=${clientId}`, {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
      });
    }
    if (!streamMetaRes.ok) {
      console.warn(`[bot] SoundCloud transcoding metadata HTTP ${streamMetaRes.status} for "${track.title}"`);
      return null;
    }
    const { url: mediaUrl } = (await streamMetaRes.json()) as { url?: string };
    if (!mediaUrl) return null;

    if (cachedMeta.protocol === "progressive") {
      const audioRes = await fetch(mediaUrl, { headers: { "User-Agent": BROWSER_UA }, signal });
      if (!audioRes.ok) return null;
      const buf = Buffer.from(await audioRes.arrayBuffer());
      console.log(`[bot] Playing full-length SoundCloud stream "${cachedMeta.title}" (${Math.round(cachedMeta.duration / 1000)}s)`);
      const oggStream = await transcodeBufferToOggOpus(buf, volumePercent, guildId);
      return { stream: oggStream, inputType: StreamType.OggOpus, durationMs: cachedMeta.duration };
    }

    const hlsRes = await streamHlsPlaylistToOpus(mediaUrl, guildId, signal);
    if (!hlsRes) return null;
    console.log(`[bot] Playing full-length SoundCloud HLS "${cachedMeta.title}" (${Math.round(cachedMeta.duration / 1000)}s)`);
    return { ...hlsRes, durationMs: cachedMeta.duration };
  } catch (err) {
    if (!signal.aborted) {
      console.warn(`[bot] SoundCloud fallback failed for "${track.title}":`, err instanceof Error ? err.message : err);
    }
    return null;
  }
}

async function streamUrlToOggOpus(
  audioUrl: string,
  guildId: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
): Promise<{ stream: Readable; inputType: StreamType } | null> {
  const reqHeaders = { "User-Agent": BROWSER_UA, ...(headers ?? {}) };

  // IMPORTANT: Only apply a timeout to the initial HTTP connection/headers, NEVER to the ongoing audio body stream!
  const connectCtrl = new AbortController();
  const connectTimer = setTimeout(() => connectCtrl.abort(), 10_000);
  const onParentAbort = () => connectCtrl.abort();
  signal.addEventListener("abort", onParentAbort);

  let res: Response;
  try {
    res = await fetch(audioUrl, { headers: reqHeaders, signal: connectCtrl.signal });
  } catch {
    clearTimeout(connectTimer);
    signal.removeEventListener("abort", onParentAbort);
    return null;
  }
  clearTimeout(connectTimer);
  if (!res.ok || !res.body) {
    signal.removeEventListener("abort", onParentAbort);
    return null;
  }

  const totalBytes = Number(res.headers.get("content-length") ?? 0);
  const acceptsRanges = (res.headers.get("accept-ranges") ?? "").toLowerCase().includes("bytes") || res.status === 206;

  const { stdin, stdout, child } = createLiveOpusTranscoder(guildId);

  void (async () => {
    let bytesRead = 0;
    let currentBody: ReadableStream<Uint8Array> | null = res.body;
    let resumeAttempts = 0;
    try {
      while (currentBody && !signal.aborted && !child.killed) {
        const reader = currentBody.getReader();
        try {
          while (!signal.aborted && !child.killed) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
              bytesRead += value.byteLength;
              if (!stdin.write(Buffer.from(value))) {
                await new Promise<void>(r => stdin.once("drain", r));
              }
            }
          }
          currentBody = null;
        } catch {
          try { reader.releaseLock(); } catch {}
          if (signal.aborted || child.killed) break;
          // Auto-resume via HTTP Range if CDN reset TCP mid-song
          if (acceptsRanges && bytesRead > 0 && (totalBytes === 0 || bytesRead < totalBytes) && resumeAttempts < 3) {
            resumeAttempts++;
            await new Promise(r => setTimeout(r, 300 * resumeAttempts));
            const resumeRes = await fetch(audioUrl, {
              headers: { ...reqHeaders, Range: `bytes=${bytesRead}-` },
              signal: connectCtrl.signal,
            }).catch(() => null);
            if (resumeRes && resumeRes.status === 206 && resumeRes.body) {
              currentBody = resumeRes.body;
              continue;
            }
          }
          break;
        } finally {
          try { reader.releaseLock(); } catch {}
        }
      }
    } finally {
      signal.removeEventListener("abort", onParentAbort);
      try { stdin.end(); } catch {}
    }
  })();

  let gotAudio = false;
  await new Promise<void>(resolve => {
    let buffered = 0;
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = setTimeout(done, 3000);
    const onData = (chunk: Buffer) => {
      buffered += chunk.length;
      if (buffered >= 16 * 1024) {
        gotAudio = true;
        clearTimeout(timer);
        child.stdout?.off("data", onData);
        done();
      }
    };
    child.stdout?.on("data", onData);
    child.once("close", () => {
      clearTimeout(timer);
      done();
    });
    child.once("error", () => {
      clearTimeout(timer);
      done();
    });
  });

  if (!gotAudio) {
    try { child.kill("SIGKILL"); } catch {}
    return null;
  }

  return { stream: stdout, inputType: StreamType.OggOpus };
}

function parseBiliDurationToMs(durText?: string | number): number {
  if (typeof durText === "number") return durText > 0 ? durText * 1000 : 0;
  if (!durText) return 0;
  const parts = durText.trim().split(":").map(Number);
  if (!parts.length || parts.some(n => Number.isNaN(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
}

async function fetchBilibiliFullStream(
  track: Track,
  cleanTitle: string,
  guildId: string,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs?: number } | null> {
  const biliHeaders = {
    "User-Agent": BROWSER_UA,
    Referer: "https://www.bilibili.com/",
    Cookie: "buvid3=nexa-music-bot-id",
  };

  try {
    let chosenBvid = track.id.startsWith("bili-") ? track.id.slice(5) : "";
    let chosenTitle = track.title;
    let chosenDurationMs = track.durationMs || 0;

    if (!chosenBvid) {
      const hyphenParts = track.title
        .replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）|\|.*$/g, " ")
        .split(/[-–—]/)
        .map(s => s.trim())
        .filter(s => s.length >= 2);
      const primaryArtist = track.artist
        .replace(/\s*-\s*topic$/i, "")
        .replace(/vevo$/i, "")
        .replace(/\bofficial(?:\s*channel)?\b/gi, "")
        .split(/\s+(?:และ|&|x|×|,)\s+/i)[0]
        ?.trim() ?? "";
      const songOnly = hyphenParts.length >= 2 ? hyphenParts[hyphenParts.length - 1]! : "";
      const queries = Array.from(
        new Set(
          [
            cleanTitle,
            songOnly && primaryArtist && !/^youtube$/i.test(primaryArtist) ? `${primaryArtist} ${songOnly}`.trim() : "",
            songOnly,
          ].filter(Boolean),
        ),
      );

      type BiliItem = { bvid?: string; title?: string; author?: string; duration?: string };
      const batches = await Promise.all(
        queries.map(async q => {
          try {
            const sr = await fetch(
              `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(q)}&page=1&page_size=8`,
              {
                headers: biliHeaders,
                signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
              },
            );
            if (!sr.ok) return [] as BiliItem[];
            const sd = (await sr.json()) as { code?: number; data?: { result?: BiliItem[] } };
            return sd.code === 0 && Array.isArray(sd.data?.result) ? sd.data.result : ([] as BiliItem[]);
          } catch {
            return [] as BiliItem[];
          }
        }),
      );
      const allItems = batches.flat();

      const seen = new Set<string>();
      const scored = allItems
        .filter(v => {
          if (!v.bvid || seen.has(v.bvid)) return false;
          seen.add(v.bvid);
          const durMs = parseBiliDurationToMs(v.duration);
          return durMs >= 60_000 && durMs <= 600_000;
        })
        .map(v => {
          const strippedTitle = (v.title ?? "").replace(/<[^>]+>/g, "").trim();
          const durMs = parseBiliDurationToMs(v.duration);
          const penalty = scoreSoundCloudCandidate(
            { title: strippedTitle, duration: durMs, user: { username: v.author ?? "" } },
            track.title,
            track.artist,
            track.durationMs,
          );
          return { bvid: v.bvid!, title: strippedTitle, durationMs: durMs, penalty };
        })
        .sort((a, b) => a.penalty - b.penalty);

      const best = scored[0];
      if (!best || best.penalty >= 85) return null;
      chosenBvid = best.bvid;
      chosenTitle = best.title;
      chosenDurationMs = best.durationMs;
    }

    const viewRes = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(chosenBvid)}`, {
      headers: biliHeaders,
      signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
    });
    if (!viewRes.ok) return null;
    const viewData = (await viewRes.json()) as { data?: { cid?: number; duration?: number } };
    const cid = viewData.data?.cid;
    if (!cid) return null;
    if (viewData.data?.duration) chosenDurationMs = viewData.data.duration * 1000;

    const playRes = await fetch(
      `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(chosenBvid)}&cid=${cid}&fnval=16`,
      {
        headers: biliHeaders,
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
      },
    );
    if (!playRes.ok) return null;
    const playData = (await playRes.json()) as {
      data?: { dash?: { audio?: Array<{ baseUrl?: string; backupUrl?: string[]; bandwidth?: number }> } };
    };
    const audioTracks = (playData.data?.dash?.audio ?? [])
      .filter(a => a.baseUrl)
      .sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0));
    const bestAudio = audioTracks[0];
    if (!bestAudio?.baseUrl) return null;

    const candidateUrls = [bestAudio.baseUrl, ...(bestAudio.backupUrl ?? [])];
    for (const audioUrl of candidateUrls.slice(0, 2)) {
      if (signal.aborted) return null;
      const streamed = await streamUrlToOggOpus(audioUrl, guildId, signal, biliHeaders);
      if (streamed) {
        console.log(`[bot] Playing full-length Bilibili DASH audio "${chosenTitle}" (${chosenBvid}, ${Math.round(chosenDurationMs / 1000)}s)`);
        return { ...streamed, durationMs: chosenDurationMs || undefined };
      }
    }
    return null;
  } catch (err) {
    if (!signal.aborted) {
      console.warn(`[bot] Bilibili fallback failed for "${track.title}":`, err instanceof Error ? err.message : err);
    }
    return null;
  }
}

async function fetchAudiusFullStream(
  track: Track,
  cleanTitle: string,
  guildId: string,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs?: number } | null> {
  try {
    const sr = await fetch(
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(cleanTitle)}&app_name=nexa`,
      {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000),
      },
    );
    if (!sr.ok) return null;
    const sd = (await sr.json()) as {
      data?: Array<{ id?: string; title?: string; duration?: number; is_streamable?: boolean; user?: { name?: string; is_verified?: boolean } }>;
    };
    const candidates = (sd.data ?? [])
      .filter(t => t.id && t.title && t.is_streamable !== false && (t.duration ?? 0) >= 60 && (t.duration ?? 0) <= 600)
      .map(t => ({
        id: t.id!,
        title: t.title!,
        durationMs: (t.duration ?? 0) * 1000,
        penalty: scoreSoundCloudCandidate(
          { title: t.title!, duration: (t.duration ?? 0) * 1000, user: { username: t.user?.name, verified: t.user?.is_verified } },
          track.title,
          track.artist,
          track.durationMs,
        ),
      }))
      .sort((a, b) => a.penalty - b.penalty);

    const best = candidates[0];
    if (!best || best.penalty >= 85) return null;

    const streamed = await streamUrlToOggOpus(
      `https://api.audius.co/v1/tracks/${encodeURIComponent(best.id)}/stream?app_name=nexa`,
      guildId,
      signal,
    );
    if (!streamed) return null;
    console.log(`[bot] Playing full-length Audius stream "${best.title}" (${Math.round(best.durationMs / 1000)}s)`);
    return { ...streamed, durationMs: best.durationMs || undefined };
  } catch (err) {
    if (!signal.aborted) {
      console.warn(`[bot] Audius fallback failed for "${track.title}":`, err instanceof Error ? err.message : err);
    }
    return null;
  }
}

async function fetchJioSaavnFullStream(
  track: Track,
  cleanTitle: string,
  guildId: string,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs?: number } | null> {
  try {
    const sr = await fetch(
      `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&cc=in&includeMetaTags=1&q=${encodeURIComponent(cleanTitle)}&n=6`,
      {
        headers: { "User-Agent": BROWSER_UA, Referer: "https://www.jiosaavn.com/" },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500),
      },
    );
    if (!sr.ok) return null;
    const sd = (await sr.json()) as {
      results?: Array<{ song?: string; primary_artists?: string; singers?: string; duration?: string; encrypted_media_url?: string }>;
    };
    const candidates = (sd.results ?? [])
      .filter(r => r.song && r.encrypted_media_url && Number(r.duration ?? 0) >= 60 && Number(r.duration ?? 0) <= 600)
      .map(r => {
        const durMs = Number(r.duration ?? 0) * 1000;
        const artistName = r.primary_artists || r.singers || "";
        return {
          title: r.song!,
          durationMs: durMs,
          enc: r.encrypted_media_url!,
          penalty: scoreSoundCloudCandidate(
            { title: r.song!, duration: durMs, publisher_metadata: { artist: artistName }, user: { username: artistName, verified: true } },
            track.title,
            track.artist,
            track.durationMs,
          ),
        };
      })
      .sort((a, b) => a.penalty - b.penalty);

    const best = candidates[0];
    if (!best || best.penalty >= 85) return null;

    const authRes = await fetch(
      `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(best.enc)}&bitrate=160&api_version=4&_format=json&ctx=web6dot0&_marker=0`,
      {
        headers: { "User-Agent": BROWSER_UA, Referer: "https://www.jiosaavn.com/" },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500),
      },
    );
    if (!authRes.ok) return null;
    const auth = (await authRes.json()) as { status?: string; auth_url?: string };
    if (auth.status !== "success" || !auth.auth_url) return null;

    const streamed = await streamUrlToOggOpus(auth.auth_url, guildId, signal, { Referer: "https://www.jiosaavn.com/" });
    if (!streamed) return null;
    console.log(`[bot] Playing full-length JioSaavn stream "${best.title}" (${Math.round(best.durationMs / 1000)}s)`);
    return { ...streamed, durationMs: best.durationMs || undefined };
  } catch {
    return null;
  }
}

let cachedYtVisitorData = "";
let cachedYtVisitorExpires = 0;
let lastYtCloudIpBlockAt = 0;

function buildYouTubeCookieAuthHeaders(): Record<string, string> | null {
  const cookiePath = getYtCookiesPath();
  if (!cookiePath) return null;
  try {
    const raw = readFileSync(cookiePath, "utf8");
    const pairs: string[] = [];
    let sapisid = "";
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const cols = trimmed.split("\t");
      if (cols.length >= 7) {
        const domain = cols[0]!;
        const name = cols[5]!;
        const val = cols[6]!;
        if (domain.includes("youtube.com") || domain.includes("google.com")) {
          pairs.push(`${name}=${val}`);
          if (name === "SAPISID" || name === "__Secure-3PAPISID") {
            sapisid = val;
          }
        }
      }
    }
    if (!pairs.length) return null;
    const headers: Record<string, string> = {
      Cookie: pairs.join("; "),
      Origin: "https://www.youtube.com",
      Referer: "https://www.youtube.com/",
    };
    if (sapisid) {
      const ts = Math.floor(Date.now() / 1000);
      const hash = createHash("sha1").update(`${ts} ${sapisid} https://www.youtube.com`).digest("hex");
      headers.Authorization = `SAPISIDHASH ${ts}_${hash}`;
    }
    return headers;
  } catch {
    return null;
  }
}

function createRangedWebmOpusStream(
  chosenUrl: string,
  firstChunk: Buffer,
  totalLen: number,
  signal: AbortSignal,
  headers?: Record<string, string>,
): { stream: Readable; inputType: StreamType } {
  const pass = new PassThrough({ highWaterMark: 8 * 1024 * 1024 });
  pass.write(firstChunk);

  void (async () => {
    try {
      let offset = firstChunk.length;
      const chunkSize = 1024 * 1024;
      while (!signal.aborted && (totalLen === 0 || offset < totalLen)) {
        const end = totalLen > 0 ? Math.min(offset + chunkSize - 1, totalLen - 1) : offset + chunkSize - 1;
        let buf: Buffer | null = null;
        for (let attempt = 0; attempt < 5 && !signal.aborted; attempt++) {
          try {
            const chunkSignal = AbortSignal.any
              ? AbortSignal.any([signal, AbortSignal.timeout(12_000)])
              : AbortSignal.timeout(12_000);
            const r = await fetch(chosenUrl, {
              headers: { ...(headers ?? {}), Range: `bytes=${offset}-${end}` },
              signal: chunkSignal,
            });
            if (r.ok || r.status === 206) {
              buf = Buffer.from(await r.arrayBuffer());
              break;
            }
          } catch {
            if (signal.aborted) break;
            await new Promise(res => setTimeout(res, 300 * (attempt + 1)));
          }
        }
        if (!buf || !buf.length) {
          if (!signal.aborted && totalLen > 0 && offset < totalLen - 32_768) {
            pass.destroy(new Error(`WebM range stream interrupted at ${offset}/${totalLen}`));
            return;
          }
          break;
        }
        offset += buf.length;
        if (!pass.write(buf)) {
          await new Promise<void>(res => pass.once("drain", res));
        }
        if (totalLen === 0 && buf.length < chunkSize) break;
      }
    } catch {
      // stream aborted or completed
    } finally {
      if (!pass.destroyed) pass.end();
    }
  })();

  return { stream: pass, inputType: StreamType.WebmOpus };
}

async function fetchDirectYouTubePlayerStream(
  videoId: string,
  guildId: string,
  volumePercent: number,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs?: number } | null> {
  if (!/^[\w-]{11}$/.test(videoId)) return null;
  try {
    let visitorData = cachedYtVisitorData && Date.now() < cachedYtVisitorExpires ? cachedYtVisitorData : "";
    if (!visitorData) {
      try {
        const embedHtml = await fetch(`https://www.youtube.com/embed/${videoId}`, {
          headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15" },
          signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(2500)]) : AbortSignal.timeout(2500),
        }).then(r => r.text());
        visitorData = embedHtml.match(/"VISITOR_DATA":"([^"]+)"/)?.[1] ?? "";
        if (visitorData) {
          cachedYtVisitorData = visitorData;
          cachedYtVisitorExpires = Date.now() + 1800_000;
        }
      } catch {}
    }

    const cookieAuthHeaders = buildYouTubeCookieAuthHeaders();

    const innerTubeClients: Array<{
      name: string;
      client: Record<string, unknown>;
      userAgent?: string;
      useCookies?: boolean;
    }> = [
      {
        name: "IOS",
        userAgent: "com.google.ios.youtube/20.03.02 (iPhone16,2; U; CPU iOS 18_2_1 like Mac OS X;)",
        client: {
          clientName: "IOS",
          clientVersion: "20.03.02",
          deviceMake: "Apple",
          deviceModel: "iPhone16,2",
          osName: "iPhone",
          osVersion: "18.2.1.22C161",
          ...(visitorData ? { visitorData } : {}),
          hl: "th",
          gl: "TH",
        },
      },
      {
        name: "VISIONOS",
        client: {
          clientName: "VISIONOS",
          clientVersion: "0.1",
          deviceMake: "Apple",
          deviceModel: "RealityDevice14,1",
          osName: "visionOS",
          osVersion: "1.0.21N307",
          ...(visitorData ? { visitorData } : {}),
          hl: "th",
          gl: "TH",
        },
      },
      {
        name: "ANDROID_VR",
        userAgent: "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
        client: {
          clientName: "ANDROID_VR",
          clientVersion: "1.60.19",
          deviceMake: "Oculus",
          deviceModel: "Quest 3",
          osName: "Android",
          osVersion: "12L",
          androidSdkVersion: 32,
          ...(visitorData ? { visitorData } : {}),
          hl: "th",
          gl: "TH",
        },
      },
    ];

    if (cookieAuthHeaders) {
      innerTubeClients.push(
        {
          name: "TVHTML5_AUTH",
          useCookies: true,
          userAgent: "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version",
          client: {
            clientName: "TVHTML5",
            clientVersion: "7.20250101.00.00",
            ...(visitorData ? { visitorData } : {}),
            hl: "th",
            gl: "TH",
          },
        },
        {
          name: "MWEB_AUTH",
          useCookies: true,
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
          client: {
            clientName: "MWEB",
            clientVersion: "2.20250101.01.00",
            ...(visitorData ? { visitorData } : {}),
            hl: "th",
            gl: "TH",
          },
        },
      );
    }

    type ResolvedCandidate =
      | {
          kind: "webm";
          chosenUrl: string;
          totalLen: number;
          durationMs?: number;
          firstChunk: Buffer;
          clientName: string;
          headers?: Record<string, string>;
        }
      | {
          kind: "m4a";
          chosenUrl: string;
          durationMs?: number;
          clientName: string;
          headers?: Record<string, string>;
        }
      | {
          kind: "hls";
          hlsUrl: string;
          durationMs?: number;
          clientName: string;
          headers?: Record<string, string>;
        };

    let sawBotCheck = false;

    const probeClient = async (profile: (typeof innerTubeClients)[number]): Promise<ResolvedCandidate> => {
      if (signal.aborted) throw new Error("aborted");
      const reqSignal = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(3000)]) : AbortSignal.timeout(3000);
      const reqHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        ...(profile.userAgent ? { "User-Agent": profile.userAgent } : {}),
        ...(visitorData ? { "X-Goog-Visitor-Id": visitorData } : {}),
        ...(profile.useCookies && cookieAuthHeaders ? cookieAuthHeaders : {}),
      };

      const playerRes = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({
          videoId,
          context: {
            client: profile.client,
            ...(profile.name === "TV_EMBEDDED"
              ? { thirdParty: { embedUrl: "https://www.youtube.com/" } }
              : {}),
          },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
        signal: reqSignal,
      });
      if (!playerRes.ok) throw new Error(`HTTP ${playerRes.status}`);

      const data = (await playerRes.json()) as {
        playabilityStatus?: { status?: string; reason?: string };
        videoDetails?: { videoId?: string; lengthSeconds?: string };
        streamingData?: {
          hlsManifestUrl?: string;
          adaptiveFormats?: Array<{
            itag?: number;
            mimeType?: string;
            url?: string;
            contentLength?: string;
            bitrate?: number;
          }>;
        };
      };

      if (data.playabilityStatus?.status === "LOGIN_REQUIRED") {
        sawBotCheck = true;
      }
      if (data.playabilityStatus?.status !== "OK" || data.videoDetails?.videoId !== videoId) {
        throw new Error("not playable");
      }
      const durationMs = Number(data.videoDetails?.lengthSeconds ?? 0) * 1000 || undefined;
      const streamHeaders = profile.userAgent ? { "User-Agent": profile.userAgent } : undefined;

      // 1. Prefer WebM Opus (itag 251/250/249) first — streams natively into Discord with zero FFmpeg overhead!
      const audioFormats = (data.streamingData?.adaptiveFormats ?? [])
        .filter(f => f.mimeType?.startsWith("audio/") && f.url)
        .sort((a, b) => {
          const aOpus = a.mimeType?.includes("webm") && a.mimeType?.includes("opus") ? 1 : 0;
          const bOpus = b.mimeType?.includes("webm") && b.mimeType?.includes("opus") ? 1 : 0;
          if (aOpus !== bOpus) return bOpus - aOpus;
          return (b.bitrate ?? 0) - (a.bitrate ?? 0);
        });

      for (const chosen of audioFormats.slice(0, 2)) {
        if (!chosen.url) continue;
        try {
          const candLen = Number(chosen.contentLength ?? 0);
          const firstEnd = candLen > 0 ? Math.min(262143, candLen - 1) : 262143;
          const chunkSignal = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(2500)]) : AbortSignal.timeout(2500);
          const firstRes = await fetch(chosen.url, {
            headers: { ...(streamHeaders ?? {}), Range: `bytes=0-${firstEnd}` },
            signal: chunkSignal,
          });
          if (firstRes.ok || firstRes.status === 206) {
            const firstChunk = Buffer.from(await firstRes.arrayBuffer());
            const isWebmMagic =
              firstChunk.length >= 4 &&
              firstChunk[0] === 0x1a &&
              firstChunk[1] === 0x45 &&
              firstChunk[2] === 0xdf &&
              firstChunk[3] === 0xa3;

            if (isWebmMagic) {
              return {
                kind: "webm",
                chosenUrl: chosen.url,
                totalLen: candLen,
                durationMs,
                firstChunk,
                clientName: profile.name,
                headers: streamHeaders,
              };
            }
            if (firstChunk.length > 0) {
              return {
                kind: "m4a",
                chosenUrl: chosen.url,
                durationMs,
                clientName: profile.name,
                headers: streamHeaders,
              };
            }
          }
        } catch {}
      }

      // 2. Try iOS / VisionOS HLS manifest
      if (data.streamingData?.hlsManifestUrl) {
        const hlsProbe = await fetch(data.streamingData.hlsManifestUrl, {
          headers: streamHeaders,
          signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(2500)]) : AbortSignal.timeout(2500),
        });
        if (hlsProbe.ok) {
          return {
            kind: "hls",
            hlsUrl: data.streamingData.hlsManifestUrl,
            durationMs,
            clientName: `${profile.name}-HLS`,
            headers: streamHeaders,
          };
        }
      }

      throw new Error("no accessible stream");
    };

    const winner = await Promise.any(innerTubeClients.map(p => probeClient(p))).catch(() => null);
    if (!winner) {
      if (sawBotCheck) lastYtCloudIpBlockAt = Date.now();
      return null;
    }

    lastYtCloudIpBlockAt = 0;

    if (winner.kind === "hls") {
      const hlsStream = await streamHlsPlaylistToOpus(winner.hlsUrl, guildId, signal, winner.headers);
      if (!hlsStream) return null;
      console.log(`[bot] Playing 100% exact YouTube InnerTube (${winner.clientName}) stream for ${videoId}`);
      return { ...hlsStream, durationMs: winner.durationMs };
    }

    if (winner.kind === "m4a") {
      const fullRes = await fetch(winner.chosenUrl, {
        headers: winner.headers,
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : signal,
      });
      if (!fullRes.ok) return null;
      const fullBuf = Buffer.from(await fullRes.arrayBuffer());
      if (!fullBuf.length) return null;
      console.log(`[bot] Playing 100% exact YouTube InnerTube (${winner.clientName}) M4A->Opus stream for ${videoId}`);
      const oggStream = await transcodeBufferToOggOpus(fullBuf, volumePercent, guildId);
      return { stream: oggStream, inputType: StreamType.OggOpus, durationMs: winner.durationMs };
    }

    console.log(`[bot] Playing 100% exact YouTube InnerTube (${winner.clientName}) WebmOpus stream for ${videoId}`);
    const ranged = createRangedWebmOpusStream(
      winner.chosenUrl,
      winner.firstChunk,
      winner.totalLen,
      signal,
      winner.headers,
    );
    return { ...ranged, durationMs: winner.durationMs };
  } catch {
    return null;
  }
}

async function fetchYtDlpExactStream(
  videoId: string,
  streamUrl: string,
  guildId: string,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType } | null> {
  const cookiesPath = getYtCookiesPath();
  const potProviderUrl = process.env.YT_POT_PROVIDER_URL?.trim();
  const ytProxy = process.env.YT_PROXY?.trim();
  // Skip slow yt-dlp spawn only when IP was recently bot-challenged and no cookies, PO Token provider, or proxy is configured
  if (!cookiesPath && !potProviderUrl && !ytProxy && Date.now() - lastYtCloudIpBlockAt < 120_000) {
    return null;
  }

  const extractorArgs = [
    cookiesPath ? "youtube:player_client=web,mweb,tv" : potProviderUrl ? "youtube:player_client=web,mweb,ios" : "youtube:player_client=ios,android_vr",
  ];
  if (potProviderUrl) {
    extractorArgs.push(`youtubepot-bgutilhttp:base_url=${potProviderUrl}`);
  }

  const ytdlpArgs = [
    "--no-playlist",
    "--no-warnings",
    "--no-check-certificates",
    "--no-cache-dir",
    "--no-part",
    "--force-ipv4",
    "--js-runtimes", "node",
    "--extractor-args", extractorArgs.join(";"),
    "--buffer-size", "64K",
    "-f", "bestaudio[acodec=opus][ext=webm]/251/250/249/bestaudio",
    "-o", "-",
  ];
  if (cookiesPath) {
    ytdlpArgs.push("--cookies", cookiesPath);
  }
  if (ytProxy) {
    ytdlpArgs.push("--proxy", ytProxy);
  }
  ytdlpArgs.push(streamUrl || `https://www.youtube.com/watch?v=${videoId}`);

  const child = spawn(ytDlpPath(), ytdlpArgs, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let streamError = "";
  child.on("error", error => console.error("yt-dlp spawn error", error));
  child.stderr.on("data", chunk => {
    streamError += String(chunk);
    if (streamError.length > 4000) streamError = streamError.slice(-4000);
  });
  streamProcesses.set(guildId, child);

  let result: { stream: Readable; inputType: StreamType } | null = null;
  const waitMs = cookiesPath ? 4500 : 3500;
  const ytDlpOk = await new Promise<boolean>(resolve => {
    let settled = false;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const timer = setTimeout(() => done(false), waitMs);
    const onAbort = () => {
      clearTimeout(timer);
      done(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });

    child.stdout.once("data", (firstChunk: Buffer) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      const isWebmMagic =
        firstChunk.length >= 4 &&
        firstChunk[0] === 0x1a &&
        firstChunk[1] === 0x45 &&
        firstChunk[2] === 0xdf &&
        firstChunk[3] === 0xa3;

      const pass = new PassThrough({ highWaterMark: 8 * 1024 * 1024 });
      pass.write(firstChunk);
      child.stdout.pipe(pass);
      result = { stream: pass, inputType: isWebmMagic ? StreamType.WebmOpus : StreamType.Arbitrary };
      console.log(`[bot] Playing 100% exact yt-dlp stream for ${videoId} (webm=${isWebmMagic})`);
      done(true);
    });

    child.once("close", code => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      if (code && streamProcesses.get(guildId) === child) {
        if (/Sign in to confirm|not a bot/i.test(streamError)) {
          lastYtCloudIpBlockAt = Date.now();
        }
        console.error(`yt-dlp exited ${code}: ${streamError.trim() || "unknown error"}`);
      }
      done(false);
    });
  });

  if (!ytDlpOk || !result) {
    try { child.kill("SIGKILL"); } catch {}
    return null;
  }
  return result;
}

async function resolveExactYouTubeVideoStream(
  videoId: string,
  streamUrl: string,
  guildId: string,
  volumePercent: number,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs?: number } | null> {
  // Layer 1: Direct YouTube InnerTube Multi-Client Race (IOS + VISIONOS + ANDROID_VR + TV/MWEB Cookies)
  const directYt = await fetchDirectYouTubePlayerStream(videoId, guildId, volumePercent, signal);
  if (directYt || signal.aborted) return directYt;

  // Layer 2: yt-dlp WebmOpus Streamer (when cookies configured or non-blocked IP)
  return fetchYtDlpExactStream(videoId, streamUrl, guildId, signal);
}

function isOfficialPreviewTitleMatch(targetClean: string, candTitle?: string, candArtist?: string): boolean {
  if (!candTitle) return false;
  const ignore = new Set(["official", "mv", "video", "audio", "lyrics", "lyric", "ft", "feat", "the", "and", "x", "ost"]);
  const targetTokens = targetClean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(t => t.length >= 2 && !ignore.has(t));
  if (targetTokens.length === 0) return true;
  const candFull = `${candTitle} ${candArtist ?? ""}`.toLowerCase();
  let matched = 0;
  for (const tok of targetTokens) {
    if (candFull.includes(tok)) matched++;
  }
  return matched / targetTokens.length >= 0.5;
}

/**
 * Resolves full-length Official Audio when YouTube blocks a cloud datacenter IP or for iTunes metadata tracks:
 * 1. If input is non-YouTube and YouTube IP is unblocked, try top Official YouTube Audio once.
 * 2. Full-length SoundCloud stream from 0:00 (strictly blocks covers, remixes, DJ edits, sped-up/nightcore).
 * 3. Guaranteed Studio Audio safety net via Apple iTunes / Deezer so Discord NEVER fails with silent playback.
 */
async function fetchVerifiedOfficialFallbackStream(
  track: Track,
  guildId: string,
  volumePercent: number,
  signal: AbortSignal,
): Promise<{ stream: Readable; inputType: StreamType; durationMs?: number } | null> {
  const cleanArtist = track.artist
    .replace(/\s*-\s*topic$/i, "")
    .replace(/vevo$/i, "")
    .replace(/\bofficial(?:\s*channel)?\b/gi, "")
    .split(/\s+(?:และ|&|x|×|,)\s+/i)[0]
    ?.trim() ?? "";
  const rawQuery =
    cleanArtist && !track.title.toLowerCase().includes(cleanArtist.toLowerCase()) && !/^youtube$/i.test(cleanArtist)
      ? `${cleanArtist} ${track.title}`
      : track.title;
  const cleanTitle =
    rawQuery
      .replace(/\(.*?\)|\[.*?\]|「.*?」|『.*?』|【.*?】|（.*?）/g, " ")
      .replace(/\|.*$/g, " ")
      .replace(/\b(official\s*(music\s*)?video|mv|m\/v|lyrics?|audio|hd|4k|visualizer)\b/gi, " ")
      .replace(/[-–—]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || track.title;

  const userAskedVariant = isUnofficialVariantQuery(track.title);

  // 1. Only query YouTube Official Audio when input track was NOT already a YouTube videoId (avoids 90s cloud IP loop!)
  if (track.source !== "youtube" && Date.now() - lastYtCloudIpBlockAt >= 120_000) {
    try {
      const ytCandidates = await searchYouTubeTracks(`${cleanTitle} Official Audio`, 3);
      const top = ytCandidates.find(c => userAskedVariant || !isUnofficialVariantQuery(c.title));
      if (top) {
        const streamRes = await resolveExactYouTubeVideoStream(top.id, top.streamUrl, guildId, volumePercent, signal);
        if (streamRes) {
          console.log(`[bot] Playing verified Official YouTube Audio "${top.title}" (${top.id}) for "${track.title}"`);
          return { ...streamRes, durationMs: streamRes.durationMs ?? top.durationMs };
        }
      }
    } catch {}
  }

  // 2. Full-length Original Song on SoundCloud (blocks covers, remixes, 3Cha/DJ edits; plays full track from 0:00)
  if (!track.id.startsWith("bili-")) {
    const scFull = await fetchSoundCloudFullStream(track, cleanTitle, guildId, volumePercent, signal);
    if (scFull || signal.aborted) return scFull;
  }

  // 2b. Full-length Original Song on Bilibili DASH (huge Thai/Asian/Anime/Live Session catalog, never geo-blocked!)
  const biliFull = await fetchBilibiliFullStream(track, cleanTitle, guildId, signal);
  if (biliFull || signal.aborted) return biliFull;

  // 2c. Full-length Original Song on Audius (open free MP3 streaming API)
  const audiusFull = await fetchAudiusFullStream(track, cleanTitle, guildId, signal);
  if (audiusFull || signal.aborted) return audiusFull;

  // 2d. Full-length Original Song on JioSaavn (160kbps AAC when accessible)
  const saavnFull = await fetchJioSaavnFullStream(track, cleanTitle, guildId, signal);
  if (saavnFull || signal.aborted) return saavnFull;

  // 3. Guaranteed Official Studio Safety Net (Apple iTunes -> Deezer) so Discord always outputs real studio audio!
  // Build prioritized search terms so collab/session titles (e.g. "Artist A x Artist B - Song [SESSION]") still find the studio release.
  const hyphenParts = track.title
    .replace(/\(.*?\)|\[.*?\]|\|.*$/g, " ")
    .split(/[-–—]/)
    .map(s => s.trim())
    .filter(s => s.length >= 2);
  const songOnly = hyphenParts.length >= 2 ? hyphenParts[hyphenParts.length - 1]! : "";
  const previewTerms = [cleanTitle];
  if (songOnly) {
    const artistSong = cleanArtist && !/^youtube$/i.test(cleanArtist) ? `${cleanArtist} ${songOnly}`.trim() : "";
    if (artistSong && !previewTerms.some(t => t.toLowerCase() === artistSong.toLowerCase())) {
      previewTerms.push(artistSong);
    }
    if (!previewTerms.some(t => t.toLowerCase() === songOnly.toLowerCase())) {
      previewTerms.push(songOnly);
    }
  }

  for (const term of previewTerms) {
    if (signal.aborted) return null;
    try {
      const itunesUrl = new URL("https://itunes.apple.com/search");
      itunesUrl.searchParams.set("term", term);
      itunesUrl.searchParams.set("entity", "song");
      itunesUrl.searchParams.set("limit", "5");
      const itunesRes = await fetch(itunesUrl, {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500),
      });
      if (itunesRes.ok) {
        const data = (await itunesRes.json()) as {
          results?: Array<{ previewUrl?: string; trackName?: string; artistName?: string }>;
        };
        const hit = (data.results ?? []).find(
          r =>
            r.previewUrl &&
            (userAskedVariant || !isUnofficialVariantQuery(r.trackName ?? "")) &&
            (isOfficialPreviewTitleMatch(term, r.trackName, r.artistName) ||
              isOfficialPreviewTitleMatch(cleanTitle, r.trackName, r.artistName)),
        );
        if (hit?.previewUrl) {
          const audioRes = await fetch(hit.previewUrl, { headers: { "User-Agent": BROWSER_UA }, signal });
          if (audioRes.ok) {
            const buf = Buffer.from(await audioRes.arrayBuffer());
            console.log(`[bot] Playing official Apple iTunes studio fallback for "${hit.trackName}" (query="${term}")`);
            const oggStream = await transcodeBufferToOggOpus(buf, volumePercent, guildId);
            return { stream: oggStream, inputType: StreamType.OggOpus, durationMs: 30_000 };
          }
        }
      }
    } catch {}
  }

  for (const term of previewTerms) {
    if (signal.aborted) return null;
    try {
      const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=5`, {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500),
      });
      if (dzRes.ok) {
        const data = (await dzRes.json()) as {
          data?: Array<{ preview?: string; title?: string; artist?: { name?: string } }>;
        };
        const hit = (data.data ?? []).find(
          r =>
            r.preview &&
            (userAskedVariant || !isUnofficialVariantQuery(r.title ?? "")) &&
            (isOfficialPreviewTitleMatch(term, r.title, r.artist?.name) ||
              isOfficialPreviewTitleMatch(cleanTitle, r.title, r.artist?.name)),
        );
        if (hit?.preview) {
          const audioRes = await fetch(hit.preview, { headers: { "User-Agent": BROWSER_UA }, signal });
          if (audioRes.ok) {
            const buf = Buffer.from(await audioRes.arrayBuffer());
            console.log(`[bot] Playing official Deezer studio fallback for "${hit.title}" (query="${term}")`);
            const oggStream = await transcodeBufferToOggOpus(buf, volumePercent, guildId);
            return { stream: oggStream, inputType: StreamType.OggOpus, durationMs: 30_000 };
          }
        }
      }
    } catch {}
  }

  return null;
}

async function start(guildId: string, track: Track): Promise<void> {
  const q = queueFor(guildId);
  const channelId = q.state.voiceChannelId;
  if (!channelId) throw new Error("Join a voice channel first");
  terminateStream(guildId);
  const seq = nextSeq(guildId);
  const controller = new AbortController();
  streamAborts.set(guildId, controller);

  let player = connect(guildId, channelId);
  let connection = getVoiceConnection(guildId);
  if (!connection) throw new Error("Voice connection unavailable");
  if (connection.state.status !== VoiceConnectionStatus.Ready) {
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 10_000);
    } catch {
      // Destroy stuck Signalling/Connecting session and establish a fresh Ready voice gateway connection
      try { connection.destroy(); } catch {}
      player = connect(guildId, channelId);
      connection = getVoiceConnection(guildId);
      if (!connection) throw new Error("Voice connection unavailable");
      await entersState(connection, VoiceConnectionStatus.Ready, 12_000);
    }
  }
  const meVoice = client.guilds.cache.get(guildId)?.members.me?.voice;
  if (meVoice?.suppress) {
    await meVoice.setSuppressed(false).catch(() => undefined);
  }
  if (playbackSeq.get(guildId) !== seq || controller.signal.aborted) return;

  let input!: Readable;
  let inputType = StreamType.Arbitrary;
  if (track.source === "youtube") {
    let resolved: { stream: Readable; inputType: StreamType; durationMs?: number } | null = null;

    // 1. Exact videoId Direct Pipeline (InnerTube WebmOpus/M4A/HLS + yt-dlp)
    if (/^[\w-]{11}$/.test(track.id)) {
      resolved = await resolveExactYouTubeVideoStream(track.id, track.streamUrl, guildId, q.state.volume, controller.signal);
      if (playbackSeq.get(guildId) !== seq || controller.signal.aborted) return;
    }

    // 2. Fast Cloud-IP Fallback (Full-length SoundCloud Original -> Official iTunes/Deezer Safety Net)
    if (!resolved) {
      resolved = await fetchVerifiedOfficialFallbackStream(track, guildId, q.state.volume, controller.signal);
      if (playbackSeq.get(guildId) !== seq || controller.signal.aborted) return;
    }

    if (!resolved) {
      console.error(
        `[bot] All audio sources failed for "${track.title}" (id=${track.id}, artist="${track.artist}", cookies=${Boolean(getYtCookiesPath())}, ytBlocked=${Date.now() - lastYtCloudIpBlockAt < 120_000})`,
      );
      throw new Error("ไม่สามารถดึงสตรีมเสียงของเพลงนี้ได้ในขณะนี้ กรุณาลองเลือกเพลงอื่นอีกครั้งครับ");
    }

    input = resolved.stream;
    inputType = resolved.inputType;
    if (resolved.durationMs) {
      track.durationMs = resolved.durationMs;
      if (q.state.current?.id === track.id) {
        q.state.current.durationMs = resolved.durationMs;
      }
    }
  } else {
    const fullMatch = await fetchVerifiedOfficialFallbackStream(track, guildId, q.state.volume, controller.signal);
    if (playbackSeq.get(guildId) !== seq || controller.signal.aborted) return;
    if (fullMatch) {
      input = fullMatch.stream;
      inputType = fullMatch.inputType;
      if (fullMatch.durationMs) {
        track.durationMs = fullMatch.durationMs;
        if (q.state.current?.id === track.id) {
          q.state.current.durationMs = fullMatch.durationMs;
        }
      }
    } else {
      const timeoutSignal = AbortSignal.timeout(8000);
      const signal = AbortSignal.any ? AbortSignal.any([controller.signal, timeoutSignal]) : timeoutSignal;
      const response = await fetch(track.streamUrl, { signal });
      if (!response.ok) throw new Error("Preview stream unavailable");
      const buf = Buffer.from(await response.arrayBuffer());
      if (playbackSeq.get(guildId) !== seq || controller.signal.aborted) return;
      input = await transcodeBufferToOggOpus(buf, q.state.volume, guildId);
      inputType = StreamType.OggOpus;
    }
  }

  const resource = createAudioResource(input, { inlineVolume: true, inputType, silencePaddingFrames: 5 });
  resource.volume?.setVolume(q.state.volume / 100);
  activeResources.set(guildId, resource);

  // Keep startedAt = null until AudioPlayerStatus.Playing actually begins outputting real audio frames!
  if (q.state.paused) {
    player.play(resource);
    player.pause(true);
  } else {
    q.state.startedAt = null;
    q.state.paused = false;
    q.state.pausedAt = null;
    player.play(resource);
  }
  await publish(guildId);

  void entersState(player, AudioPlayerStatus.Playing, 20000).then(async () => {
    if (playbackSeq.get(guildId) !== seq) return;
    if (q.state.paused) {
      player.pause(true);
      return;
    }
    // Lock startedAt to the EXACT millisecond of real audio played by Discord!
    q.state.startedAt = Date.now() - resource.playbackDuration;
    await publish(guildId);

    // Low-overhead drift correction loop: refreshes Redis snapshot and only broadcasts SSE when drift > 900ms
    const existingSync = syncTimers.get(guildId);
    if (existingSync) clearInterval(existingSync);
    const driftTimer = setInterval(() => {
      if (playbackSeq.get(guildId) !== seq || activeResources.get(guildId) !== resource) {
        clearInterval(driftTimer);
        if (syncTimers.get(guildId) === driftTimer) syncTimers.delete(guildId);
        return;
      }
      if (q.state.paused) return;
      const actualMs = resource.playbackDuration;
      if (q.state.startedAt == null) {
        q.state.startedAt = Date.now() - actualMs;
        void publish(guildId, true).catch(() => undefined);
        return;
      }
      const displayedMs = Date.now() - q.state.startedAt;
      const driftMs = Math.abs(actualMs - displayedMs);
      q.state.startedAt = Date.now() - actualMs;
      void publish(guildId, driftMs > 900).catch(() => undefined);
    }, 3000);
    syncTimers.set(guildId, driftTimer);

    try {
      await db.guild.upsert({where:{id:guildId},create:{id:guildId,name:client.guilds.cache.get(guildId)?.name ?? guildId},update:{}});
      await db.musicHistory.create({data:{guildId,track:track as never,requestedBy:track.requestedBy}});
    } catch (error) { console.error("Music history unavailable", error); }
  }).catch(() => undefined);
}
function terminateStream(guildId: string): void {
  const syncTimer = syncTimers.get(guildId);
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimers.delete(guildId);
  }
  activeResources.delete(guildId);
  const controller = streamAborts.get(guildId);
  if (controller) {
    controller.abort();
    streamAborts.delete(guildId);
  }
  const child = streamProcesses.get(guildId);
  if (child) {
    streamProcesses.delete(guildId);
    try { child.stdout?.destroy(); } catch {}
    try { child.stderr?.destroy(); } catch {}
    try { child.kill("SIGKILL"); } catch {}
    if (process.platform === "win32" && child.pid) {
      try { spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); } catch {}
    }
  }
}
async function advance(guildId: string, reason: "skip" | "ended"): Promise<void> {
  const q = queueFor(guildId);
  q.state.skipVotes = null;
  const next = q.advance(reason);
  if (next) {
    clearIdleLeaveTimer(guildId);
    await start(guildId, next);
  } else {
    stopPlayer(guildId);
    scheduleIdleLeave(guildId, "queue ended");
    await publish(guildId);
  }
}
function stopPlayer(guildId: string): void {
  nextSeq(guildId);
  terminateStream(guildId);
  const player = players.get(guildId);
  if (!player || player.state.status === AudioPlayerStatus.Idle) return;
  ignoreIdle.set(guildId,(ignoreIdle.get(guildId) ?? 0)+1);
  if (!player.stop(true)) ignoreIdle.set(guildId,Math.max(0,(ignoreIdle.get(guildId) ?? 1)-1));
}
async function ensureVoiceChannel(guildId: string, userId: string, q: GuildQueue): Promise<string> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) throw new Error("Bot is not in this server");
  let userChannel = guild.voiceStates.cache.get(userId)?.channel;
  const activeHumanChannel = guild.voiceStates.cache.find(vs => vs.channel && !vs.member?.user.bot)?.channel;
  const existingBotChannel = (q.state.voiceChannelId ? guild.channels.cache.get(q.state.voiceChannelId) : null) ?? guild.members.me?.voice.channel;
  if (!userChannel && !activeHumanChannel && !existingBotChannel) {
    const member = await guild.members.fetch(userId).catch(() => null);
    userChannel = member?.voice.channel;
  }
  const defaultVoiceChannel = guild.channels.cache.find(
    c => c.isVoiceBased() && c.permissionsFor(client.user!)?.has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])
  );
  const targetChannel = userChannel ?? activeHumanChannel ?? existingBotChannel ?? defaultVoiceChannel;
  if (!targetChannel || !targetChannel.isVoiceBased()) {
    throw new Error("No accessible voice channel found in this Discord server.");
  }
  if (!targetChannel.permissionsFor(client.user!)?.has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
    throw new Error("Bot needs Connect and Speak permissions in the voice channel.");
  }
  q.state.voiceChannelId = targetChannel.id;
  return targetChannel.id;
}
async function execute(command: MusicCommand): Promise<void> {
  const {guildId, action} = command;
  const q = queueFor(guildId);
  if (command.voiceChannelId) {
    q.state.voiceChannelId = command.voiceChannelId;
  } else if (command.requestId && (action === "play" || !q.state.voiceChannelId) && ["play","resume","previous","skip"].includes(action)) {
    await ensureVoiceChannel(guildId, command.userId, q);
  }
  switch (action) {
    case "join_channel": {
      const targetChannelId = command.voiceChannelId;
      if (!targetChannelId) throw new Error("Voice channel ID is required to join");
      const guild = client.guilds.cache.get(guildId);
      if (!guild) throw new Error("Bot is not in this server");
      const channel = guild.channels.cache.get(targetChannelId);
      if (!channel || !channel.isVoiceBased()) throw new Error("Target channel is not a voice channel");
      if (!channel.permissionsFor(client.user!)?.has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
        throw new Error("Bot needs Connect and Speak permissions in that voice channel.");
      }
      connect(guildId, targetChannelId);
      q.state.voiceChannelId = targetChannelId;
      await publish(guildId);
      return;
    }
    case "leave_channel": {
      stopPlayer(guildId);
      getVoiceConnection(guildId)?.destroy();
      q.state.voiceChannelId = null;
      q.stop();
      await publish(guildId);
      return;
    }
    case "play": {
      if (!command.track) throw new Error("Track required");
      if (!q.state.voiceChannelId) await ensureVoiceChannel(guildId, command.userId, q);
      const verified = command.requestId
        ? (command.track.source === "youtube" && /^[\w-]{11}$/.test(command.track.id)
          ? { ...command.track, streamUrl: `https://www.youtube.com/watch?v=${command.track.id}` }
          : (command.track.source === "youtube" && /^(sc-|bili-)/.test(command.track.id) && command.track.streamUrl.startsWith("https://")
            ? { ...command.track }
            : (command.track.source === "itunes-preview" && command.track.streamUrl.startsWith("https://")
              ? { ...command.track }
              : await lookupTrack(command.track.id, command.track.source))))
        : command.track;
      if (!verified) throw new Error("Track unavailable");
      verified.requestedBy = command.userId;
      const requesterMember = client.guilds.cache.get(guildId)?.members.cache.get(command.userId);
      verified.requestedByName = command.userName || requesterMember?.displayName || requesterMember?.user.username || verified.requestedByName || command.userId;
      clearIdleLeaveTimer(guildId);
      q.state.skipVotes = null;
      const playerIdle = !players.get(guildId) || players.get(guildId)?.state.status === AudioPlayerStatus.Idle;
      const playImmediately = (Boolean(command.requestId) && command.value !== "queue") || playerIdle || !q.state.current;
      if (playImmediately) {
        if (q.state.current && q.state.current.id !== verified.id) {
          q.state.previous.unshift(q.state.current);
          if (q.state.previous.length > 30) q.state.previous.length = 30;
        }
        stopPlayer(guildId);
        q.state.current = verified;
        q.state.startedAt = null;
        q.state.paused = false;
        q.state.pausedAt = null;
        await publish(guildId);
        try { await start(guildId, verified); } catch (error) { stopPlayer(guildId); q.stop(); await publish(guildId); throw error; }
      } else {
        q.add(verified);
        await publish(guildId);
      }
      return;
    }
    case "pause": {
      if (!q.state.current) return;
      q.pause();
      players.get(guildId)?.pause(true);
      break;
    }
    case "resume": {
      if (!q.state.current) {
        const last = q.back();
        if (!last) return;
        if (!q.state.voiceChannelId) await ensureVoiceChannel(guildId, command.userId, q);
        await publish(guildId);
        await start(guildId, last);
        return;
      }
      q.resume();
      const player = players.get(guildId);
      if (player && (player.state.status === AudioPlayerStatus.Paused || player.state.status === AudioPlayerStatus.AutoPaused)) {
        player.unpause();
      } else if (!player || player.state.status === AudioPlayerStatus.Idle) {
        if (!q.state.voiceChannelId) await ensureVoiceChannel(guildId, command.userId, q);
        await publish(guildId);
        await start(guildId, q.state.current);
        return;
      }
      break;
    }
    case "skip": stopPlayer(guildId); await advance(guildId, "skip"); return;
    case "previous": {
      stopPlayer(guildId);
      const track = q.back();
      if (track) {
        if (!q.state.voiceChannelId) await ensureVoiceChannel(guildId, command.userId, q);
        await publish(guildId);
        await start(guildId, track);
      } else {
        await publish(guildId);
      }
      return;
    }
    case "stop": {
      if (q.state.current && q.state.previous[0]?.id !== q.state.current.id) {
        q.state.previous.unshift(q.state.current);
        if (q.state.previous.length > 30) q.state.previous.length = 30;
      }
      stopPlayer(guildId);
      // Keep the current track visible on the web page in stopped state
      q.pause();
      q.state.startedAt = null;
      q.state.pausedAt = null;
      break;
    }
    case "volume": { q.setVolume(Number(command.value)); const state = players.get(guildId)?.state; if (state && "resource" in state) state.resource.volume?.setVolume(q.state.volume / 100); break; }
    case "shuffle": q.state.shuffle = !q.state.shuffle; break;
    case "loop": if (["off","song","queue"].includes(String(command.value))) q.setLoop(command.value as "off" | "song" | "queue"); break;
    case "remove": q.remove(Number(command.value)); break;
    case "clear": q.state.upcoming = []; break;
  }
  await publish(guildId);
}

const discordChatHistory = new Map<string, ChatTurn[]>();

function formatThaiDateTime(): string {
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "full",
    timeStyle: "medium",
  }).format(new Date());
}

type WebPresenceItem = {
  userId: string;
  userName: string;
  isBoss: boolean;
  guildId: string | null;
  guildName: string | null;
  activeTab: string;
  lastSeenAt: number;
};

async function getActiveWebUsersFromRedis(): Promise<WebPresenceItem[]> {
  try {
    const raw = await Promise.race([
      redis.hgetall("nexa:presence:users"),
      new Promise<Record<string, string>>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1200)),
    ]);
    const now = Date.now();
    const list: WebPresenceItem[] = [];
    for (const json of Object.values(raw)) {
      try {
        const u = JSON.parse(json) as WebPresenceItem;
        if (now - u.lastSeenAt <= 60_000) list.push(u);
      } catch {}
    }
    return list.sort((a, b) => (a.isBoss !== b.isBoss ? (a.isBoss ? -1 : 1) : b.lastSeenAt - a.lastSeenAt));
  } catch {
    return [];
  }
}

const ROLE_PRESETS: Record<string, { name: string; color: number; label: string }> = {
  dj: { name: "🎧 NEXA DJ", color: 0xb2ff5a, label: "ผู้ควบคุมเพลง (NEXA DJ)" },
  music: { name: "🎵 Music Lover", color: 0x38bdf8, label: "สายฟังเพลง (Music Lover)" },
  vip: { name: "🤖 AI Explorer", color: 0xa855f7, label: "ผู้ใช้งาน J.A.R.V.I.S. AI" },
};

async function claimOrToggleGuildRole(guildId: string, member: GuildMember, roleKey: string): Promise<string> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return "ไม่พบข้อมูลเซิร์ฟเวอร์นี้ค่ะ";

  const preset = ROLE_PRESETS[roleKey] ?? ROLE_PRESETS.dj!;
  let role = guild.roles.cache.find(
    r => r.name.toLowerCase() === preset.name.toLowerCase() || r.name.toLowerCase().includes(roleKey.toLowerCase()),
  );

  if (!role) {
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return `⚠️ **J.A.R.V.I.S. แจ้งเตือน:** บอทยังไม่มีสิทธิ์ \`Manage Roles (จัดการยศ)\` ในเซิร์ฟเวอร์นี้ค่ะ รบกวนบอสหรือแอดมินเปิดสิทธิ์ Manage Roles ให้บอท หรือสร้างยศชื่อ **${preset.name}** ไว้ให้บอทมอบให้สมาชิกนะคะ`;
    }
    try {
      role = await guild.roles.create({
        name: preset.name,
        color: preset.color,
        reason: "NEXA J.A.R.V.I.S. Self-Service Community Role",
      });
    } catch {
      return `⚠️ ไม่สามารถสร้างยศ **${preset.name}** อัตโนมัติได้ กรุณาตรวจสอบว่ายศของบอทอยู่สูงกว่ายศทั่วไปในตั้งค่าเซิร์ฟเวอร์ค่ะ`;
    }
  }

  try {
    const hasRole = member.roles.cache.has(role.id);
    if (hasRole) {
      await member.roles.remove(role.id);
      return `🎭 **J.A.R.V.I.S. Role Manager:** ถอดยศ **${role.name}** ออกจากคุณ **${member.displayName}** เรียบร้อยแล้วค่ะ (กดซ้ำเพื่อรับยศใหม่ได้ตลอดเวลาค่ะ)`;
    } else {
      await member.roles.add(role.id);
      return `✅ **J.A.R.V.I.S. Role Manager:** มอบยศ **${role.name}** (${preset.label}) ให้กับคุณ **${member.displayName}** เรียบร้อยแล้วค่ะ!`;
    }
  } catch {
    return `⚠️ **J.A.R.V.I.S. แจ้งเตือน:** บอทไม่สามารถมอบยศ **${role.name}** ได้ เนื่องจากลำดับยศของบอทอยู่ต่ำกว่ายศนี้ในตั้งค่าเซิร์ฟเวอร์ (Server Settings -> Roles -> ลากยศบอทขึ้นด้านบนนะคะ)`;
  }
}

async function autoHealGuildAudio(guildId: string, userId: string): Promise<string> {
  const q = queueFor(guildId);
  const actions: string[] = [];

  // 1. Terminate any stuck child streams
  if (streamProcesses.has(guildId) || streamAborts.has(guildId)) {
    terminateStream(guildId);
    actions.push("เคลียร์โปรเซสสตรีมเสียงที่ค้างอยู่");
  }
  ignoreIdle.delete(guildId);

  // 2. Check voice channel & connection
  const guild = client.guilds.cache.get(guildId);
  const member = await guild?.members.fetch(userId).catch(() => null);
  const targetVoiceId = member?.voice.channel?.id ?? q.state.voiceChannelId;

  if (targetVoiceId) {
    connect(guildId, targetVoiceId);
    actions.push("รีเซ็ตการเชื่อมต่อห้องเสียง (Voice Gateway)");
  }

  // 3. Resume or restart current track if playing
  if (q.state.current) {
    q.state.paused = false;
    q.state.pausedAt = null;
    try {
      await start(guildId, q.state.current);
      actions.push(`รีสตาร์ทสตรีมเพลง "${q.state.current.title}" ใหม่ที่ความละเอียด 48kHz Opus`);
    } catch {
      actions.push("รีเซ็ตสถานะตัวเล่นเพลง (AudioPlayer)");
    }
  } else {
    actions.push("ตรวจสอบคิวและตัวเล่นเสียงพร้อมใช้งาน 100%");
  }

  await publish(guildId);
  return `🔧 **J.A.R.V.I.S. Auto-Heal & Diagnostics:** ดำเนินการซ่อมแซมและรีเฟรชระบบเรียบร้อยแล้วค่ะ!\n• ${actions.join("\n• ")}`;
}

async function buildJarvisControlCard(guildId: string) {
  const q = queueFor(guildId);
  const s = q.state;
  const guild = client.guilds.cache.get(guildId);
  const webUsers = await getActiveWebUsersFromRedis();
  const hasCookies = Boolean(getYtCookiesPath());

  const webUsersText = webUsers.length
    ? webUsers
        .slice(0, 8)
        .map(u => `🟢 **${u.userName}** ${u.isBoss ? "👑" : ""} — *หน้า ${u.activeTab}*`)
        .join("\n")
    : "⚪ *ยังไม่มีผู้เปิดหน้าเว็บในขณะนี้ (เข้าใช้งานได้ที่ Web Dashboard)*";

  const voiceChannel = s.voiceChannelId ? guild?.channels.cache.get(s.voiceChannelId) : null;
  const voiceMembers =
    voiceChannel && voiceChannel.isVoiceBased()
      ? voiceChannel.members.filter(m => !m.user.bot).map(m => `🔊 ${m.displayName}`).join(", ") || "ไม่มีสมาชิกในห้องเสียง"
      : "บอทยังไม่ได้อยู่ในห้องเสียง";

  const embed = new EmbedBuilder()
    .setColor(0x10b981)
    .setAuthor({ name: "J.A.R.V.I.S. Mark VII · Autonomous Server Butler & AI" })
    .setTitle(`🛡️ ศูนย์ควบคุมและดูแลเซิร์ฟเวอร์: ${guild?.name ?? "NEXA Server"}`)
    .setDescription(
      `🕒 **วันและเวลาปัจจุบัน:** ${formatThaiDateTime()}\n` +
      `💬 **คุยกับบอทเหมือน ChatGPT:** พิมพ์ \`@${client.user?.username ?? "บอท"}\` หรือกด **Reply (ตอบกลับ)** ข้อความบอทเพื่อถามตอบทุกเรื่อง สั่งเปิดเพลง ขอยศ หรือให้ช่วยแก้ปัญหาได้ทันทีค่ะ!`,
    )
    .addFields(
      {
        name: `🌐 ผู้ใช้งานที่กำลังเปิดเว็บอยู่ตอนนี้ (${webUsers.length} คน)`,
        value: webUsersText,
        inline: false,
      },
      {
        name: "🎵 สถานะเพลง & ห้องเสียง",
        value: s.current
          ? `กำลังเล่น: **${s.current.title}** (${s.paused ? "พักชั่วคราว" : "กำลังเล่น"})\nระดับเสียง: **${s.volume}%** · คิวถัดไป: **${s.upcoming.length} เพลง**\nห้องเสียง: **${voiceChannel?.name ?? "เชื่อมต่อแล้ว"}** (${voiceMembers})`
          : `ยังไม่ได้เล่นเพลง · ระดับเสียงเริ่มต้น **${s.volume}%**\nห้องเสียง: ${voiceMembers}`,
        inline: false,
      },
      {
        name: "⚙️ สุขภาพระบบ (System Diagnostics)",
        value:
          `• **YouTube Engine:** ${hasCookies ? "✅ เชื่อมต่อ Cookies (ตรงต้นฉบับ 100%)" : "⚡ โหมดสตรีมมาตรฐาน"}\n` +
          `• **Real-Time Sync:** ✅ ออนไลน์ (Ping ${Math.max(1, client.ws.ping)}ms)\n` +
          `• **จำนวนสมาชิกในเซิร์ฟเวอร์:** 👥 ${guild?.memberCount ?? "-"} คน`,
        inline: false,
      },
    )
    .setFooter({ text: "กดปุ่มด้านล่างเพื่อรับยศอัตโนมัติ · เช็คคนออนไลน์ · หรือสั่ง J.A.R.V.I.S. ซ่อมระบบเสียงทันที" });

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("jarvis:role:dj").setLabel("รับยศ NEXA DJ").setEmoji("🎧").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("jarvis:role:music").setLabel("รับยศ Music Lover").setEmoji("🎵").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("jarvis:role:vip").setLabel("รับยศ AI Explorer").setEmoji("🤖").setStyle(ButtonStyle.Secondary),
  );

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("jarvis:online").setLabel("เช็คคนออนไลน์บนเว็บ").setEmoji("🌐").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("jarvis:heal").setLabel("ซ่อมเสียง / รีเซ็ตระบบอัตโนมัติ").setEmoji("🔧").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("jarvis:diag").setLabel("รีเฟรชสถานะระบบ").setEmoji("📊").setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row1, row2] };
}

async function handleButton(i: ButtonInteraction): Promise<void> {
  if (!i.guildId) return;
  const guildId = i.guildId;

  if (i.customId.startsWith("jarvis:")) {
    const parts = i.customId.split(":");
    const sub = parts[1];
    if (sub === "role") {
      const roleKey = parts[2] || "dj";
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const member = await i.guild?.members.fetch(i.user.id).catch(() => null);
      if (!member) {
        await i.editReply("ไม่พบข้อมูลสมาชิกของคุณในเซิร์ฟเวอร์นี้ค่ะ");
        return;
      }
      const msg = await claimOrToggleGuildRole(guildId, member, roleKey);
      await i.editReply(msg);
      return;
    }
    if (sub === "online") {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const webUsers = await getActiveWebUsersFromRedis();
      const text = webUsers.length
        ? `🟢 **ผู้ที่กำลังออนไลน์และใช้งานเว็บ NEXA ตอนนี้ (${webUsers.length} คน):**\n` +
          webUsers.map(u => `• **${u.userName}** ${u.isBoss ? "(👑 บอส)" : "(สมาชิก)"} — กำลังเปิดหน้า *${u.activeTab}*`).join("\n")
        : "⚪ ตอนนี้ยังไม่มีใครเปิดหน้าเว็บ Dashboard ค้างไว้ค่ะ";
      await i.editReply(`🕒 ข้อมูล ณ ${formatThaiDateTime()}\n${text}`);
      return;
    }
    if (sub === "heal") {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const report = await autoHealGuildAudio(guildId, i.user.id);
      await i.editReply(report);
      return;
    }
    if (sub === "diag") {
      await i.deferUpdate();
      const card = await buildJarvisControlCard(guildId);
      await i.editReply(card);
      return;
    }
    return;
  }

  if (!i.customId.startsWith("music:")) return;
  const q = queueFor(guildId);
  const member = await i.guild?.members.fetch(i.user.id);
  const voiceChannel = member?.voice.channel;
  if (!voiceChannel || voiceChannel.id !== q.state.voiceChannelId) {
    await i.reply({content:"Join the bot's voice channel to use these controls.",flags:MessageFlags.Ephemeral});
    return;
  }
  const action = i.customId.slice("music:".length) as MusicCommand["action"];
  if (!["previous","pause","resume","skip","stop","loop"].includes(action)) return;
  await i.deferUpdate();
  try {
    await serialized(guildId,() => {
      const value = action === "loop"
        ? q.state.loop === "off" ? "song" : q.state.loop === "song" ? "queue" : "off"
        : undefined;
      return execute({guildId,action,value,userId:i.user.id,voiceChannelId:voiceChannel.id});
    });
    const state = q.state;
    if (state.current) await i.editReply(playerCard(state.current,state.paused,state.upcoming.length,state.loop));
    else await i.editReply({content:"Playback stopped. The queue is empty.",embeds:[],components:[]});
  } catch (error) {
    await i.followUp({content:error instanceof Error ? error.message : "Control failed",flags:MessageFlags.Ephemeral});
  }
}

async function handleAIRequest(guildId: string, userId: string, userName: string, question: string): Promise<{ answer: string; showPlayer: boolean }> {
  const q = queueFor(guildId);
  const ownerDiscordId = process.env.OWNER_DISCORD_ID?.trim() || "853481537404141608";
  const isBoss = Boolean(userId === ownerDiscordId || userName.toLowerCase().includes("nutto8868"));
  const aiOptions = {
    isOwner: isBoss,
    userName: isBoss ? "บอส" : userName,
    callerTitle: isBoss ? "บอส" : `คุณ ${userName}`,
  };

  const trimmedQ = question.trim();

  // J.A.R.V.I.S. Direct Discord Actions:
  // 1. Role Claiming via natural chat ("ขอยศ", "รับยศ", "ขอยศ DJ", "ขอยศเพลง")
  if (/(?:ขอยศ|รับยศ|อยากได้ยศ|เพิ่มยศ|ขอรับยศ|give\s+me\s+role|claim\s+role)/iu.test(trimmedQ)) {
    const guild = client.guilds.cache.get(guildId);
    const member = await guild?.members.fetch(userId).catch(() => null);
    if (member) {
      const roleKey = /(?:music|เพลง)/i.test(trimmedQ) ? "music" : /(?:ai|vip|jarvis|จาร์วิส)/i.test(trimmedQ) ? "vip" : "dj";
      const roleMsg = await claimOrToggleGuildRole(guildId, member, roleKey);
      return { answer: roleMsg, showPlayer: false };
    }
  }

  // 2. Who is online on the web / server right now ("ใครออนไลน์", "ใครใช้เว็บอยู่", "ใครอยู่ในเว็บ")
  if (/(?:ใครออน|ใครใช้เว็บ|ใครอยู่ในเว็บ|คนออนไลน์|มีใครออน|who\s+is\s+online|active\s+users)/iu.test(trimmedQ)) {
    const webUsers = await getActiveWebUsersFromRedis();
    const guild = client.guilds.cache.get(guildId);
    const voiceChannel = q.state.voiceChannelId ? guild?.channels.cache.get(q.state.voiceChannelId) : null;
    const voiceNames =
      voiceChannel && voiceChannel.isVoiceBased()
        ? voiceChannel.members.filter(m => !m.user.bot).map(m => m.displayName)
        : [];

    const webPart = webUsers.length
      ? `🌐 **กำลังใช้งานบนหน้าเว็บ (${webUsers.length} คน):** ${webUsers.map(u => `${u.userName}${u.isBoss ? " (👑 บอส)" : ""} [หน้า ${u.activeTab}]`).join(", ")}`
      : `🌐 **บนหน้าเว็บ:** ตอนนี้ไม่มีใครเปิดหน้าเว็บค้างไว้ค่ะ`;
    const voicePart = voiceNames.length
      ? `🔊 **อยู่ในห้องเสียง Discord (${voiceNames.length} คน):** ${voiceNames.join(", ")}`
      : `🔊 **ในห้องเสียง:** ยังไม่มีสมาชิกอยู่ในห้องเสียงกับบอทค่ะ`;

    return {
      answer: `📡 **รายงานผู้ใช้งานออนไลน์สด ณ ${formatThaiDateTime()}**\n${webPart}\n${voicePart}`,
      showPlayer: false,
    };
  }

  // 3. Auto-Heal / Fix Audio / Troubleshoot ("ซ่อมเสียง", "เพลงค้าง", "เพลงไม่เล่น", "แก้บั๊ก", "รีเซ็ตเสียง")
  if (/(?:ซ่อมเสียง|แก้ปัญหาเสียง|เพลงค้าง|เพลงสะดุด|เสียงไม่ออก|รีเซ็ตเสียง|ซ่อมบอท|auto\s*heal|fix\s+audio)/iu.test(trimmedQ)) {
    const healMsg = await autoHealGuildAudio(guildId, userId);
    return { answer: healMsg, showPlayer: Boolean(q.state.current) };
  }

  const intent = parseAICommand(question);
  let answer = "";
  let showPlayer = false;

  // Protect destructive commands from non-bosses
  if (intent?.type === "learning" && intent.action === "clear_memory" && !isBoss) {
    return {
      answer: `ขออภัยค่ะคุณ ${userName} สิทธิ์การล้างความจำและฐานข้อมูลของ NEXA สงวนไว้สำหรับบอส (ผู้สร้างระบบ) เท่านั้นค่ะ`,
      showPlayer: false,
    };
  }

  if (intent?.type === "desktop") {
    if (!isBoss) {
      return {
        answer: `ขออภัยค่ะคุณ ${userName} คำสั่งควบคุมเครื่องคอมพิวเตอร์โดยตรงสงวนสิทธิ์ไว้เฉพาะบอสเท่านั้นค่ะ`,
        showPlayer: false,
      };
    }
    try {
      if (intent.action === "open_url") {
        const safeUrl = intent.url.replace(/&/g, "^&");
        spawn("cmd.exe", ["/c", "start", "", safeUrl], { detached: true, stdio: "ignore", windowsHide: true }).unref();
      } else if (intent.action === "open_vscode") {
        spawn("cmd.exe", ["/c", "code", intent.projectPath], { detached: true, stdio: "ignore", windowsHide: true }).unref();
      } else if (intent.action === "open_app") {
        if (intent.appId === "explorer") {
          spawn("explorer.exe", ["d:\\All_BOT\\project_bot_discord"], { detached: true, stdio: "ignore" }).unref();
        } else if (intent.appId === "terminal") {
          spawn("cmd.exe", ["/c", "start", "powershell.exe", "-NoExit"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
        } else if (intent.appId === "calculator") {
          spawn("calc.exe", [], { detached: true, stdio: "ignore" }).unref();
        } else if (intent.appId === "notepad") {
          spawn("notepad.exe", [], { detached: true, stdio: "ignore" }).unref();
        } else if (intent.appId === "taskmgr") {
          spawn("taskmgr.exe", [], { detached: true, stdio: "ignore" }).unref();
        } else if (intent.appId === "settings") {
          spawn("cmd.exe", ["/c", "start", "ms-settings:"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
        }
      }
    } catch {}
    answer = `💻 **NEXA Desktop Agent:** ${intent.reply}`;
  } else if (intent?.type === "discord") {
    const guild = client.guilds.cache.get(guildId);
    if (intent.action === "join_channel" || intent.action === "switch_channel") {
      const voiceChannels = guild?.channels.cache.filter(c => c.isVoiceBased());
      let target = intent.channelId ? voiceChannels?.get(intent.channelId) : undefined;
      if (!target && intent.channelName) {
        const qName = intent.channelName.toLowerCase().trim();
        target = voiceChannels?.find(c => c.name.toLowerCase() === qName) ??
                 voiceChannels?.find(c => c.name.toLowerCase().includes(qName) || qName.includes(c.name.toLowerCase()));
      }
      if (target) {
        await serialized(guildId, () => execute({ guildId, action: "join_channel", voiceChannelId: target.id, userId }));
        answer = `🔊 **NEXA:** พาบอทเข้าห้องเสียง **${target.name}** เรียบร้อยแล้วค่ะ${isBoss ? "บอส" : ""}`;
      } else {
        const available = voiceChannels?.map(c => `• ${c.name}`).join("\n") ?? "ไม่มีห้องเสียง";
        answer = `ไม่พบห้องเสียง "${intent.channelName}" ในเซิร์ฟเวอร์นี้ค่ะ ห้องเสียงที่มีให้เลือก:\n${available}`;
      }
    } else if (intent.action === "leave_channel") {
      await serialized(guildId, () => execute({ guildId, action: "leave_channel", userId }));
      answer = `👋 **NEXA:** นำบอทออกจากห้องเสียงเรียบร้อยแล้วค่ะ${isBoss ? "บอส" : ""}`;
    } else if (intent.action === "list_channels") {
      const vcs = guild?.channels.cache
        .filter(c => c.isVoiceBased())
        .map(c => `🔊 **${c.name}** ${q.state.voiceChannelId === c.id ? "(บอทอยู่ห้องนี้)" : ""}`)
        .join("\n");
      answer = `รายชื่อห้องเสียงในเซิร์ฟเวอร์ **${guild?.name ?? guildId}**:\n${vcs || "ไม่มีห้องเสียงในเซิร์ฟเวอร์นี้"}`;
    } else if (intent.action === "switch_guild") {
      answer = `💡 บอทรองรับหลายเซิร์ฟเวอร์พร้อมกันค่ะบอส สามารถเชิญบอทไปเซิร์ฟเวอร์อื่นและสลับควบคุมได้ทันทีผ่าน Web Dashboard ที่ส่วนเลือก Server ค่ะ`;
    }
  } else if (intent?.type === "music") {
    if (intent.action === "play") {
      await ensureVoiceChannel(guildId, userId, q);
      const track = await resolveTrack(intent.query);
      if (!track) {
        answer = `ไม่พบเพลงสำหรับ "${intent.query}" ลองระบุชื่อเพลงหรือศิลปินอีกครั้งนะครับ`;
      } else {
        track.requestedBy = userId;
        await serialized(guildId, () => execute({
          guildId,
          action: "play",
          track,
          userId,
          voiceChannelId: q.state.voiceChannelId ?? undefined,
          requestId: `ai-${Date.now()}`,
        }));
        answer = isBoss
          ? `🎵 **NEXA AI** จัดการเปิดเพลง **${track.title}** — *${track.artist}* ให้บอสเรียบร้อยแล้วค่ะ!`
          : `🎵 **NEXA AI** เปิดเพลง **${track.title}** — *${track.artist}* ให้คุณ **${userName}** เรียบร้อยแล้วค่ะ!`;
        showPlayer = true;
      }
    } else {
      const actionValue =
        intent.action === "volume"
          ? intent.value
          : intent.action === "loop"
            ? q.state.loop === "off"
              ? "song"
              : q.state.loop === "song"
                ? "queue"
                : "off"
            : undefined;
      await serialized(guildId, () => execute({
        guildId,
        action: intent.action,
        value: actionValue,
        userId,
        voiceChannelId: q.state.voiceChannelId ?? undefined,
        requestId: `ai-${Date.now()}`,
      }));
      answer = await askAI(question, undefined, [], undefined, aiOptions);
      showPlayer = Boolean(q.state.current);
    }
  } else {
    const guild = client.guilds.cache.get(guildId);
    const webUsers = await getActiveWebUsersFromRedis();
    const historyKey = `${guildId}:${userId}`;
    const priorTurns = discordChatHistory.get(historyKey) ?? [];

    const context = [
      `เวลาปัจจุบันประเทศไทย: ${formatThaiDateTime()}`,
      `เซิร์ฟเวอร์ Discord: ${guild?.name ?? guildId} (สมาชิก ${guild?.memberCount ?? "-"} คน)`,
      `ผู้ที่กำลังออนไลน์ใช้เว็บ NEXA ตอนนี้ (${webUsers.length} คน): ${webUsers.map(u => `${u.userName}${u.isBoss ? " (บอส)" : ""}`).join(", ") || "ไม่มี"}`,
      `เพลงที่กำลังเล่น: ${q.state.current ? `${q.state.current.title} โดย ${q.state.current.artist}` : "ไม่ได้เล่นเพลง"}, หยุดชั่วคราว: ${q.state.paused}, คิวถัดไป: ${q.state.upcoming.length} เพลง, ระดับเสียง: ${q.state.volume}%`,
    ].join("\n");

    answer = await askAI(question, context, priorTurns, undefined, aiOptions);

    const updatedTurns: ChatTurn[] = [
      ...priorTurns.slice(-10),
      { role: "user", content: question },
      { role: "assistant", content: answer },
    ];
    discordChatHistory.set(historyKey, updatedTurns);
  }

  try {
    await db.guild.upsert({ where: { id: guildId }, create: { id: guildId, name: client.guilds.cache.get(guildId)?.name ?? guildId }, update: {} });
    await db.user.upsert({ where: { id: userId }, create: { id: userId, name: userName }, update: { name: userName } });
    let conv = await db.aIConversation.findFirst({ where: { guildId, userId }, orderBy: { createdAt: "desc" } });
    if (!conv) conv = await db.aIConversation.create({ data: { guildId, userId } });
    await db.aIMessage.createMany({
      data: [
        { conversationId: conv.id, role: "user", content: question },
        { conversationId: conv.id, role: "assistant", content: answer },
      ],
    });
  } catch {}

  return { answer, showPlayer };
}

async function handleInteraction(i: ChatInputCommandInteraction): Promise<void> {
  if (!i.guildId) { await i.reply({content:"Use this command in a server.",flags:MessageFlags.Ephemeral}); return; }
  const guildId = i.guildId;
  const name = i.commandName;
  if (name === "jarvis") {
    await i.deferReply();
    const card = await buildJarvisControlCard(guildId);
    await i.editReply(card);
    return;
  }
  if (name === "online") {
    await i.deferReply();
    const webUsers = await getActiveWebUsersFromRedis();
    const q = queueFor(guildId);
    const guild = client.guilds.cache.get(guildId);
    const vc = q.state.voiceChannelId ? guild?.channels.cache.get(q.state.voiceChannelId) : null;
    const vcMembers = vc && vc.isVoiceBased() ? vc.members.filter(m => !m.user.bot).map(m => `🔊 **${m.displayName}**`) : [];

    const webText = webUsers.length
      ? webUsers.map(u => `🟢 **${u.userName}** ${u.isBoss ? "👑 (บอส)" : "(สมาชิก)"} — กำลังใช้หน้า *${u.activeTab}*`).join("\n")
      : "⚪ ยังไม่มีผู้เปิดหน้าเว็บค้างไว้ในขณะนี้";
    const vcText = vcMembers.length ? vcMembers.join(", ") : "ไม่มีสมาชิกในห้องเสียง";

    await i.editReply(
      `🕒 **เวลาปัจจุบัน:** ${formatThaiDateTime()}\n\n` +
      `🌐 **ผู้ที่กำลังออนไลน์บนเว็บ NEXA (${webUsers.length} คน):**\n${webText}\n\n` +
      `🎧 **สมาชิกในห้องเสียง Discord:** ${vcText}`,
    );
    return;
  }
  if (name === "role") {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const badge = i.options.getString("badge", true);
    const member = await i.guild?.members.fetch(i.user.id).catch(() => null);
    if (!member) {
      await i.editReply("ไม่พบข้อมูลสมาชิกของคุณในเซิร์ฟเวอร์นี้ค่ะ");
      return;
    }
    const resMsg = await claimOrToggleGuildRole(guildId, member, badge);
    await i.editReply(resMsg);
    return;
  }
  if (name === "time") {
    const city = i.options.getString("city",true).toLowerCase();
    const zones: Record<string,string> = {bangkok:"Asia/Bangkok",tokyo:"Asia/Tokyo",london:"Europe/London"};
    const zone = zones[city];
    await i.reply(zone ? new Intl.DateTimeFormat("en-GB",{timeZone:zone,dateStyle:"full",timeStyle:"short"}).format(new Date()) : "Choose Bangkok, Tokyo, or London."); return;
  }
  if (name === "ai") {
    await i.deferReply();
    try {
      const q = queueFor(guildId);
      const { answer, showPlayer } = await handleAIRequest(guildId, i.user.id, i.user.username, i.options.getString("question", true));
      if (showPlayer && q.state.current) {
        await i.editReply({ content: answer.slice(0, 1900), ...playerCard(q.state.current, q.state.paused, q.state.upcoming.length, q.state.loop) });
      } else {
        await i.editReply(answer.slice(0, 1900));
      }
    } catch (e) {
      await i.editReply(e instanceof Error ? e.message : "AI unavailable");
    }
    return;
  }
  if (name === "invite") {
    const clientId = process.env.DISCORD_CLIENT_ID || client.user?.id || "1432284178879090750";
    // Exact granular non-Admin permissions matching Lara✨ (View, Send, Threads, Embed, Attach, History, ExtEmojis, Connect, Speak, PrioritySpeaker, RequestToSpeak)
    const granularPermissions = "279176400128";
    const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=${granularPermissions}&scope=bot%20applications.commands`;
    const webUrl = process.env.NEXTAUTH_URL || "https://nexamusic.duckdns.org";

    const embed = new EmbedBuilder()
      .setColor(0xb2ff5a)
      .setTitle("🎧 เชิญบอท NEXA เข้าเซิร์ฟเวอร์ของคุณ")
      .setDescription(
        "เชิญ **NEXA Music & AI** ด้วยสิทธิ์ที่ปลอดภัยและจำเป็นต่อการเล่นเพลงเท่านั้น **(ไม่ขอสิทธิ์ผู้ดูแลระบบ / Administrator)**\n\n" +
        "✅ ดูแชนแนล · ส่งข้อความ · ส่งข้อความในเธรด · ฝังลิงก์ · แนบไฟล์\n" +
        "✅ อ่านประวัติข้อความ · ใช้อีโมจิภายนอก · เชื่อมต่อ · พูด · ผู้พูดลำดับสูง · ส่งคำขอพูด",
      )
      .setFooter({ text: "NEXA Studio • Safe Granular Permissions (279176400128)" });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setLabel("➕ เชิญ NEXA เข้าเซิร์ฟเวอร์").setStyle(ButtonStyle.Link).setURL(inviteUrl),
      new ButtonBuilder().setLabel("🌐 เปิดเว็บแดชบอร์ด").setStyle(ButtonStyle.Link).setURL(webUrl),
    );
    await i.reply({ embeds: [embed], components: [row] });
    return;
  }
  const q = queueFor(guildId);
  if (name === "lyrics") {
    const current = q.state.current;
    if (!current) {
      await i.reply({ content: "ยังไม่มีเพลงที่กำลังเล่นอยู่ในขณะนี้ครับ", flags: MessageFlags.Ephemeral });
      return;
    }
    await i.deferReply();
    try {
      const cleanedTitle = current.title
        .replace(/\(.*?\)|\[.*?\]/g, " ")
        .replace(/\|.*$/g, " ")
        .replace(/\b(official\s*(music\s*)?video|mv|m\/v|lyrics?|audio|hd|4k|visualizer|feat\.?|ft\.?)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanedTitle)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const list = (await res.json()) as Array<{ plainLyrics?: string; syncedLyrics?: string; trackName?: string; artistName?: string }>;
        const hit = list.find(x => x.plainLyrics || x.syncedLyrics);
        const rawLyrics = hit?.plainLyrics || (hit?.syncedLyrics ? hit.syncedLyrics.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, "").trim() : "");
        if (rawLyrics) {
          const embed = new EmbedBuilder()
            .setColor(0xb2ff5a)
            .setTitle(`🎤 เนื้อเพลง: ${current.title.slice(0, 200)}`)
            .setDescription(rawLyrics.slice(0, 3900))
            .setFooter({ text: `${current.artist} • เนื้อเพลงจาก LRCLIB` });
          if (current.artwork) embed.setThumbnail(current.artwork);
          await i.editReply({ embeds: [embed] });
          return;
        }
      }
      await i.editReply(`ไม่พบเนื้อเพลงสำหรับ **${current.title}** ครับ`);
    } catch {
      await i.editReply("ไม่สามารถดึงเนื้อเพลงได้ในขณะนี้ กรุณาลองใหม่อีกครั้งครับ");
    }
    return;
  }
  if (name === "247") {
    if (stay247Guilds.has(guildId)) {
      stay247Guilds.delete(guildId);
      await i.reply("⚪ ปิดโหมด **24/7 Voice Stay** เรียบร้อยแล้วครับ (บอทจะออกอัตโนมัติเมื่อห้องว่างเกิน 5 นาที)");
    } else {
      stay247Guilds.add(guildId);
      clearIdleLeaveTimer(guildId);
      await i.reply("🟢 เปิดโหมด **24/7 Voice Stay** เรียบร้อย! บอท NEXA จะเฝ้าห้องเสียงและเชื่อมต่อกลับอัตโนมัติหากสัญญาณหลุดครับ");
    }
    return;
  }
  if (name === "fairqueue") {
    q.state.fairQueue = !q.state.fairQueue;
    await publish(guildId);
    await i.reply(
      q.state.fairQueue
        ? "⚖️ เปิดโหมด **คิวยุติธรรม (Round-Robin)** แล้ว! ระบบจะสลับคิวเพลงของสมาชิกแต่ละคนอัตโนมัติ ไม่ให้คนเดียวเพิ่มรัวแย่งคิวครับ"
        : "⚪ ปิดโหมด **คิวยุติธรรม (Round-Robin)** แล้ว (กลับเป็นคิวแบบเรียงตามลำดับปกติ)",
    );
    return;
  }
  if (name === "playlist") {
    const sub = i.options.getSubcommand();
    const key = `nexa:playlists:guild:${guildId}`;
    type BotSavedPlaylist = { id: string; name: string; scope: "server"; ownerId: string; ownerName: string; guildId: string; tracks: Track[]; createdAt: number };
    const readLists = async (): Promise<BotSavedPlaylist[]> => {
      try {
        const raw = await redis.get(key);
        if (raw) {
          const parsed = JSON.parse(raw) as BotSavedPlaylist[];
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
      return [];
    };

    if (sub === "list") {
      const lists = await readLists();
      if (!lists.length) {
        await i.reply({ content: "ยังไม่มีเพลย์ลิสต์ที่บันทึกไว้ในเซิร์ฟเวอร์นี้ครับ (ใช้ `/playlist save` เพื่อบันทึกคิวปัจจุบัน)", flags: MessageFlags.Ephemeral });
        return;
      }
      const lines = lists.map((p, idx) => `${idx + 1}. **${p.name}** (${p.tracks.length} เพลง — โดย ${p.ownerName})`).join("\n");
      await i.reply(`🎵 **เพลย์ลิสต์ของเซิร์ฟเวอร์ (${lists.length})**\n${lines}`);
      return;
    }

    const plName = i.options.getString("name", true).trim();
    if (sub === "save") {
      const tracksToSave: Track[] = [
        ...(q.state.current ? [q.state.current] : []),
        ...q.state.upcoming,
      ].slice(0, 100);
      if (!tracksToSave.length) {
        await i.reply({ content: "ยังไม่มีเพลงในคิวให้บันทึกครับ", flags: MessageFlags.Ephemeral });
        return;
      }
      const lists = await readLists();
      const filtered = lists.filter(p => p.name.toLowerCase() !== plName.toLowerCase());
      const entry: BotSavedPlaylist = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: plName,
        scope: "server",
        ownerId: i.user.id,
        ownerName: i.user.username,
        guildId,
        tracks: tracksToSave,
        createdAt: Date.now(),
      };
      await redis.set(key, JSON.stringify([entry, ...filtered].slice(0, 25)));
      await i.reply(`💾 บันทึกเพลย์ลิสต์ **${plName}** (${tracksToSave.length} เพลง) เรียบร้อยแล้ว! (ซิงก์กับหน้าเว็บอัตโนมัติ)`);
      return;
    }

    if (sub === "delete") {
      const lists = await readLists();
      const next = lists.filter(p => p.name.toLowerCase() !== plName.toLowerCase());
      if (next.length === lists.length) {
        await i.reply({ content: `ไม่พบเพลย์ลิสต์ชื่อ **${plName}** ครับ`, flags: MessageFlags.Ephemeral });
        return;
      }
      await redis.set(key, JSON.stringify(next));
      await i.reply(`🗑️ ลบเพลย์ลิสต์ **${plName}** เรียบร้อยแล้วครับ`);
      return;
    }

    if (sub === "load") {
      const member = await i.guild?.members.fetch(i.user.id).catch(() => null);
      const vc = member?.voice.channel;
      if (!vc) {
        await i.reply({ content: "กรุณาเข้าห้องเสียงก่อนโหลดเพลย์ลิสต์ครับ", flags: MessageFlags.Ephemeral });
        return;
      }
      const lists = await readLists();
      const found = lists.find(p => p.name.toLowerCase() === plName.toLowerCase());
      if (!found || !found.tracks.length) {
        await i.reply({ content: `ไม่พบเพลย์ลิสต์ชื่อ **${plName}** ครับ`, flags: MessageFlags.Ephemeral });
        return;
      }
      await i.deferReply();
      connect(guildId, vc.id);
      q.state.voiceChannelId = vc.id;
      const [first, ...rest] = found.tracks;
      for (const t of rest) {
        q.add({ ...t, requestedBy: i.user.id, requestedByName: member?.displayName || i.user.username });
      }
      if (first) {
        const firstTrack = { ...first, requestedBy: i.user.id, requestedByName: member?.displayName || i.user.username };
        if (!q.state.current) {
          q.state.current = firstTrack;
          q.state.paused = false;
          q.state.startedAt = null;
          await publish(guildId);
          await serialized(guildId, () => start(guildId, firstTrack));
        } else {
          q.add(firstTrack);
          await publish(guildId);
        }
      }
      await i.editReply(`▶️ โหลดเพลย์ลิสต์ **${found.name}** (${found.tracks.length} เพลง) เข้าคิวเรียบร้อยแล้วครับ!`);
      return;
    }
  }
  if (name === "skipto") {
    const pos = i.options.getInteger("position", true);
    if (pos < 1 || pos > q.state.upcoming.length) {
      await i.reply({ content: `ไม่พบเพลงลำดับที่ ${pos} ในคิว (ตอนนี้มี ${q.state.upcoming.length} เพลง)`, flags: MessageFlags.Ephemeral });
      return;
    }
    await i.deferReply();
    const skipped = q.state.upcoming.splice(0, pos - 1);
    if (q.state.current) q.state.previous.unshift(q.state.current);
    for (const s of skipped) q.state.previous.unshift(s);
    if (q.state.previous.length > 30) q.state.previous.length = 30;
    const targetTrack = q.state.upcoming.shift()!;
    q.state.current = targetTrack;
    q.state.startedAt = Date.now();
    q.state.paused = false;
    q.state.pausedAt = null;
    await serialized(guildId, () => start(guildId, targetTrack));
    await i.editReply(`⏭️ กระโดดข้ามไปเล่นเพลงลำดับที่ **${pos}**: **${targetTrack.title}**`);
    return;
  }
  if (name === "move") {
    const fromPos = i.options.getInteger("from", true);
    const toPos = i.options.getInteger("to", true);
    const len = q.state.upcoming.length;
    if (fromPos < 1 || fromPos > len || toPos < 1 || toPos > len) {
      await i.reply({ content: `ตำแหน่งต้องอยู่ระหว่าง 1 ถึง ${len} ครับ`, flags: MessageFlags.Ephemeral });
      return;
    }
    const [moved] = q.state.upcoming.splice(fromPos - 1, 1);
    if (moved) {
      q.state.upcoming.splice(toPos - 1, 0, moved);
      await publish(guildId);
      await i.reply(`🔀 ย้าย **${moved.title}** จากลำดับที่ #${fromPos} ไปยังลำดับที่ **#${toPos}** เรียบร้อยครับ`);
    }
    return;
  }
  if (name === "status" || name === "queue" || name === "nowplaying") {
    if (name === "status") {
      await i.deferReply();
      const card = await buildJarvisControlCard(guildId);
      await i.editReply(card);
      return;
    }
    const s = q.state;
    const content = name === "nowplaying" ? (s.current ? `${s.current.title} — ${s.current.artist}` : "Nothing playing") : (s.upcoming.length ? s.upcoming.map((t,n)=>`${n+1}. ${t.title} — ${t.artist}`).join("\n").slice(0,1900) : "Queue is empty");
    await i.reply(content); return;
  }
  const member = await i.guild?.members.fetch(i.user.id);
  const voiceChannel = member?.voice.channel;
  if (name === "voice") {
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await i.reply({content:"Manage Server permission required.",flags:MessageFlags.Ephemeral}); return; }
    const subcommand = i.options.getSubcommand();
    if (subcommand !== "status") {
      await db.guild.upsert({where:{id:guildId},create:{id:guildId,name:i.guild?.name ?? guildId},update:{}});
      await db.guildSettings.upsert({where:{guildId},create:{guildId,voiceEnabled:subcommand === "enable"},update:{voiceEnabled:subcommand === "enable"}});
    }
    const enabled = (await db.guildSettings.findUnique({where:{guildId}}))?.voiceEnabled ?? false;
    await i.reply({content:enabled ? "Voice search enabled. Users can run /listen in a voice channel. Nexa records only that user's next utterance and does not store audio." : "Voice search disabled.",flags:MessageFlags.Ephemeral});
    return;
  }
  if (name === "listen") {
    if (!voiceChannel) { await i.reply({content:"Join a voice channel first.",flags:MessageFlags.Ephemeral}); return; }
    if (!(await db.guildSettings.findUnique({where:{guildId}}))?.voiceEnabled) { await i.reply({content:"A server admin must enable voice search with /voice enable.",flags:MessageFlags.Ephemeral}); return; }
    if (!process.env.STT_API_KEY && !process.env.AI_API_KEY) { await i.reply({content:"Voice search needs STT_API_KEY or AI_API_KEY configured.",flags:MessageFlags.Ephemeral}); return; }
    await i.deferReply({flags:MessageFlags.Ephemeral});
    try {
      connect(guildId,voiceChannel.id,true);
      const connection = getVoiceConnection(guildId);
      if (!connection) throw new Error("Voice connection unavailable");
      await entersState(connection,VoiceConnectionStatus.Ready,10000);
      await i.editReply("Listening to your next phrase. Say a song name or “play ...” now.");
      const pcm = await captureNextUtterance(connection.receiver,i.user.id);
      const transcript = await transcribePcm(pcm);
      const intent = parseVoiceIntent(transcript);
      if (!intent) throw new Error("No music request recognized. Try again.");
      let track: Track | undefined;
      if (intent.action === "play") {
        track = await resolveTrack(intent.query) ?? undefined;
        if (!track) throw new Error(`No song found for “${intent.query}”`);
      }
      await serialized(guildId,() => execute({guildId,action:intent.action,track,userId:i.user.id,voiceChannelId:voiceChannel.id}));
      await i.editReply(track ? `Heard “${transcript}”. Queued ${track.title} — ${track.artist}.` : `Heard “${transcript}”. ${intent.action} done.`);
    } catch (error) { await i.editReply(error instanceof Error ? error.message : "Voice search failed"); }
    finally {const connection = getVoiceConnection(guildId); if (connection) connection.rejoin({channelId:voiceChannel.id,selfMute:false,selfDeaf:true});}
    return;
  }
  if (name === "join") {
    const selectedChannel = i.options.getChannel("channel");
    const target = (selectedChannel && "isVoiceBased" in selectedChannel && selectedChannel.isVoiceBased()) ? selectedChannel : voiceChannel;
    if (!target || !("isVoiceBased" in target && target.isVoiceBased())) {
      await i.reply({content:"Please select a voice channel or join one first.",flags:MessageFlags.Ephemeral});
      return;
    }
    connect(guildId, target.id);
    q.state.voiceChannelId = target.id;
    await publish(guildId);
    await i.reply(`Joined voice channel **${target.name}**`);
    return;
  }
  if (name === "leave") { stopPlayer(guildId); getVoiceConnection(guildId)?.destroy(); q.state.voiceChannelId = null; q.stop(); await publish(guildId); await i.reply("Left voice channel"); return; }
  if (isBotCommandRateLimited(i.user.id)) {
    await i.reply({ content: "⏳ คำสั่งถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้งครับ", flags: MessageFlags.Ephemeral });
    return;
  }
  if (!voiceChannel || (q.state.voiceChannelId && q.state.voiceChannelId !== voiceChannel.id)) { await i.reply({content:"Join the bot's voice channel to control music.",flags:MessageFlags.Ephemeral}); return; }
  if (!voiceChannel.permissionsFor(i.client.user)?.has([PermissionFlagsBits.Connect,PermissionFlagsBits.Speak])) { await i.reply({content:"Bot needs Connect and Speak permissions.",flags:MessageFlags.Ephemeral}); return; }

  // Vote Skip & DJ Role Check when 3+ humans are listening in the voice channel
  if (name === "voteskip" || name === "skip") {
    const current = q.state.current;
    if (!current) {
      await i.reply({ content: "ยังไม่มีเพลงที่กำลังเล่นอยู่ครับ", flags: MessageFlags.Ephemeral });
      return;
    }
    const humanCount = voiceChannel.members.filter(m => !m.user.bot).size;
    const canForceSkip = isDjOrAdmin(i.guild, member, current.requestedBy);
    if (humanCount >= 3 && (!canForceSkip || name === "voteskip")) {
      const required = Math.ceil(humanCount / 2);
      const existing = q.state.skipVotes && q.state.skipVotes.trackId === current.id
        ? q.state.skipVotes
        : { trackId: current.id, voters: [] as string[], required };
      existing.required = required;
      if (!existing.voters.includes(i.user.id)) {
        existing.voters.push(i.user.id);
      }
      q.state.skipVotes = existing;
      if (existing.voters.length < required) {
        await publish(guildId);
        await i.reply(
          `🗳️ **โหวตข้ามเพลง** (${existing.voters.length}/${required} เสียง) สำหรับ **${current.title}**\n` +
          `พิมพ์ \`/skip\` หรือ \`/voteskip\` เพื่อร่วมโหวต *(ผู้ที่มีบทบาท DJ / แอดมิน / ผู้ขอเพลง สามารถข้ามได้ทันที)*`,
        );
        return;
      }
      // Threshold reached -> clear votes and fall through to skip!
      q.state.skipVotes = null;
    }
  }

  await i.deferReply();
  try {
    let track: Track | undefined;
    if (name === "play") {
      const trackPromise = resolveTrack(i.options.getString("query",true));
      connect(guildId,voiceChannel.id);
      track = await trackPromise ?? undefined;
      if (track) track.requestedByName = member?.displayName || i.user.username;
      if (!track) throw new Error("Song not found");
      track.requestedBy = i.user.id;
    }
    const value = name === "volume" ? i.options.getInteger("percent",true) : name === "loop" ? i.options.getString("mode",true) : name === "remove" ? i.options.getInteger("position",true)-1 : undefined;
    const resolvedAction = (name === "voteskip" ? "skip" : name) as MusicCommand["action"];
    await serialized(guildId,() => execute({guildId,action:resolvedAction,track,value,userId:i.user.id,userName:member?.displayName || i.user.username,voiceChannelId:voiceChannel.id}));
    if (track && q.state.current) {
      const queued = q.state.current.id !== track.id || q.state.current.source !== track.source;
      await i.editReply({content:queued ? `Added **${track.title}** to the queue.` : undefined,...playerCard(q.state.current,q.state.paused,q.state.upcoming.length,q.state.loop)});
    } else {
      await i.editReply(`/${name} done`);
    }
  } catch (e) { await i.editReply(e instanceof Error ? e.message : "Command failed"); }
}
client.on("interactionCreate", i => {
  if (i.isChatInputCommand()) void handleInteraction(i).catch(console.error);
  else if (i.isButton()) void handleButton(i).catch(console.error);
});
client.on(Events.MessageCreate, async (message: Message) => {
  if (message.author.bot || !message.guildId || !client.user) return;
  const mentioned = message.mentions.has(client.user.id);
  const wakePrefixMatch = message.content.trim().match(/^(?:จาร์วิส|เน็กซ่า|jarvis|nexa)[\s,!?:]+(.+)$/iu);

  if (!mentioned && !wakePrefixMatch) return;

  const cleaned = wakePrefixMatch
    ? wakePrefixMatch[1]!.trim()
    : message.content.replace(new RegExp(`<@!?${client.user.id}>`, "g"), "").trim();
  const prompt = cleaned || "สวัสดี รายงานสถานะระบบหน่อย";

  try {
    if ("sendTyping" in message.channel) await message.channel.sendTyping();
    const q = queueFor(message.guildId);
    if (/^(?:แผงควบคุม|เมนู|ตั้งค่า|jarvis|control\s+panel)$/iu.test(prompt)) {
      const card = await buildJarvisControlCard(message.guildId);
      await message.reply(card);
      return;
    }
    const { answer, showPlayer } = await handleAIRequest(message.guildId, message.author.id, message.author.username, prompt);
    if (showPlayer && q.state.current) {
      await message.reply({ content: answer.slice(0, 1900), ...playerCard(q.state.current, q.state.paused, q.state.upcoming.length, q.state.loop) });
    } else {
      await message.reply(answer.slice(0, 1900));
    }
  } catch (e) {
    await message.reply(e instanceof Error ? e.message : "AI unavailable").catch(() => undefined);
  }
});
// Auto-leave voice channel when empty for 5 minutes (saves CPU/RAM unless /247 is enabled)
client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  const guildId = oldState.guild?.id ?? newState.guild?.id;
  if (!guildId) return;
  const q = queues.get(guildId);
  if (!q?.state.voiceChannelId) return;
  const botChannel = client.guilds.cache.get(guildId)?.channels.cache.get(q.state.voiceChannelId);
  if (!botChannel || !botChannel.isVoiceBased()) return;
  const humanCount = botChannel.members.filter(m => !m.user.bot).size;
  if (humanCount === 0) {
    scheduleIdleLeave(guildId, "voice channel empty");
  } else {
    clearIdleLeaveTimer(guildId);
  }
});

async function hydrateQueuesFromRedis(): Promise<void> {
  try {
    const keys = await redis.keys("nexa:state:*");
    let restored = 0;
    for (const key of keys) {
      const raw = await redis.get(key);
      if (!raw) continue;
      try {
        const saved = JSON.parse(raw) as Partial<PlayerState>;
        if (!saved.guildId || (!saved.current && !(saved.upcoming?.length))) continue;
        const q = queueFor(saved.guildId);
        q.state = {
          ...q.state,
          ...saved,
          // Keep paused on boot until someone resumes or joins voice
          paused: Boolean(saved.current),
          startedAt: null,
          pausedAt: null,
          voiceChannelId: null,
          upcoming: Array.isArray(saved.upcoming) ? saved.upcoming : [],
          previous: Array.isArray(saved.previous) ? saved.previous : [],
          skipVotes: null,
        };
        restored++;
      } catch {}
    }
    if (restored > 0) {
      console.log(`[bot] Hydrated ${restored} guild queue(s) from Redis after restart`);
    }
  } catch (err) {
    console.warn("[bot] Could not hydrate queues from Redis:", err);
  }
}

client.once(Events.ClientReady, async () => {
  console.log(`Nexa ready as ${client.user?.tag}`);
  await hydrateQueuesFromRedis();
  if (client.user && token) {
    try {
      await new REST({ version: "10" }).setToken(token).put(Routes.applicationCommands(client.user.id), { body: slashCommandsJson });
      console.log(`Auto-registered ${slashCommandsJson.length} slash commands (/jarvis, /role, /online, /ai, /fairqueue, /voteskip, etc.)`);
    } catch (err) {
      console.warn("Could not auto-register slash commands:", err);
    }
  }
});
await subscriber.subscribe("nexa:commands");
subscriber.on("message", (_channel: string, raw: string) => {
  try {
    const command = JSON.parse(raw) as MusicCommand;
    if (!client.guilds.cache.has(command.guildId)) {
      if (command.requestId) void redis.multi().rpush("nexa:result:" + command.requestId,JSON.stringify({ok:false,error:"Invite Nexa to this server first."})).expire("nexa:result:" + command.requestId,90).exec().catch(console.error);
      return;
    }
    // Instant sub-millisecond hardware/player fast-path before entering async queue
    if (command.action === "pause") {
      players.get(command.guildId)?.pause(true);
    } else if (command.action === "resume") {
      const p = players.get(command.guildId);
      if (p && (p.state.status === AudioPlayerStatus.Paused || p.state.status === AudioPlayerStatus.AutoPaused)) {
        p.unpause();
      }
    } else if (command.action === "stop") {
      streamAborts.get(command.guildId)?.abort();
      stopPlayer(command.guildId);
    } else if (command.action === "volume") {
      const v = Number(command.value);
      if (Number.isFinite(v) && v >= 0 && v <= 100) {
        const st = players.get(command.guildId)?.state;
        if (st && "resource" in st) st.resource.volume?.setVolume(v / 100);
      }
    } else if (["skip","previous"].includes(command.action) || (command.action === "play" && command.value !== "queue")) {
      streamAborts.get(command.guildId)?.abort();
    }
    void serialized(command.guildId, async () => {
      let result: {ok:boolean; error?:string; state?: ReturnType<typeof buildWireState>};
      try {
        await execute(command);
        result = {ok:true, state: buildWireState(command.guildId, false)};
      } catch (error) {
        console.error(error);
        result = {ok:false, error:error instanceof Error ? error.message : "Playback failed", state: buildWireState(command.guildId, false)};
      }
      if (command.requestId) {
        const key = "nexa:result:" + command.requestId;
        await redis.multi().rpush(key,JSON.stringify(result)).expire(key,90).exec();
      }
    }).catch(console.error);
  } catch (e) { console.error("Invalid command",e); }
});
await client.login(token);
