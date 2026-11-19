"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LoopMode, PlayerState, Track } from "@nexa/shared";

export type CommandFn = (action: string, track?: Track, value?: number | string, voiceChannelId?: string) => void;

type PlayerContextValue = {
  state: PlayerState | null;
  current: Track | null;
  elapsed: number;
  durationMs: number;
  isPlaying: boolean;
  canResume: boolean;
  loopMode: LoopMode;
  shuffle: boolean;
  volume: number;
  pending: boolean;
  connected: boolean;
  lyricsOpen: boolean;
  mobileExpanded: boolean;
  activeTab: string;
  onCommand: CommandFn;
  onSeek: (targetMs: number) => void;
  onVolumeChange: (vol: number) => void;
  onTogglePlay: () => void;
  onToggleLyrics: () => void;
  onToggleQueue: () => void;
  setLyricsOpen: (open: boolean) => void;
  setMobileExpanded: (expanded: boolean) => void;
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error("usePlayer must be used within a PlayerProvider");
  }
  return ctx;
}

type ProviderProps = {
  state: PlayerState | null;
  baseElapsed: number;
  volume: number;
  pending: boolean;
  connected: boolean;
  activeTab: string;
  onCommand: CommandFn;
  onVolumeChange: (vol: number) => void;
  onNavigate: (tab: string) => void;
  children: ReactNode;
};

export function PlayerProvider({
  state,
  baseElapsed,
  volume,
  pending,
  connected,
  activeTab,
  onCommand,
  onVolumeChange,
  onNavigate,
  children,
}: ProviderProps) {
  const [lyricsOpen, setLyricsOpen] = useState(true);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  // Client-side seek offset tracking so user can seek smoothly without changing backend schema
  const [seekAnchor, setSeekAnchor] = useState<{
    trackId: string;
    targetMs: number;
    atTimestamp: number;
    wasPaused: boolean;
  } | null>(null);

  const current = state?.current ?? null;
  const durationMs = current?.durationMs ?? 0;
  const isPausedOrStopped = !current || Boolean(state?.paused);
  const isPlaying = Boolean(current && !state?.paused);
  const canResume = Boolean(current || state?.previous?.length);
  const loopMode: LoopMode = state?.loop ?? "off";
  const shuffle = Boolean(state?.shuffle);

  // Reset seek anchor when track changes or restarts
  const lastStartedAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!current) {
      setSeekAnchor(null);
      lastStartedAtRef.current = null;
      return;
    }
    if (state?.startedAt !== lastStartedAtRef.current) {
      lastStartedAtRef.current = state?.startedAt ?? null;
      setSeekAnchor(prev => (prev && prev.trackId === current.id ? prev : null));
    }
  }, [current?.id, state?.startedAt]);

  // Calculate effective elapsed time factoring in any user seek
  const elapsed = useMemo(() => {
    if (!current) return 0;
    if (seekAnchor && seekAnchor.trackId === current.id) {
      if (state?.paused) {
        return Math.min(durationMs, Math.max(0, seekAnchor.targetMs));
      }
      const delta = Math.max(0, Date.now() - seekAnchor.atTimestamp);
      return Math.min(durationMs, Math.max(0, seekAnchor.targetMs + delta));
    }
    return baseElapsed;
  }, [current, seekAnchor, state?.paused, durationMs, baseElapsed]);

  // Keep seekAnchor accurate when pausing/resuming after a custom seek
  const prevPausedRef = useRef<boolean | undefined>(state?.paused);
  useEffect(() => {
    if (prevPausedRef.current !== state?.paused) {
      prevPausedRef.current = state?.paused;
      if (seekAnchor && current && seekAnchor.trackId === current.id) {
        setSeekAnchor(prev => {
          if (!prev) return null;
          const now = Date.now();
          const currentPos = prev.wasPaused
            ? prev.targetMs
            : Math.min(durationMs, prev.targetMs + Math.max(0, now - prev.atTimestamp));
          return {
            trackId: current.id,
            targetMs: currentPos,
            atTimestamp: now,
            wasPaused: Boolean(state?.paused),
          };
        });
      }
    }
  }, [state?.paused, current, durationMs, seekAnchor]);

  const onSeek = useCallback(
    (targetMs: number) => {
      if (!current) return;
      const clamped = Math.min(durationMs, Math.max(0, targetMs));
      setSeekAnchor({
        trackId: current.id,
        targetMs: clamped,
        atTimestamp: Date.now(),
        wasPaused: Boolean(state?.paused),
      });
    },
    [current, durationMs, state?.paused],
  );

  const onTogglePlay = useCallback(() => {
    if (!current && !canResume) return;
    onCommand(isPausedOrStopped ? "resume" : "pause");
  }, [current, canResume, isPausedOrStopped, onCommand]);

  const onToggleLyrics = useCallback(() => {
    setLyricsOpen(prev => !prev);
    if (activeTab !== "Dashboard" && activeTab !== "Music") {
      onNavigate("Music");
    }
  }, [activeTab, onNavigate]);

  const onToggleQueue = useCallback(() => {
    if (activeTab === "Queue") {
      onNavigate("Music");
    } else {
      onNavigate("Queue");
    }
  }, [activeTab, onNavigate]);

  // Global Spacebar shortcut for Play / Pause
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.code !== "Space" && event.key !== " ") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          target.isContentEditable ||
          target.closest("[contenteditable='true']")
        ) {
          return;
        }
      }

      if (!current && !canResume) return;
      event.preventDefault();
      onTogglePlay();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [current, canResume, onTogglePlay]);

  // Media Session API integration for lock screen & hardware media keys
  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;

    if (!current) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: "NEXA Music",
        artwork: current.artwork
          ? [
              { src: current.artwork, sizes: "512x512", type: "image/jpeg" },
              { src: current.artwork, sizes: "256x256", type: "image/jpeg" },
            ]
          : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignore metadata errors on older browsers
    }
  }, [current?.id, current?.title, current?.artist, current?.artwork, isPlaying]);

  useEffect(() => {
    if (typeof window === "undefined" || !("mediaSession" in navigator)) return;

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ["play", () => onCommand("resume")],
      ["pause", () => onCommand("pause")],
      ["previoustrack", () => onCommand("previous")],
      ["nexttrack", () => onCommand("skip")],
      [
        "seekto",
        details => {
          if (typeof details.seekTime === "number") {
            onSeek(details.seekTime * 1000);
          }
        },
      ],
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Action not supported
      }
    }

    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {}
      }
    };
  }, [onCommand, onSeek]);

  const value = useMemo<PlayerContextValue>(
    () => ({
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
      connected,
      lyricsOpen,
      mobileExpanded,
      activeTab,
      onCommand,
      onSeek,
      onVolumeChange,
      onTogglePlay,
      onToggleLyrics,
      onToggleQueue,
      setLyricsOpen,
      setMobileExpanded,
    }),
    [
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
      connected,
      lyricsOpen,
      mobileExpanded,
      activeTab,
      onCommand,
      onSeek,
      onVolumeChange,
      onTogglePlay,
      onToggleLyrics,
      onToggleQueue,
    ],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}
