import type { Track } from "@nexa/shared";

export type PreviewRepeatMode = "off" | "song" | "queue";

export function nextRepeatMode(mode: PreviewRepeatMode): PreviewRepeatMode {
  return mode === "off" ? "song" : mode === "song" ? "queue" : "off";
}

export function nextPreview(
  current: Track | null,
  queue: Track[],
  repeat: PreviewRepeatMode,
  reason: "skip" | "ended",
): { next: Track | null; queue: Track[]; replayCurrent: boolean } {
  if (reason === "ended" && repeat === "song" && current) {
    return { next: current, queue, replayCurrent: true };
  }

  const pending = repeat === "queue" && current ? [...queue, current] : queue;
  return {
    next: pending[0] ?? null,
    queue: pending.slice(1),
    replayCurrent: false,
  };
}
