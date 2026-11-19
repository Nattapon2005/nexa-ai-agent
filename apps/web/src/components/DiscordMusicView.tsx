"use client";

import {
  Activity, Headphones, ListMusic, Music2, Search,
} from "lucide-react";
import type { PlayerState, Track } from "@nexa/shared";
import NowPlayingHero from "./NowPlayingHero";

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

export default function DiscordMusicView({ state, query, results, loading, queueOnly, onCommand }: Props) {
  return (
    <div className={queueOnly ? "music-view queue-focus" : "music-view"}>
      {/* 1. Center Hero (Show-only: Big cover, title, artist, synced lyrics, NEXT strip, NO duplicate controls) */}
      <NowPlayingHero />

      {/* 2. Stats Cards below Hero (matching reference layout) */}
      <StatusCards state={state} />

      {/* 3. Search Discover & Queue Panel */}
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
        <small>{state?.current?.artist ?? "ค้นหาเพลงเพื่อเริ่มเล่น"}</small>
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

function Discover({ query, results, loading, onCommand }: { query: string; results: Track[]; loading: boolean; onCommand: MusicCommand }) {
  return (
    <section>
      <div className="section-head compact">
        <div><span className="section-kicker">DISCOVER</span><h2>{query ? "Search results" : "Find your next track"}</h2></div>
      </div>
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
          <h3>ค้นหาเพลงเพื่อเริ่มเล่น</h3>
          <p>พิมพ์ชื่อเพลง ศิลปิน หรือวางลิงก์ YouTube ในช่องค้นหาด้านบนเพื่อเริ่มเล่นเพลง</p>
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
