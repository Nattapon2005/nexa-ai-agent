"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Disc3,
  ListMusic,
  Mic2,
  Music2,
  Pause,
  Play,
  Repeat1,
  Repeat2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import LyricsView from "./LyricsView";

const formatTime = (ms: number) => {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
};

export default function BottomPlayer() {
  const {
    state,
    current,
    elapsed,
    durationMs,
    isPlaying,
    canResume,
    loopMode,
    shuffle,
    volume,
    pending,
    lyricsOpen,
    mobileExpanded,
    activeTab,
    onCommand,
    onSeek,
    onVolumeChange,
    onTogglePlay,
    onToggleLyrics,
    onToggleQueue,
    setMobileExpanded,
  } = usePlayer();

  const [draggingSeek, setDraggingSeek] = useState<number | null>(null);
  const [mobileLyricsVisible, setMobileLyricsVisible] = useState(true);
  const lastVolumeRef = useRef<number>(70);

  const nextLoopMode = loopMode === "off" ? "song" : loopMode === "song" ? "queue" : "off";
  const loopLabel = loopMode === "song" ? "วนซ้ำเพลงเดียว" : loopMode === "queue" ? "วนซ้ำทั้งคิว" : "ปิดวนซ้ำ";
  const upcomingCount = state?.upcoming?.length ?? 0;

  const displayElapsed = draggingSeek !== null ? draggingSeek : elapsed;
  const progressPercent = durationMs > 0 ? Math.min(100, Math.max(0, (displayElapsed / durationMs) * 100)) : 0;

  function toggleMute() {
    if (volume > 0) {
      lastVolumeRef.current = volume;
      onVolumeChange(0);
      onCommand("volume", undefined, 0);
    } else {
      const restored = lastVolumeRef.current > 0 ? lastVolumeRef.current : 70;
      onVolumeChange(restored);
      onCommand("volume", undefined, restored);
    }
  }

  // Close mobile fullscreen sheet on Escape or when resizing back to desktop
  useEffect(() => {
    if (!mobileExpanded) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileExpanded(false);
    }
    function onResize() {
      if (window.innerWidth > 700) setMobileExpanded(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [mobileExpanded, setMobileExpanded]);

  return (
    <>
      <footer
        className="spotify-bottom-player mini-player"
        aria-label="แถบควบคุมเพลงหลัก"
        onClick={event => {
          // On mobile viewports, tapping the bar expands to full-screen player
          if (typeof window !== "undefined" && window.innerWidth <= 700) {
            const target = event.target as HTMLElement;
            if (!target.closest("button") && !target.closest("input")) {
              setMobileExpanded(true);
            }
          }
        }}
      >
        {/* Thin mobile progress indicator at top edge of compact bar */}
        <div className="sbp-mobile-top-progress" aria-hidden="true">
          <span style={{ width: `${progressPercent}%` }} />
        </div>

        {/* 1. LEFT: Small Artwork + Track Title + Artist */}
        <div className="sbp-left">
          <div className={`sbp-cover ${isPlaying ? "sbp-cover-playing" : ""}`}>
            {current?.artwork ? (
              <img src={current.artwork} alt={current.title} />
            ) : (
              <Music2 size={20} />
            )}
          </div>
          <div className="sbp-meta">
            <strong className="sbp-title" title={current?.title ?? "ยังไม่มีเพลงเล่น"}>
              {current?.title ?? "ยังไม่มีเพลงเล่น"}
            </strong>
            <span className="sbp-artist" title={current?.artist ?? "ค้นหาเพลงเพื่อเริ่มเล่น"}>
              {current?.artist ?? "ค้นหาเพลงเพื่อเริ่มเล่น"}
            </span>
          </div>
        </div>

        {/* 2. CENTER: Transport Controls + Seek Bar */}
        <div className="sbp-center">
          <div className="sbp-transport">
            <button
              type="button"
              className={`sbp-icon-btn sbp-hide-mobile ${shuffle ? "active" : ""}`}
              onClick={() => onCommand("shuffle")}
              aria-label="สุ่มเพลง (Shuffle)"
              aria-pressed={shuffle}
              title={shuffle ? "สุ่มเพลง: เปิด" : "สุ่มเพลง: ปิด"}
            >
              <Shuffle size={17} />
            </button>

            <button
              type="button"
              className="sbp-icon-btn sbp-hide-mobile"
              onClick={() => onCommand("previous")}
              aria-label="เพลงก่อนหน้า"
              title="เพลงก่อนหน้า"
            >
              <SkipBack size={19} fill="currentColor" />
            </button>

            <button
              type="button"
              className="sbp-play-btn"
              disabled={!current && !canResume}
              onClick={event => {
                event.stopPropagation();
                onTogglePlay();
              }}
              aria-label={isPlaying ? "หยุดชั่วคราว (Space)" : "เล่นเพลง (Space)"}
              title={isPlaying ? "หยุดชั่วคราว (Space)" : "เล่นเพลง (Space)"}
            >
              {isPlaying ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
              )}
            </button>

            <button
              type="button"
              className="sbp-icon-btn sbp-hide-mobile"
              onClick={() => onCommand("skip")}
              aria-label="เพลงถัดไป"
              title="เพลงถัดไป"
            >
              <SkipForward size={19} fill="currentColor" />
            </button>

            <button
              type="button"
              className={`sbp-icon-btn sbp-hide-mobile ${loopMode !== "off" ? "active" : ""}`}
              onClick={() => onCommand("loop", undefined, nextLoopMode)}
              aria-label={loopLabel}
              aria-pressed={loopMode !== "off"}
              title={loopLabel}
            >
              {loopMode === "song" ? <Repeat1 size={18} /> : <Repeat2 size={18} />}
            </button>
          </div>

          <div className="sbp-timeline sbp-hide-mobile">
            <span className="sbp-time">{formatTime(displayElapsed)}</span>
            <div className="sbp-seek-wrap">
              <div className="sbp-seek-track">
                <div className="sbp-seek-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <input
                type="range"
                className="sbp-seek-input"
                aria-label="เลื่อนเวลาเพลง"
                min={0}
                max={durationMs > 0 ? durationMs : 100}
                step={250}
                disabled={!current || durationMs <= 0}
                value={displayElapsed}
                onChange={event => {
                  const nextMs = Number(event.target.value);
                  setDraggingSeek(nextMs);
                  onSeek(nextMs);
                }}
                onPointerUp={() => setDraggingSeek(null)}
                onMouseUp={() => setDraggingSeek(null)}
                onTouchEnd={() => setDraggingSeek(null)}
                onBlur={() => setDraggingSeek(null)}
                onKeyUp={() => setDraggingSeek(null)}
              />
            </div>
            <span className="sbp-time">{formatTime(durationMs)}</span>
          </div>
        </div>

        {/* 3. RIGHT: Lyrics Toggle + Queue Toggle + Volume Slider */}
        <div className="sbp-right sbp-hide-mobile">
          <button
            type="button"
            className={`sbp-icon-btn ${lyricsOpen ? "active" : ""}`}
            onClick={onToggleLyrics}
            aria-label="เปิด/ปิดเนื้อเพลง"
            aria-pressed={lyricsOpen}
            title={lyricsOpen ? "ซ่อนเนื้อเพลง" : "แสดงเนื้อเพลง"}
          >
            <Mic2 size={17} />
          </button>

          <button
            type="button"
            className={`sbp-icon-btn sbp-queue-btn ${activeTab === "Queue" ? "active" : ""}`}
            onClick={onToggleQueue}
            aria-label="คิวเพลง (Queue)"
            aria-pressed={activeTab === "Queue"}
            title="ดูคิวเพลง (Queue)"
          >
            <ListMusic size={18} />
            {upcomingCount > 0 && <span className="sbp-queue-badge">{upcomingCount}</span>}
          </button>

          <div className="sbp-volume">
            <button
              type="button"
              className="sbp-icon-btn"
              onClick={toggleMute}
              aria-label={volume === 0 ? "เปิดเสียง" : "ปิดเสียง"}
              title={`ระดับเสียง ${volume}%`}
            >
              {volume === 0 ? (
                <VolumeX size={18} />
              ) : volume < 50 ? (
                <Volume1 size={18} />
              ) : (
                <Volume2 size={18} />
              )}
            </button>
            <div className="sbp-vol-wrap">
              <div className="sbp-vol-track">
                <div className="sbp-vol-fill" style={{ width: `${volume}%` }} />
              </div>
              <input
                type="range"
                className="sbp-vol-input"
                aria-label="ปรับระดับเสียง"
                min={0}
                max={100}
                value={volume}
                disabled={pending}
                onChange={event => onVolumeChange(Number(event.target.value))}
                onPointerUp={() => onCommand("volume", undefined, volume)}
                onKeyUp={() => onCommand("volume", undefined, volume)}
              />
            </div>
          </div>
        </div>
      </footer>

      {/* STEP 4: MOBILE FULLSCREEN EXPANDED PLAYER SHEET */}
      {mobileExpanded && (
        <div className="sbp-mobile-sheet" role="dialog" aria-modal="true" aria-label="เครื่องเล่นเพลงแบบเต็มจอ">
          {/* Top Header */}
          <div className="sbp-ms-header">
            <button
              type="button"
              className="sbp-ms-close"
              onClick={() => setMobileExpanded(false)}
              aria-label="ย่อหน้าต่างเพลง"
            >
              <ChevronDown size={26} />
            </button>
            <div className="sbp-ms-header-title">
              <span>NOW PLAYING</span>
              <strong>NEXA Music Studio</strong>
            </div>
            <button
              type="button"
              className={`sbp-icon-btn sbp-queue-btn ${activeTab === "Queue" ? "active" : ""}`}
              onClick={() => {
                setMobileExpanded(false);
                onToggleQueue();
              }}
              aria-label="ดูคิวเพลง"
            >
              <ListMusic size={22} />
              {upcomingCount > 0 && <span className="sbp-queue-badge">{upcomingCount}</span>}
            </button>
          </div>

          {/* Center Body: Large Cover Art + Title/Artist + Synced Lyrics */}
          <div className="sbp-ms-body">
            <div className={`sbp-ms-cover ${mobileLyricsVisible ? "compact-cover" : ""}`}>
              {current?.artwork ? (
                <img src={current.artwork} alt={current.title} />
              ) : (
                <Disc3 size={64} />
              )}
            </div>

            <div className="sbp-ms-track-meta">
              <h2>{current?.title ?? "ค้นหาเพลงเพื่อเริ่มเล่น"}</h2>
              <p>{current?.artist ?? "NEXA Music"}</p>
            </div>

            {mobileLyricsVisible && (
              <div className="sbp-ms-lyrics-box">
                <LyricsView fullScreen />
              </div>
            )}
          </div>

          {/* Bottom Controls Area: Seek Bar + Full Transport Buttons + Volume & Lyrics Toggle */}
          <div className="sbp-ms-controls">
            {/* Seek Bar */}
            <div className="sbp-ms-timeline">
              <div className="sbp-seek-wrap">
                <div className="sbp-seek-track">
                  <div className="sbp-seek-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                <input
                  type="range"
                  className="sbp-seek-input"
                  aria-label="เลื่อนเวลาเพลง"
                  min={0}
                  max={durationMs > 0 ? durationMs : 100}
                  step={250}
                  disabled={!current || durationMs <= 0}
                  value={displayElapsed}
                  onChange={event => {
                    const nextMs = Number(event.target.value);
                    setDraggingSeek(nextMs);
                    onSeek(nextMs);
                  }}
                  onPointerUp={() => setDraggingSeek(null)}
                  onMouseUp={() => setDraggingSeek(null)}
                  onTouchEnd={() => setDraggingSeek(null)}
                  onBlur={() => setDraggingSeek(null)}
                  onKeyUp={() => setDraggingSeek(null)}
                />
              </div>
              <div className="sbp-ms-time-row">
                <span>{formatTime(displayElapsed)}</span>
                <span>{formatTime(durationMs)}</span>
              </div>
            </div>

            {/* Full Transport Row (Shuffle, Previous, Large Play/Pause, Next, Repeat) */}
            <div className="sbp-ms-transport">
              <button
                type="button"
                className={`sbp-icon-btn ${shuffle ? "active" : ""}`}
                onClick={() => onCommand("shuffle")}
                aria-label="สุ่มเพลง"
              >
                <Shuffle size={22} />
              </button>

              <button
                type="button"
                className="sbp-icon-btn"
                onClick={() => onCommand("previous")}
                aria-label="เพลงก่อนหน้า"
              >
                <SkipBack size={28} fill="currentColor" />
              </button>

              <button
                type="button"
                className="sbp-ms-play-btn"
                disabled={!current && !canResume}
                onClick={onTogglePlay}
                aria-label={isPlaying ? "หยุดชั่วคราว" : "เล่นเพลง"}
              >
                {isPlaying ? (
                  <Pause size={28} fill="currentColor" />
                ) : (
                  <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
                )}
              </button>

              <button
                type="button"
                className="sbp-icon-btn"
                onClick={() => onCommand("skip")}
                aria-label="เพลงถัดไป"
              >
                <SkipForward size={28} fill="currentColor" />
              </button>

              <button
                type="button"
                className={`sbp-icon-btn ${loopMode !== "off" ? "active" : ""}`}
                onClick={() => onCommand("loop", undefined, nextLoopMode)}
                aria-label={loopLabel}
              >
                {loopMode === "song" ? <Repeat1 size={22} /> : <Repeat2 size={22} />}
              </button>
            </div>

            {/* Footer Actions: Volume + Lyrics Toggle */}
            <div className="sbp-ms-footer">
              <div className="sbp-ms-volume">
                <button type="button" className="sbp-icon-btn" onClick={toggleMute} aria-label="เปิด/ปิดเสียง">
                  {volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
                </button>
                <div className="sbp-vol-wrap">
                  <div className="sbp-vol-track">
                    <div className="sbp-vol-fill" style={{ width: `${volume}%` }} />
                  </div>
                  <input
                    type="range"
                    className="sbp-vol-input"
                    aria-label="ปรับระดับเสียง"
                    min={0}
                    max={100}
                    value={volume}
                    disabled={pending}
                    onChange={event => onVolumeChange(Number(event.target.value))}
                    onPointerUp={() => onCommand("volume", undefined, volume)}
                    onKeyUp={() => onCommand("volume", undefined, volume)}
                  />
                </div>
              </div>

              <button
                type="button"
                className={`sbp-ms-lyrics-toggle ${mobileLyricsVisible ? "active" : ""}`}
                onClick={() => setMobileLyricsVisible(v => !v)}
              >
                <Mic2 size={16} />
                <span>{mobileLyricsVisible ? "ซ่อนเนื้อเพลง" : "ดูเนื้อเพลง"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
