"use client";

import type { ReactNode } from "react";
import { Disc3, Music2, Sparkles } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import LyricsView from "./LyricsView";

const formatDuration = (ms: number) => {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
};

type NowPlayingHeroProps = {
  lyricsSlot?: ReactNode;
};

export default function NowPlayingHero({ lyricsSlot }: NowPlayingHeroProps) {
  const { state, current, elapsed, durationMs, isPlaying, connected, lyricsOpen, onToggleQueue } = usePlayer();

  const upcoming = state?.upcoming ?? [];
  const nextPreviewTracks = upcoming.slice(0, 3);
  const remainingCount = Math.max(0, upcoming.length - nextPreviewTracks.length);
  const progressPercent = durationMs > 0 ? Math.min(100, Math.max(0, (elapsed / durationMs) * 100)) : 0;

  return (
    <section
      className={`now-playing-hero ${isPlaying ? "is-playing" : ""} ${!lyricsOpen ? "lyrics-collapsed" : ""}`}
      aria-label="กำลังเล่นเพลงปัจจุบัน"
    >
      {/* Ambient Background Glow */}
      <div className="nph-ambient-glow" />

      {/* Top Sync Pill & Audio Quality Tag */}
      <div className="nph-top-bar">
        <span className="nph-live-pill">
          <i className={connected ? "online" : "reconnecting"} />
          {connected ? "LIVE DISCORD SYNC" : "RECONNECTING..."}
        </span>
        {current && (
          <span className="nph-source-tag">
            {current.source === "itunes-preview" ? "30S PREVIEW" : "STUDIO 48KHZ OPUS"}
          </span>
        )}
      </div>

      {!current ? (
        /* Empty State: ถ้ายังไม่มีเพลง ให้แสดง "ค้นหาเพลงเพื่อเริ่มเล่น" */
        <div className="nph-empty-state">
          <div className="nph-empty-cover">
            <Disc3 size={56} className="nph-disc-icon" />
          </div>
          <div className="nph-empty-text">
            <span className="nph-kicker">NOW PLAYING</span>
            <h2>ค้นหาเพลงเพื่อเริ่มเล่น</h2>
            <p>พิมพ์ชื่อเพลง ศิลปิน หรือวางลิงก์ YouTube ในช่องค้นหาด้านบนเพื่อเริ่มสตรีมเพลง</p>
          </div>
        </div>
      ) : (
        /* Active Track Display (Show-only: No duplicate playback buttons) */
        <div className="nph-main-grid">
          {/* Left: Large Album Cover + Title + Artist + Read-only Progress */}
          <div className="nph-track-info">
            <div className="nph-cover-large">
              {current.artwork ? (
                <img src={current.artwork} alt={current.title} />
              ) : (
                <div className="nph-cover-placeholder">
                  <Disc3 size={68} />
                </div>
              )}
            </div>

            <div className="nph-meta">
              <span className="nph-kicker">
                {state?.paused ? "PAUSED" : (!state?.startedAt && elapsed <= 0) ? "LOADING AUDIO..." : "NOW PLAYING"}
              </span>
              <h2 className="nph-title" title={current.title}>
                {current.title}
              </h2>
              <p className="nph-artist" title={current.artist}>
                {current.artist}
              </p>

              {/* Read-only visual progress indicator (purely informational, controls live in BottomPlayer) */}
              <div className="nph-readonly-progress" aria-hidden="true">
                <div className="nph-readonly-bar">
                  <span style={{ width: `${progressPercent}%` }} />
                </div>
                <div className="nph-readonly-times">
                  <span>{formatDuration(elapsed)}</span>
                  <span>{formatDuration(durationMs)}</span>
                </div>
              </div>

              {(current.requestedByName || current.requestedBy) && (
                <div className="nph-requested-by">
                  <Sparkles size={13} />
                  <span>Added by <strong>{current.requestedByName || current.requestedBy}</strong></span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Synced Lyrics Slot */}
          {lyricsOpen && (
            <div className="nph-lyrics-panel">
              {lyricsSlot ?? <LyricsView />}
            </div>
          )}
        </div>
      )}

      {/* Bottom NEXT Queue Strip inside Hero Card (Matches reference UI) */}
      <div className="nph-next-strip">
        <span className="nph-next-label">NEXT</span>
        {nextPreviewTracks.length > 0 ? (
          <div className="nph-next-items">
            {nextPreviewTracks.map((track, idx) => (
              <div className="nph-next-chip" key={`${track.id}-${idx}`}>
                <div className="nph-next-thumb">
                  {track.artwork ? <img src={track.artwork} alt="" /> : <Music2 size={14} />}
                </div>
                <div className="nph-next-text">
                  <strong>{track.title}</strong>
                  <span>{track.artist}</span>
                </div>
              </div>
            ))}
            {remainingCount > 0 && (
              <button type="button" className="nph-next-more" onClick={onToggleQueue}>
                +{remainingCount} more
              </button>
            )}
          </div>
        ) : (
          <span className="nph-next-empty">ยังไม่มีเพลงถัดไปในคิว</span>
        )}
      </div>
    </section>
  );
}
