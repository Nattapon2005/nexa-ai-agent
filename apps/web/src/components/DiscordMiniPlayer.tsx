"use client";

import { Music2, Pause, Play, Repeat1, Repeat2, SkipBack, SkipForward, Square, Volume2 } from "lucide-react";
import type { LoopMode, PlayerState, Track } from "@nexa/shared";

type Props = {
  current: Track | null | undefined;
  canResume?: boolean;
  paused: PlayerState["paused"] | undefined;
  loop: LoopMode | undefined;
  pending: boolean;
  volume: number;
  onCommand: (action: string, track?: Track, value?: number | string) => void;
  onVolumeChange: (volume: number) => void;
};

export default function DiscordMiniPlayer({ current, canResume = false, paused, loop, pending, volume, onCommand, onVolumeChange }: Props) {
  const loopMode = loop ?? "off";
  const nextLoopMode = loopMode === "off" ? "song" : loopMode === "song" ? "queue" : "off";
  const loopLabel = loopMode === "song" ? "One" : loopMode === "queue" ? "Queue" : "Off";
  const isPausedOrStopped = !current || Boolean(paused);
  return (
    <div className="mini-player">
      <div className="mini-track">
        <div className="mini-cover">
          {current?.artwork ? <img src={current.artwork} alt="" /> : <Music2 size={20} />}
        </div>
        <div>
          <strong>{current?.title ?? "Nothing playing"}</strong>
          <span>{current?.artist ?? "Nexa Music"}</span>
        </div>
      </div>

      <div className="mini-controls">
        <button onClick={() => onCommand("previous")} aria-label="Previous"><SkipBack size={18} /></button>
        <button
          disabled={!current && !canResume}
          className="mini-play"
          onClick={() => onCommand(isPausedOrStopped ? "resume" : "pause")}
          aria-label="Pause or resume"
        >
          {isPausedOrStopped ? <Play size={17} fill="currentColor" /> : <Pause size={17} fill="currentColor" />}
        </button>
        <button disabled={!current} onClick={() => onCommand("stop")} aria-label="Stop and clear queue"><Square size={17} /></button>
        <button onClick={() => onCommand("skip")} aria-label="Next"><SkipForward size={18} /></button>
        <button
          onClick={() => onCommand("loop", undefined, nextLoopMode)}
          className={loopMode !== "off" ? "active-control" : ""}
          aria-label={`Repeat: ${loopLabel}`}
          aria-pressed={loopMode !== "off"}
          title={`Repeat: ${loopLabel}. Click to change mode.`}
        >
          {loopMode === "song" ? <Repeat1 size={18} /> : <Repeat2 size={18} />}
        </button>
      </div>

      <div className="mini-volume">
        <Volume2 size={17} />
        <input
          aria-label="Volume"
          type="range"
          min="0"
          max="100"
          value={volume}
          disabled={pending}
          onChange={event => onVolumeChange(Number(event.target.value))}
          onPointerUp={() => onCommand("volume", undefined, volume)}
          onKeyUp={() => onCommand("volume", undefined, volume)}
        />
      </div>
    </div>
  );
}
