"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity, BookmarkPlus, FolderHeart, Headphones, ListMusic, Music2, Play, Search, Trash2,
} from "lucide-react";
import type { PlayerState, Track } from "@nexa/shared";
import NowPlayingHero from "./NowPlayingHero";

type MusicCommand = (action: string, track?: Track, value?: number | string) => void;

type SavedPlaylist = {
  id: string;
  name: string;
  scope: "personal" | "server";
  ownerName: string;
  tracks: Track[];
};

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
        <QueuePanel state={state} tracks={state?.upcoming ?? []} onCommand={onCommand} />
      </div>

      {/* 4. Personal & Server Playlists */}
      {state?.guildId && <PlaylistPanel state={state} onCommand={onCommand} />}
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
        <small>{state?.fairQueue ? "Fair Queue (Round-Robin)" : "In the queue"}</small>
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

function QueuePanel({ state, tracks, onCommand }: { state: PlayerState | null; tracks: Track[]; onCommand: MusicCommand }) {
  return (
    <section>
      <div className="section-head compact">
        <div>
          <span className="section-kicker">COMING UP {state?.fairQueue ? "· FAIR QUEUE" : ""}</span>
          <h2>Up next <em>{tracks.length}</em></h2>
        </div>
        <button className="text-button" onClick={() => onCommand("clear")}>Clear queue</button>
      </div>
      <div className="queue-card">
        {tracks.length ? tracks.map((track, index) => (
          <div className="queue-row" key={`${track.id}-${index}`}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div className="queue-cover">{track.artwork ? <img src={track.artwork} alt="" /> : <Music2 size={18} />}</div>
            <div>
              <strong>{track.title}</strong>
              <small>{track.artist}{track.requestedByName ? ` · Added by ${track.requestedByName}` : ""}</small>
            </div>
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

function PlaylistPanel({ state, onCommand }: { state: PlayerState; onCommand: MusicCommand }) {
  const [personal, setPersonal] = useState<SavedPlaylist[]>([]);
  const [server, setServer] = useState<SavedPlaylist[]>([]);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"personal" | "server">("server");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const loadPlaylists = useCallback(async () => {
    try {
      const res = await fetch(`/api/playlists?guildId=${encodeURIComponent(state.guildId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { personal?: SavedPlaylist[]; server?: SavedPlaylist[] };
      setPersonal(data.personal ?? []);
      setServer(data.server ?? []);
    } catch {}
  }, [state.guildId]);

  useEffect(() => {
    void loadPlaylists();
  }, [loadPlaylists]);

  const currentTracks: Track[] = [
    ...(state.current ? [state.current] : []),
    ...state.upcoming,
  ];

  async function saveCurrentQueue() {
    if (!name.trim() || currentTracks.length === 0) return;
    setSaving(true);
    setStatus("");
    try {
      const res = await fetch("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), scope, guildId: state.guildId, tracks: currentTracks }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStatus(data.error ?? "บันทึกเพลย์ลิสต์ไม่สำเร็จ");
      } else {
        setName("");
        setStatus(`บันทึกเพลย์ลิสต์เรียบร้อย (${currentTracks.length} เพลง)`);
        await loadPlaylists();
      }
    } catch {
      setStatus("เกิดข้อผิดพลาดในการบันทึกเพลย์ลิสต์");
    } finally {
      setSaving(false);
    }
  }

  async function deletePlaylist(pl: SavedPlaylist) {
    try {
      await fetch("/api/playlists", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pl.id, scope: pl.scope, guildId: state.guildId }),
      });
      await loadPlaylists();
    } catch {}
  }

  function playPlaylist(pl: SavedPlaylist) {
    if (!pl.tracks.length) return;
    const [first, ...rest] = pl.tracks;
    if (first) onCommand("play", first, state.current ? "queue" : "now");
    for (const track of rest.slice(0, 20)) {
      onCommand("play", track, "queue");
    }
    setStatus(`กำลังโหลดเพลย์ลิสต์ "${pl.name}" (${pl.tracks.length} เพลง) เข้าคิว...`);
  }

  const allPlaylists = [...server, ...personal];

  return (
    <section className="panel" style={{ marginTop: 22 }}>
      <div className="section-head compact" style={{ marginBottom: 12 }}>
        <div>
          <span className="section-kicker">PLAYLISTS · PERSONAL &amp; SERVER</span>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FolderHeart size={18} color="#b2ff5a" /> เพลย์ลิสต์ที่บันทึกไว้ ({allPlaylists.length})
          </h2>
        </div>
      </div>

      {/* Save Current Queue Bar */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="ตั้งชื่อเพลย์ลิสต์จากคิวปัจจุบัน..."
          maxLength={60}
          style={{
            flex: 1,
            minWidth: 180,
            padding: "8px 12px",
            borderRadius: 10,
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(0,0,0,0.28)",
            color: "#f3f4f6",
            fontSize: 13,
          }}
        />
        <select
          value={scope}
          onChange={e => setScope(e.target.value as "personal" | "server")}
          aria-label="ประเภทเพลย์ลิสต์"
          style={{
            padding: "8px 10px",
            borderRadius: 10,
            border: "1px solid rgba(255,255,255,0.12)",
            background: "#15151b",
            color: "#e5e7eb",
            fontSize: 12.5,
          }}
        >
          <option value="server">เพลย์ลิสต์เซิร์ฟเวอร์</option>
          <option value="personal">เพลย์ลิสต์ส่วนตัว</option>
        </select>
        <button
          type="button"
          className="primary"
          disabled={saving || !name.trim() || currentTracks.length === 0}
          onClick={() => void saveCurrentQueue()}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 12.5 }}
        >
          <BookmarkPlus size={15} />
          <span>{saving ? "กำลังบันทึก..." : `บันทึกคิว (${currentTracks.length})`}</span>
        </button>
      </div>

      {status && <p style={{ fontSize: 12.5, color: "#6ee7b7", margin: "0 0 12px" }} role="status">{status}</p>}

      {allPlaylists.length === 0 ? (
        <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
          ยังไม่มีเพลย์ลิสต์ที่บันทึกไว้ เพิ่มเพลงเข้าคิวแล้วกดบันทึก หรือใช้คำสั่ง <code>/playlist save</code> ใน Discord ได้เลย
        </p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
          {allPlaylists.map(pl => (
            <div
              key={pl.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 12px",
                borderRadius: 12,
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: "block", fontSize: 13, color: "#f3f4f6", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {pl.name}
                </strong>
                <span style={{ fontSize: 11, color: "#9ca3af" }}>
                  {pl.tracks.length} เพลง · {pl.scope === "server" ? "เซิร์ฟเวอร์" : "ส่วนตัว"}
                </span>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => playPlaylist(pl)}
                  title="เล่นเพลย์ลิสต์นี้"
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    border: "none",
                    background: "#b2ff5a",
                    color: "#081204",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                </button>
                <button
                  type="button"
                  onClick={() => void deletePlaylist(pl)}
                  title="ลบเพลย์ลิสต์"
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    border: "1px solid rgba(255,255,255,0.12)",
                    background: "transparent",
                    color: "#9ca3af",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
