"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic2 } from "lucide-react";
import { usePlayer } from "@/context/PlayerContext";
import { fetchSyncedLyrics, type LyricsResult } from "@/lib/lyrics";

type LyricsViewProps = {
  fullScreen?: boolean;
};

export default function LyricsView({ fullScreen = false }: LyricsViewProps) {
  const { current, elapsed, durationMs, onSeek } = usePlayer();
  const [result, setResult] = useState<LyricsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [offsetMs, setOffsetMs] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Load or reset per-track lyric sync offset on track change
  useEffect(() => {
    if (!current?.id) {
      setOffsetMs(0);
      return;
    }
    try {
      const saved = sessionStorage.getItem(`nexa.lyricOffset.${current.id}`);
      setOffsetMs(saved ? Number(saved) || 0 : 0);
    } catch {
      setOffsetMs(0);
    }
  }, [current?.id]);

  const adjustOffset = (deltaMs: number | null) => {
    setOffsetMs(prev => {
      const next = deltaMs === null ? 0 : prev + deltaMs;
      if (current?.id) {
        try {
          if (next === 0) sessionStorage.removeItem(`nexa.lyricOffset.${current.id}`);
          else sessionStorage.setItem(`nexa.lyricOffset.${current.id}`, String(next));
        } catch {}
      }
      return next;
    });
  };

  // Fetch lyrics only when track identity changes (do NOT re-fetch mid-song if stream duration updates by 1s!)
  useEffect(() => {
    if (!current) {
      setResult(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    fetchSyncedLyrics(current.title, current.artist, current.durationMs || durationMs, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setResult(data);
          setLoading(false);
        }
      })
      .catch(err => {
        if ((err as Error)?.name !== "AbortError") {
          setResult({ status: "not_found", lines: [], plain: null });
          setLoading(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.title, current?.artist]);

  // Effective elapsed time with manual sync offset compensation
  const effectiveElapsed = Math.max(0, elapsed + offsetMs);

  // Determine the currently active lyric line index based on elapsed ms
  const activeIndex = useMemo(() => {
    const lines = result?.lines ?? [];
    if (lines.length === 0) return -1;

    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (effectiveElapsed >= lines[i]!.timeMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx === -1 ? 0 : idx;
  }, [result?.lines, effectiveElapsed]);

  // Smooth scroll inside the lyrics container so active line stays centered
  useEffect(() => {
    if (activeIndex < 0) return;
    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetScrollTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: "smooth",
    });
  }, [activeIndex, current?.id]);

  if (!current) {
    return (
      <div className={`lyrics-view-empty ${fullScreen ? "full" : ""}`}>
        <Mic2 size={22} />
        <span>ค้นหาเพลงเพื่อเริ่มเล่น</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className={`lyrics-view-empty ${fullScreen ? "full" : ""}`} role="status">
        <span className="lyrics-loading-pulse">กำลังค้นหาเนื้อเพลง...</span>
      </div>
    );
  }

  if (!result || result.status === "not_found" || result.lines.length === 0) {
    return (
      <div className={`lyrics-view-empty ${fullScreen ? "full" : ""}`}>
        <Mic2 size={22} />
        <span>ไม่พบเนื้อเพลง</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`lyrics-scroll-container ${fullScreen ? "lyrics-fullscreen" : ""}`}
      aria-label="เนื้อเพลงซิงก์ตามเวลา"
    >
      <div className="lyrics-toolbar" aria-label="ปรับความเร็วซิงก์ซับไตเติล">
        <span className="lyrics-type-badge">
          {result.status === "synced" ? "SYNCED LYRICS" : "PLAIN LYRICS"}
        </span>
        <div className="lyrics-offset-controls">
          <button
            type="button"
            onClick={() => adjustOffset(-1000)}
            title="ขยับซับเร็วขึ้น 1 วินาที (หากเสียงร้องมาช้ากว่าซับ)"
          >
            -1s
          </button>
          <button
            type="button"
            onClick={() => adjustOffset(-500)}
            title="ขยับซับเร็วขึ้น 0.5 วินาที"
          >
            -0.5s
          </button>
          {offsetMs !== 0 && (
            <button
              type="button"
              className="offset-reset"
              onClick={() => adjustOffset(null)}
              title="รีเซ็ตการปรับแต่งเวลา"
            >
              {offsetMs > 0 ? `+${(offsetMs / 1000).toFixed(1)}s` : `${(offsetMs / 1000).toFixed(1)}s`} (Reset)
            </button>
          )}
          <button
            type="button"
            onClick={() => adjustOffset(500)}
            title="ขยับซับช้าลง 0.5 วินาที (หากซับวิ่งล่วงหน้าไปก่อนเสียงร้อง)"
          >
            +0.5s
          </button>
          <button
            type="button"
            onClick={() => adjustOffset(1000)}
            title="ขยับซับช้าลง 1 วินาที (หากซับวิ่งล่วงหน้าไปก่อนเสียงร้อง)"
          >
            +1s
          </button>
        </div>
      </div>

      <div className="lyrics-spacer" />
      {result.lines.map((line, index) => {
        const isActive = index === activeIndex;
        const isPast = index < activeIndex;
        const distance = Math.abs(index - activeIndex);

        return (
          <button
            key={`${line.timeMs}-${index}`}
            ref={el => {
              lineRefs.current[index] = el;
            }}
            type="button"
            onClick={() => onSeek(line.timeMs)}
            className={[
              "lyric-line",
              isActive && "active",
              isPast && "past",
              distance === 1 && "near",
            ]
              .filter(Boolean)
              .join(" ")}
            title="คลิกเพื่อข้ามไปยังท่อนนี้"
          >
            {line.text}
          </button>
        );
      })}
      <div className="lyrics-spacer" />
    </div>
  );
}
