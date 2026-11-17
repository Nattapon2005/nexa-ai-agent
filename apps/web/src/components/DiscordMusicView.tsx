"use client";

import {
  Activity, Disc3, Headphones, ListMusic, Music2, Pause, Play,
  Repeat1, Repeat2, Search, Shuffle, SkipBack, SkipForward, Square,
} from "lucide-react";
import type { PlayerState, Track } from "@nexa/shared";
import { spotifyEmbedFromUrl } from "@/lib/spotify-embed";

type MusicCommand = (action: string, track?: Track, value?: number | string) => void;

type Props = {
  state: PlayerState | null;
  connected: boolean;
  query: string;
  results: Track[];
  loading: boolean;
  elapsed: number;
  queueOnly: boolean;
  onCommand: MusicCommand;
};

const formatDuration = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export default function DiscordMusicView({ state, connected, query, results, loading, elapsed, queueOnly, onCommand }: Props) {
  const current = state?.current;

  return (
    <div className={queueOnly ? "music-view queue-focus" : "music-view"}>
      <StatusCards state={state} />

      <div className="section-head">
        <div><span className="section-kicker">SONG IN DISCORD · LIVE VOICE</span><h2>Song in Discord</h2></div>
        <span className="live-badge"><i /> {connected ? "LIVE SYNC" : "RECONNECTING"}</span>
      </div>

      <NowPlaying state={state} elapsed={elapsed} onCommand={onCommand} />

      <div className="lower-grid">
        <Discover query={query} results={results} loading={loading} onCommand={onCommand} />
        <QueuePanel tracks={state?.upcoming ?? []} onCommand={onCommand} />
      </div>
    </div>
  );
}

function StatusCards({ state }: { state: PlayerState | null }) {
  return (
    <div className="stats">
      <div className="stat">
        <div className="stat-icon green"><Activity size={19} /></div>
        <span>BOT STATUS</span>
        <strong>{state?.voiceChannelId ? "Connected" : "Ready"}</strong>
        <small><i /> {state?.voiceChannelId ? "In voice channel" : "Join voice, then choose a song"}</small>
      </div>
      <div className="stat">
        <div className="stat-icon purple"><Headphones size={19} /></div>
        <span>NOW PLAYING</span>
        <strong>{state?.current ? "1 track" : "Nothing yet"}</strong>
        <small>{state?.current?.artist ?? "Start with a song search"}</small>
      </div>
      <div className="stat">
        <div className="stat-icon blue"><ListMusic size={19} /></div>
        <span>UP NEXT</span>
        <strong>{state?.upcoming?.length ?? 0} songs</strong>
        <small>In the queue</small>
      </div>
    </div>
  );
}

function NowPlaying({ state, elapsed, onCommand }: { state: PlayerState | null; elapsed: number; onCommand: MusicCommand }) {
  const current = state?.current;
  const canResume = Boolean(current || state?.previous?.length);
  const isPausedOrStopped = !current || Boolean(state?.paused);
  const progress = current?.durationMs ? `${elapsed / current.durationMs * 100}%` : "0%";
  const loopMode = state?.loop ?? "off";
  const nextLoopMode = loopMode === "off" ? "song" : loopMode === "song" ? "queue" : "off";
  const loopLabel = loopMode === "song" ? "One" : loopMode === "queue" ? "Queue" : "Off";

  return (
    <section className={`now-card ${current && !state?.paused ? "is-playing" : ""}`}>
      <div className="artwork">
        {current?.artwork
          ? <img src={current.artwork} alt="Album cover" />
          : <div className="art-placeholder"><Disc3 size={70} /></div>}
      </div>
      <div className="now-info">
        <span className="section-kicker">
          {current && state?.paused && state?.startedAt == null ? "STOPPED · " : ""}CURRENT TRACK - {current?.source === "itunes-preview" ? "30 SECOND PREVIEW" : "FULL TRACK"}
        </span>
        <h2>{current?.title ?? "Your stage is waiting"}</h2>
        <p>{current?.artist ?? "Find a song and start the music"}</p>
        <div className="progress"><span style={{ width: progress }} /></div>
        <div className="time-row">
          <span>{formatDuration(elapsed)}</span>
          <span>{formatDuration(current?.durationMs ?? 0)}</span>
        </div>
        <div className="controls">
          <button onClick={() => onCommand("shuffle")} className={state?.shuffle ? "active-control" : ""} aria-label="Shuffle"><Shuffle size={18} /></button>
          <button onClick={() => onCommand("previous")} aria-label="Previous"><SkipBack size={20} /></button>
          <button disabled={!canResume} className="play-button" onClick={() => onCommand(isPausedOrStopped ? "resume" : "pause")} aria-label={isPausedOrStopped ? "Resume" : "Pause"}>
            {isPausedOrStopped ? <Play size={22} fill="currentColor" /> : <Pause size={22} fill="currentColor" />}
          </button>
          <button disabled={!current} onClick={() => onCommand("stop")} aria-label="Stop and clear queue" title="Stop and clear queue"><Square size={18} /></button>
          <button onClick={() => onCommand("skip")} aria-label="Skip"><SkipForward size={20} /></button>
          <button
            onClick={() => onCommand("loop", undefined, nextLoopMode)}
            className={`repeat-control ${loopMode !== "off" ? "active-control" : ""}`}
            aria-label={`Repeat: ${loopLabel}`}
            aria-pressed={loopMode !== "off"}
            title={`Repeat: ${loopLabel}. Click to change mode.`}
          >
            {loopMode === "song" ? <Repeat1 size={19} /> : <Repeat2 size={19} />}
            <span>{loopLabel}</span>
          </button>
        </div>
      </div>
      <div className="wave">
        {[16, 28, 42, 24, 56, 37, 20, 44, 62, 31, 49, 20, 36, 58, 29, 18].map((height, index) =>
          <span key={index} style={{ height, animationDelay: `${index * -0.09}s` }} />)}
      </div>
    </section>
  );
}

function Discover({ query, results, loading, onCommand }: { query: string; results: Track[]; loading: boolean; onCommand: MusicCommand }) {
  return (
    <section>
      <div className="section-head compact">
        <div><span className="section-kicker">DISCOVER</span><h2>{query ? "Search results" : "Find your next track"}</h2></div>
      </div>
      {spotifyEmbedFromUrl(query) && (
        <div className="notice">Spotify links play in the browser. Choose “Listen in browser” above to open this link in Spotify’s player.</div>
      )}
      {query ? (
        <div className="song-list">
          {loading ? <p className="muted">Searching...</p> : results.length ? results.map(track => (
            <button className="song-row" key={`${track.source}-${track.id}`} onClick={() => onCommand("play", track, "now")}>
              <div className="song-cover">{track.artwork ? <img src={track.artwork} alt="" /> : <Music2 />}</div>
              <div><strong>{track.title}</strong><span>{track.artist} · {track.source === "youtube" ? "Full YouTube Track" : "Preview"}</span></div>
              <span className="song-duration">{track.source === "itunes-preview" ? "Preview · 0:30" : formatDuration(track.durationMs)}</span>
              <span
                className="row-add"
                title="Add to queue"
                onClick={e => { e.stopPropagation(); onCommand("play", track, "queue"); }}
              >+</span>
            </button>
          )) : <p className="muted">No songs found. Try another search.</p>}
        </div>
      ) : (
        <div className="discover-card">
          <div className="discover-icon"><Search size={25} /></div>
          <h3>The perfect song is one search away.</h3>
          <p>Search above for a 30-second preview, or paste a YouTube link for an available full track in Discord.</p>
        </div>
      )}
    </section>
  );
}

function QueuePanel({ tracks, onCommand }: { tracks: Track[]; onCommand: MusicCommand }) {
  return (
    <section>
      <div className="section-head compact">
        <div><span className="section-kicker">COMING UP</span><h2>Up next <em>{tracks.length}</em></h2></div>
        <button className="text-button" onClick={() => onCommand("clear")}>Clear queue</button>
      </div>
      <div className="queue-card">
        {tracks.length ? tracks.map((track, index) => (
          <div className="queue-row" key={`${track.id}-${index}`}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div className="queue-cover">{track.artwork ? <img src={track.artwork} alt="" /> : <Music2 size={18} />}</div>
            <div><strong>{track.title}</strong><small>{track.artist}</small></div>
            <button onClick={() => onCommand("remove", undefined, index)} aria-label={`Remove ${track.title}`}>x</button>
          </div>
        )) : (
          <div className="queue-empty">
            <ListMusic size={32} /><strong>Queue is empty</strong><span>Great music starts with a search.</span>
          </div>
        )}
      </div>
    </section>
  );
}
