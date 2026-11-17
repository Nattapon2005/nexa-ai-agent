"use client";

import { useEffect, useRef, useState } from "react";
import type { PlayerState, Track } from "@nexa/shared";
import {
  applyLearningIntentToMemory,
  parseAICommand,
  summarizeLearnedMemory,
  type AIActionIntent,
  type AILearnedMemory,
} from "@nexa/ai";
import type { BrowserPlayerAction } from "./PersonalPlayer";
import { NOVA_MASK_SRC } from "./nova-mask";

type AIChatProps = {
  guildId: string;
  guildName?: string;
  guilds?: Array<{ id: string; name: string }>;
  onSelectGuild?: (id: string) => void;
  state?: PlayerState | null;
  musicMode?: "browser" | "discord";
  onCommand?: (action: string, track?: Track, value?: number | string, voiceChannelId?: string) => void;
  onBrowserAction?: (signal: BrowserPlayerAction) => void;
  onNavigate?: (tab: string) => void;
  onExit?: () => void;
};

type NovaState = "idle" | "listen" | "think" | "talk";

type JarvisTimer = {
  id: string;
  label: string;
  endsAt: number;
  totalSec: number;
};

type JarvisNote = {
  id: string;
  text: string;
  createdAt: string;
};

const NOTES_STORAGE_KEY = "nova.jarvis.notes";
const LEARNED_STORAGE_KEY = "nova.jarvis.learned";

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function AIChat({
  guildId,
  guildName = "NEXA SERVER",
  guilds = [],
  onSelectGuild,
  state: playerState = null,
  musicMode = "discord",
  onCommand,
  onBrowserAction,
  onNavigate,
  onExit,
}: AIChatProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const capRef = useRef<HTMLDivElement | null>(null);
  const meRef = useRef<HTMLDivElement | null>(null);
  const inpRef = useRef<HTMLInputElement | null>(null);
  const micRef = useRef<HTMLButtonElement | null>(null);
  const goRef = useRef<HTMLButtonElement | null>(null);
  const sndRef = useRef<HTMLButtonElement | null>(null);
  const liveRef = useRef<HTMLButtonElement | null>(null);
  const stRef = useRef<HTMLDivElement | null>(null);
  const sttRef = useRef<HTMLSpanElement | null>(null);
  const clkRef = useRef<HTMLDivElement | null>(null);
  const dtRef = useRef<HTMLDivElement | null>(null);
  const sendFnRef = useRef<((q?: string) => Promise<void>) | null>(null);
  const speakAlertFnRef = useRef<((msg: string) => void) | null>(null);

  const [weatherBadge, setWeatherBadge] = useState("30°C · BANGKOK · NEXA ONLINE");
  const [isOwner, setIsOwner] = useState(true);
  const [desktopTask, setDesktopTask] = useState<{ label: string; time: string } | null>(null);
  const [timers, setTimers] = useState<JarvisTimer[]>([]);
  const [notes, setNotes] = useState<JarvisNote[]>([]);
  const [nowTick, setNowTick] = useState(Date.now());
  const [lastPlayedTrack, setLastPlayedTrack] = useState<Track | null>(null);
  const [isLocalPaused, setIsLocalPaused] = useState(false);
  const [learnedMemory, setLearnedMemory] = useState<AILearnedMemory>({
    userName: "บอส",
    favoriteTracks: [],
    favoriteGenres: [],
    customTriggers: [],
    facts: [],
  });

  const timersRef = useRef<JarvisTimer[]>([]);
  const notesRef = useRef<JarvisNote[]>([]);
  const learnedRef = useRef<AILearnedMemory>(learnedMemory);
  const localQueueRef = useRef<Track[]>([]);
  const lastPlayedRef = useRef<Track | null>(null);
  const localVolRef = useRef<number>(75);
  const weatherRef = useRef(weatherBadge);

  useEffect(() => {
    timersRef.current = timers;
  }, [timers]);
  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);
  useEffect(() => {
    learnedRef.current = learnedMemory;
  }, [learnedMemory]);
  useEffect(() => {
    lastPlayedRef.current = lastPlayedTrack;
  }, [lastPlayedTrack]);
  useEffect(() => {
    weatherRef.current = weatherBadge;
  }, [weatherBadge]);

  // Hydrate saved notes & learned AI memory from MySQL database (with localStorage cache)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setNotes(parsed);
      }
    } catch {}
    try {
      const rawLearned = localStorage.getItem(LEARNED_STORAGE_KEY);
      if (rawLearned) {
        const parsed = JSON.parse(rawLearned) as AILearnedMemory;
        if (parsed && typeof parsed === "object") {
          const withBoss = { ...parsed, userName: parsed.userName || "บอส" };
          learnedRef.current = withBoss;
          setLearnedMemory(withBoss);
        }
      }
    } catch {}

    fetch("/api/ai/brain")
      .then(r => (r.ok ? r.json() : null))
      .then(
        (data: {
          profile?: {
            callerTitle?: string;
            favoriteTracks?: unknown;
            favoriteGenres?: unknown;
            customTriggers?: unknown;
            facts?: unknown;
            notes?: unknown;
          };
          auth?: {
            isOwner?: boolean;
            role?: string;
            callerTitle?: string;
            userName?: string;
          };
        } | null) => {
          if (!data?.profile) return;
          if (data.auth) {
            const ownerFlag = Boolean(data.auth.isOwner);
            setIsOwner(ownerFlag);
            setWeatherBadge(
              b =>
                `${b.replace(/\s*·\s*(?:BOSS AUTHORIZED|GUEST ACCESS)/g, "")} · ${ownerFlag ? "BOSS AUTHORIZED" : "GUEST ACCESS"}`,
            );
          }
          const p = data.profile;
          const dbMem: AILearnedMemory = {
            userName: data.auth?.callerTitle || p.callerTitle || "บอส",
            favoriteTracks: Array.isArray(p.favoriteTracks) ? p.favoriteTracks : [],
            favoriteGenres: Array.isArray(p.favoriteGenres) ? p.favoriteGenres : [],
            customTriggers: Array.isArray(p.customTriggers) ? p.customTriggers : [],
            facts: Array.isArray(p.facts) ? p.facts : [],
          };
          learnedRef.current = dbMem;
          setLearnedMemory(dbMem);
          try {
            localStorage.setItem(LEARNED_STORAGE_KEY, JSON.stringify(dbMem));
          } catch {}

          if (Array.isArray(p.notes) && p.notes.length > 0) {
            notesRef.current = p.notes as JarvisNote[];
            setNotes(p.notes as JarvisNote[]);
            try {
              localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(p.notes));
            } catch {}
          }
        },
      )
      .catch(() => {});
  }, []);

  const syncBrainToDb = (mem: AILearnedMemory, nextNotes: JarvisNote[]) => {
    fetch("/api/ai/brain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callerTitle: mem.userName || "บอส",
        favoriteTracks: mem.favoriteTracks ?? [],
        favoriteGenres: mem.favoriteGenres ?? [],
        customTriggers: mem.customTriggers ?? [],
        facts: mem.facts ?? [],
        notes: nextNotes,
      }),
    }).catch(() => {});
  };

  const saveNotes = (next: JarvisNote[]) => {
    notesRef.current = next;
    setNotes(next);
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    syncBrainToDb(learnedRef.current, next);
  };

  const saveLearned = (next: AILearnedMemory) => {
    const normalized = { ...next, userName: next.userName || "บอส" };
    learnedRef.current = normalized;
    setLearnedMemory(normalized);
    try {
      localStorage.setItem(LEARNED_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
    syncBrainToDb(normalized, notesRef.current);
  };

  const recordTrackLearned = (track: Track, query: string) => {
    const cur = learnedRef.current;
    const list = [...(cur.favoriteTracks ?? [])];
    const key = track.title.toLowerCase();
    const existing = list.find(t => (t.title ?? t.query).toLowerCase() === key);
    if (existing) {
      existing.count += 1;
      existing.title = track.title;
      existing.artist = track.artist;
    } else {
      list.unshift({
        query: query.trim() || track.title,
        title: track.title,
        artist: track.artist,
        count: 1,
      });
    }
    list.sort((a, b) => b.count - a.count);
    saveLearned({
      ...cur,
      favoriteTracks: list.slice(0, 15),
    });
  };

  // Fetch live Bangkok weather telemetry for the Jarvis HUD
  useEffect(() => {
    let active = true;
    fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=13.7563&longitude=100.5018&current=temperature_2m,relative_humidity_2m,weather_code&timezone=Asia%2FBangkok",
    )
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((data: { current?: { temperature_2m?: number; relative_humidity_2m?: number; weather_code?: number } }) => {
        if (!active) return;
        const temp = Math.round(data.current?.temperature_2m ?? 30);
        const hum = Math.round(data.current?.relative_humidity_2m ?? 65);
        const code = data.current?.weather_code ?? 0;
        const sky = code === 0 ? "CLEAR" : code <= 3 ? "CLOUDY" : code >= 51 ? "RAIN" : "FAIR";
        setWeatherBadge(`${temp}°C · HUM ${hum}% · ${sky} · ${guildName.toUpperCase()}`);
      })
      .catch(() => {
        if (active) setWeatherBadge(`30°C · BANGKOK · ${guildName.toUpperCase()}`);
      });
    return () => {
      active = false;
    };
  }, [guildName]);

  // 1-second Jarvis timer countdown & sci-fi alarm chime
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      const current = timersRef.current;
      if (!current.length) return;
      const expired = current.filter(item => item.endsAt <= now);
      if (expired.length > 0) {
        const remaining = current.filter(item => item.endsAt > now);
        timersRef.current = remaining;
        setTimers(remaining);
        // Play Jarvis sci-fi chime and speak alert
        try {
          const Ctx =
            window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (Ctx) {
            const ctx = new Ctx();
            for (const [idx, freq] of [880, 1174.66, 1567.98].entries()) {
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = "sine";
              osc.frequency.value = freq;
              gain.gain.setValueAtTime(0.16, ctx.currentTime + idx * 0.14);
              gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.32);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start(ctx.currentTime + idx * 0.14);
              osc.stop(ctx.currentTime + idx * 0.14 + 0.34);
            }
          }
        } catch {}
        const labels = expired.map(e => e.label).join(", ");
        speakAlertFnRef.current?.(`แจ้งเตือนค่ะบอส ครบกำหนดเวลาที่ตั้งไว้สำหรับ ${labels} แล้วค่ะ`);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const propsRef = useRef({
    guildId,
    guildName,
    guilds,
    onSelectGuild,
    playerState,
    musicMode,
    onCommand,
    onBrowserAction,
    onNavigate,
  });
  useEffect(() => {
    propsRef.current = {
      guildId,
      guildName,
      guilds,
      onSelectGuild,
      playerState,
      musicMode,
      onCommand,
      onBrowserAction,
      onNavigate,
    };
  }, [guildId, guildName, guilds, onSelectGuild, playerState, musicMode, onCommand, onBrowserAction, onNavigate]);

  useEffect(() => {
    const cv = cvRef.current;
    const cap = capRef.current;
    const me = meRef.current;
    const inp = inpRef.current;
    const mic = micRef.current;
    const go = goRef.current;
    const sndBtn = sndRef.current;
    const liveBtn = liveRef.current;
    const st = stRef.current;
    const stt = sttRef.current;
    const clk = clkRef.current;
    const dt = dtRef.current;
    if (!cv || !cap || !me || !inp || !mic || !go || !sndBtn || !stt || !clk || !dt) return;

    const cx = cv.getContext("2d");
    if (!cx) return;

    let disposed = false;
    let rafId = 0;

    const RM = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const N = window.innerWidth < 700 ? 6500 : 12000;
    let W = 0,
      H = 0,
      CX = 0,
      CY = 0,
      S = 1,
      S2 = 1;

    function size() {
      if (!cv || !cx) return;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * d;
      cv.height = H * d;
      cx.setTransform(d, 0, 0, d, 0, 0);
      CX = W / 2;
      CY = H * 0.4;
      S = Math.min((H * 0.94) / 392, (W * 1.04) / 325);
      S2 = Math.min(W, H) / 520;
    }
    size();
    window.addEventListener("resize", size);

    /* ---------- particles ---------- */
    const MW = 325,
      MH = 392;
    let MK: HTMLCanvasElement | null = null;
    const x = new Float32Array(N),
      y = new Float32Array(N),
      vx = new Float32Array(N),
      vy = new Float32Array(N),
      hx = new Float32Array(N),
      hy = new Float32Array(N),
      lag = new Float32Array(N),
      ph = new Float32Array(N),
      ph2 = new Float32Array(N),
      ring = new Uint8Array(N),
      isLine = new Uint8Array(N),
      cls = new Uint8Array(N);

    for (let i = 0; i < N; i++) {
      hx[i] = MW / 2;
      hy[i] = MH / 2;
      lag[i] = 0.035 + Math.random() * 0.08;
      ph[i] = Math.random() * 6.283;
      ph2[i] = Math.random() * 3.1416;
      ring[i] = Math.random() < 0.1 ? 9 : (Math.random() * 9) | 0;
      x[i] = window.innerWidth / 2 + (Math.random() - 0.5) * 6;
      y[i] = window.innerHeight * 0.4 + (Math.random() - 0.5) * 6;
    }

    let dv = 0,
      hum = 0,
      mode: "core" | "human" = "core",
      pinnedHuman = true,
      state: NovaState = "idle",
      intro = true,
      swirl = 0,
      t = 0,
      ta = 0,
      lv = 0,
      cs = 0.06,
      spd = 1,
      audioLevel = 0,
      smoothAudioLevel = 0,
      smoothTalkEnergy = 0,
      poseYawTarget = 0,
      poseYaw = 0,
      poseNodTarget = 0,
      poseNod = 0,
      headRollRad = 0,
      pointerWeight = 0,
      mouseScreenX = window.innerWidth / 2,
      mouseScreenY = window.innerHeight * 0.38,
      pointerActive = false,
      lastPointerTime = 0,
      lastFrameTime = performance.now();

    const onPointerMove = (e: PointerEvent) => {
      mouseScreenX = e.clientX;
      mouseScreenY = e.clientY;
      pointerActive = true;
      lastPointerTime = performance.now();
    };
    const onPointerLeave = () => {
      pointerActive = false;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    function setCls() {
      for (let i = 0; i < N; i++) {
        cls[i] = mode === "human" ? (isLine[i] ? 0 : 1) : ring[i] === 9 ? 0 : (ring[i] ?? 0) % 2 ? 2 : 1;
      }
    }
    setCls();

    /* the traced neon figure: bright pixels attract more particles */
    const mimg = new Image();
    mimg.onload = () => {
      if (disposed) return;
      const c = document.createElement("canvas");
      c.width = MW;
      c.height = MH;
      const g = c.getContext("2d");
      if (!g) return;
      g.drawImage(mimg, 0, 0);
      const d = g.getImageData(0, 0, MW, MH).data;
      for (let i = 0; i < N; i++) {
        let j = 0,
          m = 0,
          n = 0;
        do {
          j = (Math.random() * MW * MH) | 0;
          m = (d[j * 4] ?? 0) / 255;
          n++;
        } while (Math.random() > m * m && n < 60);
        const px = (j % MW) + Math.random() - 0.5;
        const py = ((j / MW) | 0) + Math.random() - 0.5;
        hx[i] = px;
        hy[i] = py;
        isLine[i] = m > 0.72 ? 1 : 0;

        // Anatomical lag weighting: facial core stays unified & crisp, outer periphery has soft fluid drift
        if (py < 156) {
          const distFacialCenter = Math.hypot(px - MW / 2, py - 120);
          if (distFacialCenter < 52) {
            lag[i] = 0.22 + Math.random() * 0.04;
          } else {
            lag[i] = 0.13 + Math.random() * 0.03;
          }
        } else {
          lag[i] = 0.10 + Math.random() * 0.03;
        }
      }
      g.globalCompositeOperation = "multiply";
      g.fillStyle = "#a5b4ff";
      g.fillRect(0, 0, MW, MH);
      MK = c;
      setCls();
    };
    mimg.src = NOVA_MASK_SRC;

    const LBL: Record<NovaState, string> = {
      idle: "พร้อมรับคำสั่ง (พูดได้ทันทีไม่ต้องพิมพ์)",
      listen: "● กำลังฟังเสียง — พูดได้เลย",
      think: "⚡ กำลังสืบค้นและประมวลผล...",
      talk: "🎙️ กำลังตอบกลับด้วยเสียง",
    };

    function setState(s: NovaState) {
      if (!stt) return;
      state = s;
      stt.textContent = LBL[s];
      if (st) st.setAttribute("data-state", s);
      const m: "core" | "human" = s === "talk" || pinnedHuman ? "human" : "core";
      if (m !== mode) {
        mode = m;
        swirl = 1;
        setCls();
      }
    }

    const COL = ["rgba(240,245,255,.95)", "rgba(80,100,255,.75)", "rgba(175,150,255,.85)"];
    let RX = 0,
      RY = 0,
      RD = 0;

    function rib(k: number, th: number) {
      const base = RD * (1.25 + 0.1 * k),
        w = 1 + 0.09 * Math.sin(3 * th + k * 2 + ta * 0.5) + 0.05 * Math.sin(5 * th + k * 1.3),
        ex = base * w * Math.cos(th),
        ey = base * (0.78 + 0.03 * ((k * 3) % 5)) * w * Math.sin(th),
        pf = k * 0.7 + ta * 0.1 * (k % 2 ? 1 : -1);
      RX = CX + ex * Math.cos(pf) - ey * Math.sin(pf);
      RY = CY + ex * Math.sin(pf) + ey * Math.cos(pf);
    }

    function frame() {
      if (disposed || !cx) return;

      const now = performance.now();
      const dtSec = Math.min(0.04, Math.max(0.008, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      t += dtSec * (RM ? 0.5 : 1);

      // Smooth audio analysis envelope (fast attack, gentle natural release)
      smoothAudioLevel += (audioLevel - smoothAudioLevel) * (audioLevel > smoothAudioLevel ? 0.35 : 0.10);

      // Speech cadence: natural syllable phrasing with breathing pauses
      const phraseBreath = Math.max(0, Math.sin(t * 1.5));
      const syllableCycle = 0.5 + 0.5 * Math.sin(t * 10.4) * Math.cos(t * 4.2);
      const syntheticCadence = phraseBreath > 0.12 ? syllableCycle * (0.35 + 0.65 * phraseBreath) : 0.04;

      const rawTalkTarget =
        state === "talk"
          ? Math.max(smoothAudioLevel * 1.25, syntheticCadence)
          : state === "listen"
            ? 0.12
            : 0;

      const talkEaseSpeed = rawTalkTarget > smoothTalkEnergy ? 0.24 : 0.09;
      smoothTalkEnergy += (rawTalkTarget - smoothTalkEnergy) * talkEaseSpeed;
      const talkEnergy = smoothTalkEnergy;
      const isTalking = state === "talk" ? 1 : 0;
      const isListening = state === "listen" ? 1 : 0;

      const lt =
        state === "listen"
          ? 0.5 + 0.25 * Math.sin(t * 5.2) + 0.15 * Math.sin(t * 1.8)
          : state === "talk"
            ? 0.42 + 0.48 * talkEnergy
            : state === "think"
              ? 0.28 + 0.12 * Math.sin(t * 3.4)
              : 0.1 + 0.04 * Math.sin(t * 1.1);
      lv += (lt - lv) * (1 - Math.exp(-8 * dtSec));
      cs += ((intro && mode === "core" ? 0.06 : state === "listen" ? 1.2 : state === "think" ? 0.85 : 1) - cs) * (1 - Math.exp(-3 * dtSec));
      spd += ((state === "think" ? 2.4 : state === "talk" ? 1.45 : 1) - spd) * (1 - Math.exp(-3.5 * dtSec));
      ta += dtSec * spd * (RM ? 0.5 : 1);
      swirl *= Math.pow(0.975, dtSec / 0.016);

      const human = mode === "human",
        hy0 = H * 0.03,
        hxc = CX;
      hum += ((human ? 1 : 0) - hum) * (1 - Math.exp(-2.5 * dtSec));
      dv += ((!human && cs > 0.5 ? 1 : 0) - dv) * (1 - Math.exp(-2.2 * dtSec));
      RD = 78 * S2 * cs * (1 + 0.04 * lv);

      const centerMx = MW / 2;
      const neckMy = 156;

      // Pointer interactive tracking fade in/out
      const timeSincePointer = now - lastPointerTime;
      const isPointerEngaged = pointerActive && timeSincePointer < 3200;
      pointerWeight += ((isPointerEngaged ? 1 : 0) - pointerWeight) * (1 - Math.exp(-3.5 * dtSec));

      let pointerYaw = 0;
      let pointerPitch = 0;
      if (pointerWeight > 0.001) {
        const normMouseX = Math.max(-1, Math.min(1, (mouseScreenX - CX) / Math.max(220, W * 0.42)));
        const normMouseY = Math.max(-1, Math.min(1, (mouseScreenY - (hy0 + 125 * S)) / Math.max(180, H * 0.38)));
        pointerYaw = normMouseX * 24;
        pointerPitch = normMouseY * 16;
      }

      // Organic living breathing & ambient gaze drift (alive, never stiff)
      const livingGazeX = Math.sin(t * 0.45) * 4.6 + Math.sin(t * 0.88 + 1.2) * 2.2;
      const livingGazeY = Math.cos(t * 0.36) * 3.2 + Math.sin(t * 0.72) * 1.5;

      const baseYaw = pointerYaw * pointerWeight + livingGazeX * (1 - pointerWeight);
      const basePitch = pointerPitch * pointerWeight + livingGazeY * (1 - pointerWeight);

      // State and conversational nuances
      const speechYawSway = isTalking ? Math.sin(t * 1.4) * 3.5 * talkEnergy : 0;
      const targetHeadYaw = poseYawTarget + baseYaw + speechYawSway;

      const statePitchOffset = state === "think" ? -5.5 : state === "listen" ? 3.0 : 0;
      const speechNod = isTalking ? Math.sin(t * 6.5) * 2.0 * talkEnergy : 0;
      const targetHeadPitch = poseNodTarget + basePitch + statePitchOffset + speechNod;

      // Natural biomechanical head roll paired with yaw and thinking/listening postures
      const naturalRoll = (targetHeadYaw / 26) * 0.052 + (state === "think" ? 0.042 : state === "listen" ? -0.032 : 0);
      const targetHeadRoll = naturalRoll + Math.sin(t * 0.38) * 0.016;

      // Smooth exponential damped tracking (critically damped, silky smooth)
      poseYaw += (targetHeadYaw - poseYaw) * (1 - Math.exp(-7.2 * dtSec));
      poseNod += (targetHeadPitch - poseNod) * (1 - Math.exp(-7.5 * dtSec));
      headRollRad += (targetHeadRoll - headRollRad) * (1 - Math.exp(-6.8 * dtSec));

      const headYawPx = poseYaw;
      const headPitchPx = poseNod;
      const cosRoll = Math.cos(headRollRad);
      const sinRoll = Math.sin(headRollRad);
      const yawScaleX = Math.cos(Math.min(1.2, Math.abs(headYawPx) * 0.026));

      // Organic breathing: chest gently rises and falls
      const breathPhase = Math.sin(t * 1.25);
      const breathY = (breathPhase + 0.15 * Math.sin(t * 2.5)) * (2.0 + talkEnergy * 1.8);
      const bodySwayX = Math.sin(t * 0.6) * (1.6 + isTalking * 2.2) + (headYawPx * 0.10);

      // Exact unified 3D pivot for head
      const pivotScreenX = hxc + headYawPx * S;
      const pivotScreenY = hy0 + (neckMy + headPitchPx) * S;

      for (let i = 0; i < N; i++) {
        let tx = 0,
          ty = 0;
        const phi = ph[i] ?? 0;
        const ph2i = ph2[i] ?? 0;
        const hxi = hx[i] ?? 0;
        const hyi = hy[i] ?? 0;
        const lagi = lag[i] ?? 0.12;

        if (human) {
          if (hyi < neckMy) {
            let mx = hxi - centerMx;
            let relY = hyi - neckMy;

            // Mouth & Jaw kinematics (smooth, cohesive, no random phi tearing)
            const mouthDx = Math.abs(hxi - centerMx);
            const mouthDistY = Math.abs(hyi - 126);
            if (mouthDx < 26 && mouthDistY < 24) {
              const mouthWeight = Math.cos((mouthDx / 26) * 1.5708) * Math.cos((mouthDistY / 24) * 1.5708);
              if (hyi < 125) {
                // Upper lip subtle lift
                relY -= 1.6 * talkEnergy * mouthWeight;
              } else {
                // Lower lip and jaw drop downwards
                const jawOpen = (3.2 + (hyi - 125) * 0.16) * talkEnergy * mouthWeight;
                relY += jawOpen;
              }
              mx *= 1 + talkEnergy * 0.09 * mouthWeight;
            }

            // 3D head rotation with yaw foreshortening and roll tilt
            mx *= yawScaleX;
            const rx = mx * cosRoll - relY * sinRoll;
            const ry = mx * sinRoll + relY * cosRoll;

            tx = pivotScreenX + rx * S;
            ty = pivotScreenY + ry * S;

            // Outer hair subtle ambient holographic shimmer
            if (Math.abs(hxi - centerMx) > 48) {
              const outerShimmer = Math.sin(t * 2.2 + hyi * 0.04) * (0.6 + talkEnergy * 1.2);
              tx += outerShimmer;
            }
          } else {
            // Torso & Body: natural breathing and posture sway
            const torsoFactor = Math.min(1, (hyi - neckMy) / 180);
            const bodyX = (hxi - centerMx) + bodySwayX * torsoFactor + headYawPx * (1 - torsoFactor) * 0.22;
            const bodyY = hyi + breathY * (0.3 + 0.7 * torsoFactor);

            tx = hxc + bodyX * S;
            ty = hy0 + bodyY * S;

            // Core chest pulse
            const dxCore = hxi - centerMx;
            const dyCore = hyi - 232;
            const distCore = Math.hypot(dxCore, dyCore);
            if (distCore < 64 && (isTalking || isListening)) {
              const pulseWave = Math.sin(t * 7.5 - distCore * 0.12) * (talkEnergy * 3.8 + isListening * 1.8);
              const coreFactor = ((64 - distCore) / 64) * (pulseWave / Math.max(8, distCore));
              tx += dxCore * coreFactor * S;
              ty += dyCore * coreFactor * S;
            }
          }
        } else {
          const k = ring[i] ?? 0;
          if (k === 9) {
            const r = 34 * S2 * cs * (1 + 0.3 * lv) * Math.pow(ph2i / 3.1416, 2),
              a = phi + ta * 0.6;
            tx = CX + r * Math.cos(a);
            ty = CY + r * Math.sin(a);
          } else {
            rib(k, phi + ta * (0.9 + 0.12 * k) * (k % 2 ? -1 : 1) + k * 1.3);
            tx = RX;
            ty = RY;
          }
        }

        const curX = x[i] ?? 0;
        const curY = y[i] ?? 0;
        const springK = lagi * (1 + isTalking * 0.2);
        let vxi = (vx[i] ?? 0) * 0.82 + (tx - curX) * springK;
        let vyi = (vy[i] ?? 0) * 0.82 + (ty - curY) * springK;
        if (swirl > 0.01) {
          const rx = curX - CX,
            ry = curY - H * 0.45;
          vxi -= ry * swirl * 0.0022;
          vyi += rx * swirl * 0.0022;
        }
        vx[i] = vxi;
        vy[i] = vyi;
        x[i] = curX + vxi;
        y[i] = curY + vyi;
      }

      cx.globalCompositeOperation = "source-over";
      cx.fillStyle = "rgba(4,4,48,.34)";
      cx.fillRect(0, 0, W, H);
      const gx = CX + (human ? bodySwayX * S : 0),
        gy = human ? hy0 + (232 + breathY) * S : CY,
        gr = (human ? 175 * S : 230 * S2 * cs) * (1 + 0.22 * lv) + 60;
      const g = cx.createRadialGradient(gx, gy, 0, gx, gy, gr),
        ga2 = (human ? 0.32 : 0.35) + 0.34 * lv + (intro && !human ? 0.25 : 0);
      g.addColorStop(0, `rgba(60,80,255,${ga2})`);
      g.addColorStop(1, "rgba(3,4,20,0)");
      cx.fillStyle = g;
      cx.fillRect(0, 0, W, H);

      cx.globalCompositeOperation = "lighter";
      for (let k = 0; k < 3; k++) {
        const nx = W * (0.2 + 0.3 * k) + Math.sin(t * 0.07 + k * 2) * W * 0.08,
          ny = H * (0.35 + 0.2 * Math.sin(k * 2.3)) + Math.cos(t * 0.06 + k) * H * 0.06,
          rr = Math.max(W, H) * 0.45,
          ng = cx.createRadialGradient(nx, ny, 0, nx, ny, rr);
        ng.addColorStop(0, "rgba(40,40,210,.17)");
        ng.addColorStop(1, "rgba(40,40,210,0)");
        cx.fillStyle = ng;
        cx.fillRect(0, 0, W, H);
      }

      cx.lineWidth = 1.2;
      for (let k = 0; k < 7; k++) {
        const y0 = H * (0.1 + k * 0.13),
          p = t * (0.12 + isTalking * 0.08) + k * 1.7;
        cx.strokeStyle = `rgba(115,130,255,${0.15 + 0.07 * Math.sin(p) + isTalking * 0.06 * talkEnergy})`;
        cx.beginPath();
        cx.moveTo(-20, y0 + Math.sin(p) * 40);
        cx.bezierCurveTo(
          W * 0.3,
          y0 - 120 + Math.sin(p * 1.3) * 60,
          W * 0.6,
          y0 + 140 + Math.cos(p) * 60,
          W + 20,
          y0 - 60 + Math.sin(p * 0.8) * 50,
        );
        cx.stroke();
      }

      if (dv > 0.01) {
        const hg = cx.createRadialGradient(CX, CY, RD * 0.8, CX, CY, RD * 2.8);
        hg.addColorStop(0, `rgba(55,65,255,${0.5 * dv})`);
        hg.addColorStop(1, "rgba(55,65,255,0)");
        cx.fillStyle = hg;
        cx.fillRect(0, 0, W, H);
        cx.globalCompositeOperation = "source-over";
        cx.globalAlpha = dv;
        const dg = cx.createRadialGradient(CX, CY, 0, CX, CY, RD);
        dg.addColorStop(0, "#02031c");
        dg.addColorStop(1, "#07094a");
        cx.fillStyle = dg;
        cx.beginPath();
        cx.arc(CX, CY, RD, 0, 6.2832);
        cx.fill();
        cx.setLineDash([2, 9]);
        cx.lineDashOffset = -ta * 25;
        cx.strokeStyle = "rgba(160,175,255,.5)";
        cx.lineWidth = 1;
        for (const f of [0.62, 0.82]) {
          cx.beginPath();
          cx.arc(CX, CY, RD * f, 0, 6.2832);
          cx.stroke();
        }
        cx.setLineDash([]);
        cx.strokeStyle = "rgba(90,110,255,.4)";
        cx.lineWidth = 12 + 8 * lv;
        cx.beginPath();
        cx.arc(CX, CY, RD + 2, 0, 6.2832);
        cx.stroke();
        cx.strokeStyle = "#fff";
        cx.lineWidth = 2.4;
        cx.beginPath();
        cx.arc(CX, CY, RD, 0, 6.2832);
        cx.stroke();
        cx.globalCompositeOperation = "lighter";
        for (let k = 0; k < 9; k++) {
          const hd = ta * (0.9 + 0.12 * k) * (k % 2 ? -1 : 1) + k * 1.3;
          for (let q = 0; q < 2; q++) {
            let px = 0,
              py = 0;
            for (let s = 0; s <= 80; s++) {
              const th = (s / 80) * 6.2832;
              rib(k, th);
              if (s) {
                const b = Math.max(0, Math.cos(th - hd)),
                  b3 = b * b * b;
                cx.strokeStyle = `rgba(190,205,255,${(0.07 + 0.85 * b3) * (q ? 1 : 0.35)})`;
                cx.lineWidth = q ? 0.6 + 1.8 * b3 : 3 + 7 * b3;
                cx.beginPath();
                cx.moveTo(px, py);
                cx.lineTo(RX, RY);
                cx.stroke();
              }
              px = RX;
              py = RY;
            }
          }
        }
        cx.globalAlpha = 1;
      }

      if (MK && hum > 0.6) {
        const baseAlpha = ((0.32 + talkEnergy * 0.16) * (hum - 0.6)) / 0.4;
        cx.imageSmoothingQuality = "high";

        cx.save();
        cx.globalAlpha = baseAlpha;
        cx.translate(pivotScreenX, pivotScreenY);
        cx.rotate(headRollRad);
        cx.scale(yawScaleX, 1);
        cx.drawImage(
          MK,
          0,
          0,
          MW,
          neckMy,
          -(MW / 2) * S,
          -neckMy * S,
          MW * S,
          neckMy * S,
        );
        cx.restore();

        cx.save();
        cx.globalAlpha = baseAlpha;
        cx.drawImage(
          MK,
          0,
          neckMy,
          MW,
          MH - neckMy,
          hxc - (MW / 2) * S + bodySwayX * S,
          hy0 + (neckMy + breathY) * S,
          MW * S,
          (MH - neckMy) * S,
        );
        cx.restore();

        if (isTalking && talkEnergy > 0.15) {
          const faceX = pivotScreenX;
          const faceY = hy0 + (125 + headPitchPx) * S;
          const vg = cx.createRadialGradient(faceX, faceY, 2, faceX, faceY, 45 * S * (0.8 + talkEnergy));
          vg.addColorStop(0, `rgba(210, 225, 255, ${0.28 * talkEnergy})`);
          vg.addColorStop(1, "rgba(80, 100, 255, 0)");
          cx.fillStyle = vg;
          cx.beginPath();
          cx.arc(faceX, faceY, 45 * S * (0.8 + talkEnergy), 0, 6.2832);
          cx.fill();
        }
        cx.globalAlpha = 1;
      }

      for (let c = 0; c < 3; c++) {
        cx.fillStyle = COL[c] ?? COL[0]!;
        const s = c === 0 ? 1.7 + isTalking * talkEnergy * 0.45 : 1.3;
        for (let i = 0; i < N; i++) {
          if (cls[i] === c) cx.fillRect(x[i] ?? 0, y[i] ?? 0, s, s);
        }
      }
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);

    /* ---------- conversation & continuous voice ---------- */
    const SYS =
      "คุณคือ เน็กซ่า (NEXA) ผู้ช่วย AI ส่วนตัวอัจฉริยะของบอส บุคลิกพูดจาตรงไปตรงมา ฉลาด คล่องแคล่ว สุภาพและเป็นกันเอง เรียกผู้ใช้ว่า 'บอส' เสมอ ตอบทันที กระชับ 1-2 ประโยค เหมาะกับการพูดคุยสดแบบถามปั๊บตอบปั๊บ ห้ามใช้ markdown หัวข้อ รายการ หรืออีโมจิ";
    const hist: Array<{ role: "user" | "assistant"; content: string }> = [];
    let busy = false,
      turn = 0,
      snd = true,
      liveMode = true,
      currentAudio: HTMLAudioElement | null = null,
      audioCtx: AudioContext | null = null,
      analyserId = 0,
      listening = false,
      acc = "";

    function stopCurrentSpeech() {
      cancelAnimationFrame(analyserId);
      audioLevel = 0;
      if (currentAudio) {
        try {
          currentAudio.pause();
          currentAudio.src = "";
        } catch {}
        currentAudio = null;
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {}
    }

    function resumeListeningIfLive() {
      if (disposed || !liveMode || busy || listening) return;
      setTimeout(() => {
        if (!disposed && liveMode && !busy && state === "idle" && !listening) {
          startListening();
        }
      }, 120);
    }

    const idleSoon = (ms: number) => {
      const id = turn;
      setTimeout(() => {
        if (!disposed && id === turn && state === "talk") {
          setState("idle");
          resumeListeningIfLive();
        }
      }, ms);
    };

    function pickBrowserFemaleVoice(langPrefix: string): SpeechSynthesisVoice | undefined {
      if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
      const voices = window.speechSynthesis.getVoices();
      const langVoices = voices.filter(v =>
        v.lang.replace("_", "-").toLowerCase().startsWith(langPrefix.toLowerCase()),
      );
      const nonMale = langVoices.filter(
        v => !/(pattara|niwat|david|mark|george|james|richard|guy|christopher|eric|steffan|male)/i.test(v.name),
      );
      const explicitFemale = nonMale.find(v =>
        /(premwadee|kanya|achara|google|zira|aria|jenny|samantha|ava|emma|sonia|natasha|hazel|susan|female)/i.test(
          v.name,
        ),
      );
      return explicitFemale ?? nonMale[0];
    }

    function speakWithBrowserFemale(txt: string, _id: number, end: () => void): boolean {
      if (typeof window === "undefined" || !window.speechSynthesis) return false;
      const isThai = /[\u0E00-\u0E7F]/.test(txt);
      const langPrefix = isThai ? "th" : "en";
      const femVoice = pickBrowserFemaleVoice(langPrefix);
      if (!femVoice) return false;
      try {
        const u = new SpeechSynthesisUtterance(txt);
        u.lang = isThai ? "th-TH" : "en-US";
        u.voice = femVoice;
        u.pitch = 1.32;
        u.rate = 1.1;
        u.onboundary = () => {
          audioLevel = 0.65 + Math.random() * 0.35;
        };
        u.onend = () => {
          audioLevel = 0;
          end();
        };
        u.onerror = () => {
          audioLevel = 0;
          end();
        };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        return true;
      } catch {
        return false;
      }
    }

    function attachAudioAnalyser(audio: HTMLAudioElement) {
      try {
        if (!audioCtx) {
          const Ctx =
            window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (Ctx) audioCtx = new Ctx();
        }
        if (!audioCtx) return;
        if (audioCtx.state === "suspended") void audioCtx.resume();
        const src = audioCtx.createMediaElementSource(audio);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;

        // Unified crisp anime female audio presence filter
        const eqMid = audioCtx.createBiquadFilter();
        eqMid.type = "peaking";
        eqMid.frequency.value = 3400;
        eqMid.gain.value = 4.2;
        eqMid.Q.value = 1.1;

        const eqAir = audioCtx.createBiquadFilter();
        eqAir.type = "highshelf";
        eqAir.frequency.value = 7500;
        eqAir.gain.value = 3.2;

        src.connect(eqMid);
        eqMid.connect(eqAir);
        eqAir.connect(analyser);
        analyser.connect(audioCtx.destination);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const pump = () => {
          if (currentAudio !== audio || disposed) {
            audioLevel = 0;
            return;
          }
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i] ?? 0;
          audioLevel = Math.min(1, (sum / data.length / 255) * 3.2);
          analyserId = requestAnimationFrame(pump);
        };
        analyserId = requestAnimationFrame(pump);
      } catch {}
    }

    function speak(txt: string, id: number) {
      const cleanTxt = txt.replace(/[*_`#~]/g, "").trim();
      const end = () => {
        audioLevel = 0;
        if (!disposed && id === turn) {
          setState("idle");
          resumeListeningIfLive();
        }
      };
      stopCurrentSpeech();
      if (!snd || typeof window === "undefined" || !cleanTxt) {
        idleSoon(Math.max(2200, cleanTxt.length * 70));
        return;
      }

      const isThai = /[\u0E00-\u0E7F]/.test(cleanTxt);
      const lang = isThai ? "th" : "en";
      const audio = new Audio(`/api/tts?lang=${lang}&text=${encodeURIComponent(cleanTxt)}`);
      currentAudio = audio;

      const audioWithPitch = audio as HTMLAudioElement & {
        preservesPitch?: boolean;
        mozPreservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };

      audioWithPitch.preservesPitch = false;
      audioWithPitch.mozPreservesPitch = false;
      audioWithPitch.webkitPreservesPitch = false;
      audio.playbackRate = 1.14;

      attachAudioAnalyser(audio);

      audio.onended = () => {
        if (currentAudio === audio) currentAudio = null;
        end();
      };
      audio.onerror = () => {
        if (currentAudio === audio) currentAudio = null;
        if (!speakWithBrowserFemale(cleanTxt, id, end)) {
          idleSoon(Math.max(2500, cleanTxt.length * 75));
        }
      };
      audio.play().catch(() => {
        if (currentAudio === audio) currentAudio = null;
        if (!speakWithBrowserFemale(cleanTxt, id, end)) {
          idleSoon(Math.max(2500, cleanTxt.length * 75));
        }
      });
    }

    speakAlertFnRef.current = (msg: string) => {
      if (disposed || !cap) return;
      const id = ++turn;
      setState("talk");
      cap.textContent = msg;
      speak(msg, id);
    };

    function buildLiveJarvisContext(): string {
      const { playerState: curState, guildName: gName } = propsRef.current;
      const curSong = curState?.current ?? lastPlayedRef.current;
      const timerList = timersRef.current
        .map(tm => `${tm.label} (${formatCountdown((tm.endsAt - Date.now()) / 1000)})`)
        .join(", ");
      const noteList = notesRef.current.map((n, i) => `${i + 1}. ${n.text}`).join("; ");
      const learnedSummary = summarizeLearnedMemory(learnedRef.current, true);
      return [
        `Server: ${gName}`,
        `Weather: ${weatherRef.current}`,
        `Current Playing Song: ${curSong ? `${curSong.title} by ${curSong.artist}` : "None"}`,
        `Up Next in Queue: ${(curState?.upcoming?.length ?? 0) + localQueueRef.current.length} songs`,
        `Active Timers: ${timerList || "None"}`,
        `Saved Personal Notes: ${noteList || "None"}`,
        `Self-Learned User Profile: ${learnedSummary}`,
      ].join("\n");
    }

    function autoExtractFactFromChat(text: string) {
      const cleaned = text.trim();
      const factMatch = cleaned.match(
        /^(?:ฉัน|ผม|เรา)(?:เป็น|ทำงานเป็น|เรียนอยู่ที่|ชอบกิน|ไม่ชอบ|แพ้|เกิดวันที่)\s*(.+)$/iu,
      );
      if (factMatch?.[0] && factMatch[0].length < 80) {
        const cur = learnedRef.current;
        const facts = [...(cur.facts ?? [])];
        if (!facts.includes(cleaned)) {
          facts.unshift(cleaned);
          saveLearned({ ...cur, facts: facts.slice(0, 15) });
        }
      }
    }

    async function searchTracksWithFallback(query: string): Promise<Track[]> {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        if (res.ok) {
          const data = (await res.json()) as { tracks?: Track[] };
          if (data.tracks && data.tracks.length > 0) {
            return data.tracks;
          }
        }
      } catch {}

      try {
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=8`;
        const res = await fetch(itunesUrl);
        if (res.ok) {
          const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
          return (data.results ?? [])
            .filter(x => typeof x.previewUrl === "string")
            .map(x => ({
              id: String(x.trackId ?? Date.now()),
              title: String(x.trackName ?? "Untitled"),
              artist: String(x.artistName ?? "Unknown"),
              artwork:
                typeof x.artworkUrl100 === "string"
                  ? x.artworkUrl100.replace("100x100", "600x600")
                  : null,
              durationMs: 30000,
              streamUrl: String(x.previewUrl),
              requestedBy: "",
              source: "itunes-preview" as const,
            }));
        }
      } catch {}
      return [];
    }

    async function executeIntent(intent: AIActionIntent): Promise<string | null> {
      const {
        playerState: curState,
        musicMode: curMode,
        onCommand: cmd,
        onBrowserAction: browserAct,
        onNavigate: nav,
      } = propsRef.current;
      const callerTitle = learnedRef.current.userName || "บอส";

      if (intent.type === "learning") {
        const updated = applyLearningIntentToMemory(intent, learnedRef.current);
        saveLearned(updated);
        if (intent.action === "recall_memory") {
          return summarizeLearnedMemory(updated, true);
        }
        return intent.reply;
      }

      if (intent.type === "assistant") {
        if (intent.action === "now_playing") {
          const curSong = curState?.current ?? lastPlayedRef.current;
          if (!curSong) {
            return `ตอนนี้ยังไม่ได้เปิดเพลงอยู่ค่ะ${callerTitle} สามารถพูดว่า เปิดเพลง ตามด้วยชื่อเพลงได้เลยนะคะ`;
          }
          return `ตอนนี้กำลังเปิดเพลง ${curSong.title} ของศิลปิน ${curSong.artist} อยู่ค่ะ${callerTitle}`;
        }
        if (intent.action === "timer") {
          const newTimer: JarvisTimer = {
            id: `tm-${Date.now()}`,
            label: intent.label,
            endsAt: Date.now() + intent.seconds * 1000,
            totalSec: intent.seconds,
          };
          const next = [...timersRef.current, newTimer];
          timersRef.current = next;
          setTimers(next);
          return null;
        }
        if (intent.action === "clear_timers") {
          timersRef.current = [];
          setTimers([]);
          return null;
        }
        if (intent.action === "note_add") {
          const newNote: JarvisNote = {
            id: `nt-${Date.now()}`,
            text: intent.text,
            createdAt: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
          };
          saveNotes([newNote, ...notesRef.current].slice(0, 15));
          return null;
        }
        if (intent.action === "note_list") {
          const list = notesRef.current;
          if (!list.length) {
            return `ตอนนี้ยังไม่มีรายการบันทึกช่วยจำค้างอยู่ในฐานข้อมูลค่ะ${callerTitle}`;
          }
          const items = list
            .slice(0, 5)
            .map((n, idx) => `รายการที่ ${idx + 1} ${n.text}`)
            .join(", ");
          return `มีบันทึกช่วยจำทั้งหมด ${list.length} รายการค่ะ${callerTitle} ได้แก่ ${items} ค่ะ`;
        }
        if (intent.action === "note_clear") {
          saveNotes([]);
          return null;
        }
        if (intent.action === "briefing") {
          setDesktopTask({
            label: "📋 รายงานสรุปประจำวัน (Executive Briefing)",
            time: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
          });
          const curSong = curState?.current ?? lastPlayedRef.current;
          const songPart = curSong
            ? `กำลังเปิดเพลง ${curSong.title} อยู่ค่ะ`
            : "ระบบเครื่องเล่นเพลงพร้อมสแตนด์บายค่ะ";
          const notePart = notesRef.current.length
            ? `และมีบันทึกงานที่จดไว้ ${notesRef.current.length} รายการค่ะ`
            : "ไม่มีงานค้างในบันทึกค่ะ";
          return `${intent.reply} ${songPart} ${notePart}`;
        }
        if (intent.action === "system_check") {
          setDesktopTask({
            label: "🔍 ตรวจเช็กสภาพความพร้อมระบบ 100%",
            time: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
          });
          return intent.reply;
        }
        if (intent.action === "search_info") {
          const query = intent.query.trim();
          try {
            const wikiUrl = `https://th.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`;
            const res = await fetch(wikiUrl);
            if (res.ok) {
              const data = (await res.json()) as { extract?: string; title?: string };
              if (data.extract) {
                const shortExtract =
                  data.extract.split(/[.\n]/)[0]?.slice(0, 200) ?? data.extract.slice(0, 200);
                return `เรื่อง "${data.title ?? query}" ค่ะ${callerTitle}: ${shortExtract}`;
              }
            }
          } catch {}

          try {
            const enUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`;
            const res = await fetch(enUrl);
            if (res.ok) {
              const data = (await res.json()) as { extract?: string; title?: string };
              if (data.extract) {
                const shortExtract =
                  data.extract.split(/[.\n]/)[0]?.slice(0, 200) ?? data.extract.slice(0, 200);
                return `ข้อมูลเรื่อง "${data.title ?? query}" ค่ะ${callerTitle}: ${shortExtract}`;
              }
            }
          } catch {}

          return `เรื่อง "${query}" ยังไม่มีสรุปในฐานข้อมูลตอนนี้ค่ะ${callerTitle} อยากให้ช่วยวิเคราะห์ในมุมไหนบอกได้เลยนะคะ`;
        }
        if (intent.action === "analyze_performance") {
          try {
            const res = await fetch("/api/ai/brain");
            if (res.ok) {
              const data = (await res.json()) as { analytics?: { summaryText?: string } };
              if (data.analytics?.summaryText) return data.analytics.summaryText;
            }
          } catch {}
          return intent.reply;
        }
        if (intent.action === "navigate") {
          setTimeout(() => {
            nav?.(intent.targetTab);
          }, 900);
          return null;
        }
        if (intent.action === "tech_news") {
          setDesktopTask({
            label: "📰 สรุปข่าวเทคโนโลยีวันนี้",
            time: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
          });
          return null;
        }
        if (intent.action === "email_check") {
          setDesktopTask({
            label: intent.timeframe === "yesterday" ? "✉️ สรุปอีเมลเมื่อวาน" : "✉️ ตรวจสอบ Gmail วันนี้",
            time: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
          });
          return null;
        }
        if (intent.action === "daily_agenda") {
          setDesktopTask({
            label: "📋 ตรวจสอบสิ่งที่ต้องจัดการวันนี้",
            time: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
          });
          return null;
        }
        return null;
      }

      if (intent.type === "desktop") {
        const label =
          intent.action === "open_url"
            ? `🌐 เปิด ${intent.targetName}`
            : intent.action === "open_vscode"
              ? `💻 เปิด VS Code (${intent.projectLabel})`
              : `⚡ เปิด ${intent.appName}`;
        setDesktopTask({
          label,
          time: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false }),
        });
        return null;
      }

      if (intent.type === "discord") {
        if (intent.action === "join_channel" || intent.action === "switch_channel") {
          const curGuildId = propsRef.current.guildId;
          const chName = intent.channelName;
          if (curGuildId && chName) {
            fetch(`/api/guilds/${curGuildId}/channels`)
              .then(res => res.json())
              .then(data => {
                const vcs = data.voiceChannels as Array<{ id: string; name: string }> | undefined;
                if (vcs && vcs.length > 0) {
                  const cleanName = chName.toLowerCase().trim();
                  const match =
                    vcs.find(c => c.name.toLowerCase() === cleanName) ??
                    vcs.find(c => c.name.toLowerCase().includes(cleanName) || cleanName.includes(c.name.toLowerCase()));
                  if (match) {
                    propsRef.current.onCommand?.("join_channel", undefined, undefined, match.id);
                    speakAlertFnRef.current?.(`นำบอทเข้าห้องเสียง ${match.name} เรียบร้อยแล้วค่ะบอส`);
                  } else {
                    speakAlertFnRef.current?.(`ไม่พบห้องเสียง ${chName} ในเซิร์ฟเวอร์นี้ค่ะบอส`);
                  }
                }
              })
              .catch(() => {});
          }
          return null;
        }
        if (intent.action === "leave_channel") {
          propsRef.current.onCommand?.("leave_channel");
          speakAlertFnRef.current?.("นำบอทออกจากห้องเสียงเรียบร้อยแล้วค่ะบอส");
          return null;
        }
        if (intent.action === "list_channels") {
          const curGuildId = propsRef.current.guildId;
          if (curGuildId) {
            fetch(`/api/guilds/${curGuildId}/channels`)
              .then(res => res.json())
              .then(data => {
                const vcs = (data.voiceChannels as Array<{ id: string; name: string }> | undefined) ?? [];
                if (vcs.length > 0) {
                  const names = vcs.map(c => c.name).join(", ");
                  speakAlertFnRef.current?.(`ห้องเสียงในเซิร์ฟเวอร์นี้มี ${names} ค่ะบอส`);
                } else {
                  speakAlertFnRef.current?.("ไม่พบห้องเสียงในเซิร์ฟเวอร์นี้ค่ะบอส");
                }
              })
              .catch(() => {});
          }
          return null;
        }
        if (intent.action === "switch_guild" && intent.guildName) {
          const gList = propsRef.current.guilds ?? [];
          const cleanGName = intent.guildName.toLowerCase().trim();
          const matchedG =
            gList.find(g => g.name.toLowerCase() === cleanGName) ??
            gList.find(g => g.name.toLowerCase().includes(cleanGName) || cleanGName.includes(g.name.toLowerCase()));
          if (matchedG && propsRef.current.onSelectGuild) {
            propsRef.current.onSelectGuild(matchedG.id);
            speakAlertFnRef.current?.(`สลับไปยังเซิร์ฟเวอร์ ${matchedG.name} เรียบร้อยแล้วค่ะบอส`);
          } else {
            speakAlertFnRef.current?.(`ไม่พบเซิร์ฟเวอร์ ${intent.guildName} ที่คุณเข้าร่วมค่ะบอส`);
          }
          return null;
        }
        return null;
      }

      if (intent.type === "avatar") {
        if (intent.mode === "humanoid") {
          pinnedHuman = true;
          if (mode !== "human") {
            mode = "human";
            swirl = 1;
            setCls();
          }
        } else if (intent.mode === "orb") {
          pinnedHuman = false;
          if (state !== "talk" && mode !== "core") {
            mode = "core";
            swirl = 1;
            setCls();
          }
        }
        if (intent.headPose === "right") {
          poseYawTarget = 24;
          setTimeout(() => {
            if (poseYawTarget === 24) poseYawTarget = 0;
          }, 3600);
        } else if (intent.headPose === "left") {
          poseYawTarget = -24;
          setTimeout(() => {
            if (poseYawTarget === -24) poseYawTarget = 0;
          }, 3600);
        } else if (intent.headPose === "nod") {
          poseNodTarget = 14;
          setTimeout(() => {
            poseNodTarget = -4;
            setTimeout(() => {
              poseNodTarget = 0;
            }, 450);
          }, 400);
        } else if (intent.headPose === "center") {
          poseYawTarget = 0;
          poseNodTarget = 0;
        }
        return null;
      }

      if (intent.type === "music") {
        const targetMode = intent.target ?? curMode;
        if (intent.action === "play") {
          const tracks = await searchTracksWithFallback(intent.query);
          const track = tracks[0];
          if (track) {
            localQueueRef.current = tracks.slice(1);
            setLastPlayedTrack(track);
            setIsLocalPaused(false);
            recordTrackLearned(track, intent.query);

            if (targetMode === "browser" && browserAct) {
              browserAct({ action: "play", track, timestamp: Date.now() });
            } else {
              if (cmd) cmd("play", track);
              if (browserAct && intent.target !== "discord") {
                browserAct({ action: "play", track, timestamp: Date.now() });
              }
            }
            if (intent.learnedReason) {
              return `ได้เลยค่ะ${callerTitle} จาก${intent.learnedReason} กำลังเปิดเพลง ${track.title} ของ ${track.artist} ให้ค่ะ`;
            }
            return `จัดให้เลยค่ะ${callerTitle} กำลังเปิดเพลง ${track.title} ของ ${track.artist} ให้ค่ะ`;
          }
          return `ขออภัยค่ะ${callerTitle} ค้นหาเพลง "${intent.query}" ไม่พบ ลองบอกชื่อเพลงหรือศิลปินใหม่อีกครั้งนะคะ`;
        }

        if (intent.action === "stop") {
          setIsLocalPaused(true);
        } else if (intent.action === "pause") {
          setIsLocalPaused(true);
        } else if (intent.action === "resume") {
          setIsLocalPaused(false);
        } else if (intent.action === "skip" && localQueueRef.current.length > 0) {
          const nextTrack = localQueueRef.current.shift()!;
          setLastPlayedTrack(nextTrack);
          setIsLocalPaused(false);
          if (browserAct && intent.target !== "discord") {
            browserAct({ action: "play", track: nextTrack, timestamp: Date.now() });
          }
          if (cmd && intent.target !== "browser") {
            cmd("play", nextTrack);
          }
          return `ข้ามมาเปิดเพลง ${nextTrack.title} ของ ${nextTrack.artist} ให้แล้วค่ะ${callerTitle}`;
        }

        if (intent.action === "volume") {
          const baseVol = curState?.volume ?? localVolRef.current;
          const computedVol =
            typeof intent.delta === "number"
              ? Math.min(100, Math.max(0, baseVol + intent.delta))
              : intent.value;
          localVolRef.current = computedVol;
          if (browserAct && intent.target !== "discord") {
            browserAct({ action: "volume", value: computedVol, timestamp: Date.now() });
          }
          if (cmd && intent.target !== "browser") {
            cmd("volume", undefined, computedVol);
          }
          return `ปรับระดับเสียงเป็น ${computedVol} เปอร์เซ็นต์แล้วค่ะ${callerTitle}`;
        }

        if (
          (targetMode === "browser" || !intent.target) &&
          browserAct &&
          ["pause", "resume", "stop", "skip"].includes(intent.action)
        ) {
          browserAct({
            action: intent.action as "pause" | "resume" | "stop" | "skip",
            timestamp: Date.now(),
          });
        }
        if ((targetMode === "discord" || !intent.target) && cmd) {
          const val =
            intent.action === "loop"
              ? curState?.loop === "off"
                ? "song"
                : curState?.loop === "song"
                  ? "queue"
                  : "off"
              : undefined;
          cmd(intent.action, undefined, val);
        }
      }
      return null;
    }

    async function send(rawQ?: string) {
      const q = (rawQ ?? "").trim();
      if (!q || busy || !inp || !me || !cap) return;
      stopCurrentSpeech();
      if (listening && recognition) {
        try {
          recognition.abort();
        } catch {}
        listening = false;
        mic?.classList.remove("on");
      }
      inp.value = "";
      me.textContent = q;
      cap.textContent = "";
      busy = true;
      const id = ++turn;
      intro = false;
      setState("think");

      try {
        const reqStart = Date.now();
        autoExtractFactFromChat(q);
        let replyText = "";
        let resolvedIntent: AIActionIntent | null = parseAICommand(q, learnedRef.current);
        const liveContext = buildLiveJarvisContext();

        if (resolvedIntent) {
          const overrideReply = await executeIntent(resolvedIntent);
          if (overrideReply) {
            replyText = overrideReply;
            fetch("/api/ai/brain", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                log: {
                  query: q,
                  response: overrideReply,
                  intentType: `${resolvedIntent.type}:${"action" in resolvedIntent ? resolvedIntent.action : "avatar"}`,
                  source: "client_instant",
                  latencyMs: Math.max(1, Date.now() - reqStart),
                },
              }),
            }).catch(() => {});
          }
        }

        if (!replyText) {
          try {
            const aiRes = await fetch("/api/ai/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                question: q,
                context: liveContext,
                history: hist.slice(-10),
                memory: learnedRef.current,
              }),
            });
            if (aiRes.ok) {
              const data = (await aiRes.json()) as {
                answer?: string;
                intent?: AIActionIntent | null;
              };
              if (data.intent && !resolvedIntent) {
                resolvedIntent = data.intent;
                const override = await executeIntent(resolvedIntent);
                if (override) replyText = override;
              }
              if (!replyText) replyText = (data.answer ?? "").trim();
            }
          } catch {}
        }

        if (!replyText) {
          replyText = "รับทราบค่ะบอส เรียบร้อยแล้วค่ะ";
        }

        if (disposed || id !== turn) return;
        hist.push({ role: "user", content: q }, { role: "assistant", content: replyText });
        if (state !== "talk") setState("talk");
        cap.textContent = replyText;
        speak(replyText, id);
      } catch {
        if (disposed || id !== turn) return;
        const msg = "ระบบสื่อสารขัดข้องชั่วคราว ลองพูดใหม่อีกครั้งนะคะบอส";
        cap.textContent = msg;
        setState("talk");
        idleSoon(2500);
      } finally {
        busy = false;
      }
    }

    sendFnRef.current = send;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.isComposing) void send(inp.value);
    };
    inp.addEventListener("keydown", onKeyDown);
    go.onclick = () => void send(inp.value);
    sndBtn.onclick = e => {
      snd = !snd;
      (e.currentTarget as HTMLButtonElement).setAttribute("aria-pressed", String(snd));
      if (!snd) {
        stopCurrentSpeech();
      }
    };
    if (liveBtn) {
      liveBtn.onclick = () => {
        liveMode = !liveMode;
        liveBtn.setAttribute("aria-pressed", String(liveMode));
        liveBtn.textContent = liveMode ? "คุยสด: เปิด" : "คุยสด: ปิด";
        if (liveMode) {
          if (!busy && state !== "talk" && !listening) startListening();
        } else if (listening && recognition) {
          try {
            recognition.abort();
          } catch {}
          listening = false;
          mic?.classList.remove("on");
          if (state === "listen") setState("idle");
        }
      };
    }
    if (st) {
      st.onclick = () => {
        pinnedHuman = !pinnedHuman;
        const nextMode: "core" | "human" = state === "talk" || pinnedHuman ? "human" : "core";
        if (nextMode !== mode) {
          mode = nextMode;
          swirl = 1;
          setCls();
        }
      };
    }

    /* ---------- Web Speech API continuous auto-conversation ---------- */
    type SpeechResult = {
      results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }>;
    };
    type Recognition = {
      lang: string;
      continuous?: boolean;
      interimResults: boolean;
      onresult: ((event: SpeechResult) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };
    const browserWin = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const SpeechEngine = browserWin.SpeechRecognition ?? browserWin.webkitSpeechRecognition;
    let recognition: Recognition | null = null;
    let speechSilenceTimer: ReturnType<typeof setTimeout> | null = null;

    function clearSpeechSilenceTimer() {
      if (speechSilenceTimer) {
        clearTimeout(speechSilenceTimer);
        speechSilenceTimer = null;
      }
    }

    function startListening() {
      if (!SpeechEngine || disposed || listening || busy) return;
      stopCurrentSpeech();
      clearSpeechSilenceTimer();
      acc = "";
      recognition = new SpeechEngine();
      recognition.lang = "th-TH";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = event => {
        let finalTranscript = "";
        let interimTranscript = "";
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript?.trim() ?? "";
          if (!text) continue;
          if (item?.isFinal) {
            finalTranscript = (finalTranscript + " " + text).trim();
          } else {
            interimTranscript = (interimTranscript + " " + text).trim();
          }
        }
        const combined = (finalTranscript + " " + interimTranscript).trim();
        if (!combined) return;
        acc = combined;
        if (inp) inp.value = combined;
        if (me) me.textContent = `🎙️ "${combined}"`;

        clearSpeechSilenceTimer();
        const waitMs = finalTranscript ? 380 : 900;
        speechSilenceTimer = setTimeout(() => {
          if (listening && recognition && acc.trim()) {
            try {
              recognition.stop();
            } catch {}
          }
        }, waitMs);
      };
      recognition.onerror = () => {
        clearSpeechSilenceTimer();
        listening = false;
        mic?.classList.remove("on");
        if (state === "listen") setState("idle");
      };
      recognition.onend = () => {
        clearSpeechSilenceTimer();
        listening = false;
        mic?.classList.remove("on");
        if (state === "listen") setState("idle");
        const finalQuery = (acc || (inp ? inp.value : "")).trim();
        acc = "";
        if (finalQuery) {
          void send(finalQuery);
        } else if (liveMode && !busy && state === "idle" && !disposed) {
          setTimeout(() => {
            if (liveMode && !busy && state === "idle" && !listening && !disposed) {
              startListening();
            }
          }, 120);
        }
      };
      try {
        recognition.start();
        listening = true;
        mic?.classList.add("on");
        setState("listen");
      } catch {
        listening = false;
        mic?.classList.remove("on");
      }
    }

    if (SpeechEngine) {
      mic.hidden = false;
      mic.onclick = () => {
        if (listening && recognition) {
          liveMode = false;
          if (liveBtn) {
            liveBtn.setAttribute("aria-pressed", "false");
            liveBtn.textContent = "คุยสด: ปิด";
          }
          recognition.stop();
          return;
        }
        liveMode = true;
        if (liveBtn) {
          liveBtn.setAttribute("aria-pressed", "true");
          liveBtn.textContent = "คุยสด: เปิด";
        }
        startListening();
      };
    } else {
      mic.hidden = true;
    }

    cv.onclick = () => {
      // Barge-in: if Jarvis is talking, immediately silence Jarvis and listen to user
      if (state === "talk" || currentAudio) {
        stopCurrentSpeech();
        setState("idle");
        if (SpeechEngine && !mic.hidden) {
          liveMode = true;
          if (liveBtn) {
            liveBtn.setAttribute("aria-pressed", "true");
            liveBtn.textContent = "คุยสด: เปิด";
          }
          startListening();
        }
        return;
      }
      if (SpeechEngine && !mic.hidden) {
        if (!listening) {
          liveMode = true;
          if (liveBtn) {
            liveBtn.setAttribute("aria-pressed", "true");
            liveBtn.textContent = "คุยสด: เปิด";
          }
          startListening();
        } else {
          inp.focus();
        }
      } else {
        inp.focus();
      }
    };

    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && document.activeElement !== inp && !e.repeat) {
        e.preventDefault();
        if (state === "talk" || currentAudio) {
          stopCurrentSpeech();
          setState("idle");
          if (SpeechEngine && !mic.hidden) startListening();
        } else if (SpeechEngine && !mic.hidden) {
          if (!listening) startListening();
          else if (recognition) recognition.stop();
        }
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);

    function tick() {
      if (!clk || !dt) return;
      const d = new Date();
      clk.textContent = d.toLocaleTimeString("th-TH", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      dt.textContent = d.toLocaleDateString("th-TH", {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
    }
    tick();
    const clkTimer = setInterval(tick, 10000);

    /* ---------- intro: orb → humanoid + auto-listen ---------- */
    const hello = "สวัสดีค่ะบอส เน็กซ่าพร้อมคุยและจัดการทุกอย่างให้แล้วค่ะ พูดได้เลยนะคะ";
    stt.textContent = "กำลังเริ่มต้น";
    const t1 = setTimeout(
      () => {
        if (disposed || !intro) return;
        const id = ++turn;
        setState("talk");
        cap.textContent = hello;
        speak(hello, id);
      },
      RM ? 200 : 1200,
    );
    const t2 = setTimeout(
      () => {
        if (disposed || !intro) return;
        intro = false;
        if (state === "talk" && !currentAudio) {
          setState("idle");
          resumeListeningIfLive();
        }
      },
      RM ? 2500 : 5800,
    );

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearInterval(clkTimer);
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", size);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("keydown", onGlobalKeyDown);
      inp.removeEventListener("keydown", onKeyDown);
      try {
        recognition?.abort();
      } catch {}
      stopCurrentSpeech();
    };
  }, []);

  const activeTrack = playerState?.current ?? lastPlayedTrack;

  return (
    <div className="nova-ai-root">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link
        href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500&display=swap"
        rel="stylesheet"
      />
      <style>{`
        .nova-ai-root {
          --bg: #02030f;
          --ink: #e9eeff;
          --dim: #8d9bff;
          --blue: #2b3bff;
          --line: rgba(140, 160, 255, .3);
          color-scheme: dark;
          box-sizing: border-box;
          position: fixed;
          inset: 0;
          width: 100%;
          height: 100%;
          z-index: 9999;
          background: var(--bg);
          color: var(--ink);
          font-family: Prompt, "Noto Sans Thai", system-ui, sans-serif;
          overflow: hidden;
        }
        .nova-ai-root canvas {
          position: fixed;
          inset: 0;
          width: 100%;
          height: 100%;
          display: block;
        }
        .nova-ai-root #clk {
          font-weight: 300;
          font-size: clamp(30px, 5vw, 44px);
          line-height: 1;
          color: var(--ink);
          text-shadow: 0 0 16px rgba(80, 100, 255, .9);
          font-variant-numeric: tabular-nums;
        }
        .nova-ai-root #dt {
          margin-top: 6px;
          font-size: 13px;
        }
        .nova-ai-root #jarvis-sub {
          margin-top: 4px;
          font-size: 11px;
          letter-spacing: 1.2px;
          color: rgba(175, 195, 255, .75);
        }
        .nova-ai-root #top {
          position: fixed;
          left: 0;
          right: 0;
          top: 0;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          padding: calc(16px + env(safe-area-inset-top, 0px)) 20px 0;
          font-size: 14px;
          color: var(--dim);
          pointer-events: none;
          z-index: 3;
        }
        .nova-ai-root #top button {
          pointer-events: auto;
        }
        .nova-ai-root #st {
          position: fixed;
          left: 50%;
          transform: translateX(-50%);
          top: calc(16px + env(safe-area-inset-top, 0px));
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 16px;
          border: 1px solid var(--line);
          border-radius: 999px;
          background: rgba(8, 10, 40, .5);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          font-size: 13px;
          white-space: nowrap;
          pointer-events: auto;
          cursor: pointer;
        }
        .nova-ai-root #st i {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #6f82ff;
          box-shadow: 0 0 12px #5b6dff;
        }
        .nova-ai-root #jarvis-panel {
          position: fixed;
          left: 20px;
          top: 116px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          width: min(260px, 42vw);
          z-index: 3;
          pointer-events: none;
        }
        .nova-ai-root .j-card {
          pointer-events: auto;
          padding: 10px 14px;
          border-radius: 14px;
          border: 1px solid rgba(140, 160, 255, .25);
          background: rgba(8, 10, 40, .48);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          font-size: 12px;
          color: var(--ink);
        }
        .nova-ai-root .j-kicker {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 10px;
          letter-spacing: 1.4px;
          color: var(--dim);
          margin-bottom: 6px;
          text-transform: uppercase;
        }
        .nova-ai-root .j-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          padding: 3px 0;
          font-size: 12px;
        }
        .nova-ai-root .j-row strong {
          font-weight: 500;
          color: #fff;
          font-variant-numeric: tabular-nums;
        }
        .nova-ai-root .j-del {
          background: none;
          border: 0;
          color: var(--dim);
          cursor: pointer;
          padding: 0 4px;
          font-size: 13px;
        }
        .nova-ai-root #dock {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          padding: 0 16px calc(18px + env(safe-area-inset-bottom, 0px));
          z-index: 3;
        }
        .nova-ai-root #me {
          text-align: center;
          font-size: 14px;
          color: var(--dim);
          min-height: 1.5em;
          margin-bottom: 4px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .nova-ai-root #cap {
          text-align: center;
          max-width: min(680px, 92vw);
          min-height: 2.8em;
          margin: 0 auto 10px;
          font-weight: 300;
          font-size: clamp(17px, 2.4vw, 22px);
          line-height: 1.55;
          text-shadow: 0 0 18px rgba(70, 90, 255, .9), 0 1px 8px #000;
        }
        .nova-ai-root #jarvis-chips {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 6px;
          max-width: 620px;
          margin: 0 auto 10px;
        }
        .nova-ai-root .j-chip {
          border: 1px solid rgba(140, 160, 255, .26);
          background: rgba(12, 16, 58, .5);
          color: #ced8ff;
          border-radius: 999px;
          padding: 4px 12px;
          font: 400 12px Prompt, "Noto Sans Thai", system-ui, sans-serif;
          cursor: pointer;
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          transition: background .15s, border-color .15s;
        }
        .nova-ai-root .j-chip:hover {
          background: rgba(55, 72, 255, .38);
          border-color: #9fb0ff;
          color: #fff;
        }
        .nova-ai-root .bar {
          display: flex;
          gap: 8px;
          align-items: center;
          margin: 0 auto;
          max-width: 560px;
          border: 1px solid var(--line);
          border-radius: 999px;
          padding: 6px 6px 6px 20px;
          background: rgba(8, 10, 40, .55);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
        }
        .nova-ai-root .bar:focus-within {
          border-color: #9fb0ff;
        }
        .nova-ai-root input {
          flex: 1;
          min-width: 0;
          background: none;
          border: 0;
          color: var(--ink);
          font: 400 16px Prompt, system-ui, sans-serif;
          outline: 0;
        }
        .nova-ai-root input::placeholder {
          color: #6f7bd0;
        }
        .nova-ai-root .ic {
          width: 42px;
          height: 42px;
          flex: none;
          border-radius: 50%;
          border: 1px solid var(--line);
          background: rgba(40, 55, 255, .22);
          color: var(--ink);
          cursor: pointer;
          display: grid;
          place-items: center;
          padding: 0;
        }
        .nova-ai-root .ic:hover {
          background: rgba(60, 75, 255, .4);
        }
        .nova-ai-root .ic:focus-visible {
          outline: 2px solid #9fb0ff;
          outline-offset: 2px;
        }
        .nova-ai-root .ic.on {
          background: var(--blue);
          box-shadow: 0 0 28px #3b4bff, 0 0 50px rgba(59, 75, 255, 0.55);
          animation: pulse-mic 1.6s infinite ease-in-out;
        }
        @keyframes pulse-mic {
          0% { transform: scale(1); box-shadow: 0 0 16px #3b4bff; }
          50% { transform: scale(1.08); box-shadow: 0 0 32px #6f82ff, 0 0 48px rgba(80, 100, 255, .6); }
          100% { transform: scale(1); box-shadow: 0 0 16px #3b4bff; }
        }
        .nova-ai-root #st[data-state="listen"] {
          border-color: #6f82ff;
          background: rgba(16, 24, 75, .7);
          box-shadow: 0 0 20px rgba(70, 90, 255, .4);
        }
        .nova-ai-root #st[data-state="listen"] i {
          background: #4ef4ff;
          box-shadow: 0 0 14px #4ef4ff, 0 0 24px #3b4bff;
          animation: pulse-dot 1.2s infinite ease-in-out;
        }
        @keyframes pulse-dot {
          0% { transform: scale(0.9); opacity: 0.7; }
          50% { transform: scale(1.3); opacity: 1; }
          100% { transform: scale(0.9); opacity: 0.7; }
        }
        .nova-ai-root #snd,
        .nova-ai-root #back {
          width: 36px;
          height: 36px;
        }
        .nova-ai-root #vc,
        .nova-ai-root #live {
          height: 36px;
          padding: 0 13px;
          border-radius: 999px;
          border: 1px solid var(--line);
          background: rgba(40, 55, 255, .22);
          color: var(--ink);
          font: 400 12px Prompt, "Noto Sans Thai", system-ui, sans-serif;
          cursor: pointer;
          white-space: nowrap;
        }
        .nova-ai-root #vc:hover,
        .nova-ai-root #live:hover {
          background: rgba(60, 75, 255, .4);
        }
        .nova-ai-root #live[aria-pressed="true"] {
          background: var(--blue);
          box-shadow: 0 0 20px rgba(59, 75, 255, .75);
        }
        .nova-ai-root #snd[aria-pressed="false"] {
          opacity: .5;
        }
        .nova-ai-root .ic svg {
          width: 19px;
          height: 19px;
          fill: none;
          stroke: currentColor;
          stroke-width: 1.8;
          stroke-linecap: round;
          stroke-linejoin: round;
        }
        .nova-ai-root [hidden] {
          display: none !important;
        }
        @media (max-width: 700px) {
          .nova-ai-root #jarvis-panel {
            display: none;
          }
        }
      `}</style>

      <canvas id="c" ref={cvRef} aria-hidden="true" />
      <div id="top">
        <div id="hud">
          <div id="clk" ref={clkRef}>
            --:--
          </div>
          <div id="dt" ref={dtRef} />
          <div id="jarvis-sub">{weatherBadge}</div>
        </div>
        <div id="st" ref={stRef} title="คลิกเพื่อสลับร่าง Humanoid / Core">
          <i />
          <span id="stt" ref={sttRef}>
            กำลังเริ่มต้น
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {onExit && (
            <button
              type="button"
              className="ic"
              id="back"
              onClick={onExit}
              aria-label="กลับสู่หน้า Workspace"
              title="กลับสู่หน้า Workspace"
            >
              <svg viewBox="0 0 24 24">
                <path d="M19 12H5M11 18l-6-6 6-6" />
              </svg>
            </button>
          )}
          <button
            type="button"
            id="live"
            ref={liveRef}
            aria-pressed="true"
            title="เปิด/ปิดโหมดคุยสดด้วยเสียงอัตโนมัติ"
          >
            คุยสด: เปิด
          </button>
          <button
            type="button"
            className="ic"
            id="snd"
            ref={sndRef}
            aria-pressed="true"
            aria-label="เปิดหรือปิดเสียงพูด"
          >
            <svg viewBox="0 0 24 24">
              <path d="M4 9v6h4l5 4V5L8 9H4z" />
              <path d="M16.5 8.5a5 5 0 0 1 0 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* NEXA Personal Assistant Tactical Side HUD */}
      <aside id="jarvis-panel" aria-label="NEXA Personal Assistant HUD">
        {desktopTask && (
          <div className="j-card">
            <div className="j-kicker">
              <span>PC AGENT · EXECUTED</span>
              <span>{desktopTask.time}</span>
            </div>
            <div className="j-row">
              <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {desktopTask.label}
              </strong>
              <button
                type="button"
                className="j-del"
                onClick={() => setDesktopTask(null)}
                title="ซ่อนสถานะ"
              >
                ×
              </button>
            </div>
          </div>
        )}
        {activeTrack && (
          <div className="j-card">
            <div className="j-kicker">
              <span>NOW PLAYING</span>
              <span>{playerState?.paused || isLocalPaused ? "PAUSED" : "LIVE"}</span>
            </div>
            <div className="j-row">
              <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <strong>{activeTrack.title}</strong>
                <div style={{ fontSize: 11, color: "var(--dim)" }}>{activeTrack.artist}</div>
              </div>
              <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <button
                  type="button"
                  className="j-del"
                  onClick={() =>
                    void sendFnRef.current?.(playerState?.paused || isLocalPaused ? "เล่นต่อ" : "หยุดเพลง")
                  }
                  title={playerState?.paused || isLocalPaused ? "เล่นต่อ" : "หยุดเพลงชั่วคราว"}
                >
                  {playerState?.paused || isLocalPaused ? "▶" : "⏸"}
                </button>
                <button
                  type="button"
                  className="j-del"
                  onClick={() => void sendFnRef.current?.("ข้ามเพลง")}
                  title="ข้ามเพลง"
                >
                  ⏭
                </button>
                <button
                  type="button"
                  className="j-del"
                  onClick={() => void sendFnRef.current?.("ปิดเพลง")}
                  title="ปิดเพลง"
                >
                  ⏹
                </button>
              </div>
            </div>
          </div>
        )}

        {(Boolean(learnedMemory.userName) ||
          (learnedMemory.favoriteTracks?.length ?? 0) > 0 ||
          (learnedMemory.favoriteGenres?.length ?? 0) > 0 ||
          (learnedMemory.customTriggers?.length ?? 0) > 0) && (
          <div className="j-card">
            <div className="j-kicker">
              <span>AI SELF-LEARNING</span>
              {isOwner && (
                <button
                  type="button"
                  className="j-del"
                  onClick={() => void sendFnRef.current?.("ลืมที่สอนทั้งหมด")}
                  title="ล้างความจำที่เรียนรู้ (เฉพาะบอส)"
                >
                  ล้าง
                </button>
              )}
            </div>
            {learnedMemory.userName && (
              <div className="j-row">
                <span style={{ color: "var(--dim)" }}>ชื่อผู้ใช้:</span>
                <strong>{learnedMemory.userName}</strong>
              </div>
            )}
            {(learnedMemory.favoriteGenres?.length ?? 0) > 0 && (
              <div className="j-row">
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  ♥ แนวที่ชอบ: {learnedMemory.favoriteGenres?.slice(0, 2).join(", ")}
                </span>
              </div>
            )}
            {(learnedMemory.favoriteTracks ?? []).slice(0, 3).map((t, idx) => (
              <div key={`${t.query}-${idx}`} className="j-row">
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                  }}
                  onClick={() => void sendFnRef.current?.(`เปิดเพลง ${t.title ?? t.query}`)}
                  title="คลิกเพื่อสั่งเปิดเพลงโปรดนี้ทันที"
                >
                  🎵 {t.title ?? t.query}
                </span>
                <strong style={{ fontSize: 11, color: "var(--dim)" }}>×{t.count}</strong>
              </div>
            ))}
            {(learnedMemory.customTriggers ?? []).slice(0, 2).map((tr, idx) => (
              <div key={`${tr.trigger}-${idx}`} className="j-row">
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                  }}
                  onClick={() => void sendFnRef.current?.(tr.trigger)}
                  title="คลิกเพื่อเรียกคำสั่งลัดที่สอนไว้"
                >
                  ⚡ &ldquo;{tr.trigger}&rdquo;
                </span>
              </div>
            ))}
          </div>
        )}

        {timers.length > 0 && (
          <div className="j-card">
            <div className="j-kicker">
              <span>TIMERS ({timers.length})</span>
              <button
                type="button"
                className="j-del"
                onClick={() => {
                  timersRef.current = [];
                  setTimers([]);
                }}
              >
                ล้าง
              </button>
            </div>
            {timers.map(tm => (
              <div key={tm.id} className="j-row">
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {tm.label}
                </span>
                <strong>{formatCountdown((tm.endsAt - nowTick) / 1000)}</strong>
              </div>
            ))}
          </div>
        )}

        {notes.length > 0 && (
          <div className="j-card">
            <div className="j-kicker">
              <span>MEMORY NOTES ({notes.length})</span>
              <button type="button" className="j-del" onClick={() => saveNotes([])}>
                ล้าง
              </button>
            </div>
            {notes.slice(0, 4).map(n => (
              <div key={n.id} className="j-row">
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  • {n.text}
                </span>
                <button
                  type="button"
                  className="j-del"
                  onClick={() => saveNotes(notes.filter(item => item.id !== n.id))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>

      <div id="dock">
        <div id="me" ref={meRef} />
        <div id="cap" ref={capRef} aria-live="polite" />

        <div className="bar">
          <input
            id="in"
            ref={inpRef}
            type="text"
            autoComplete="off"
            placeholder="พูดคุยกับ NEXA ได้เลยค่ะบอส เช่น เปิด Google, เปิด Gmail, เปิด VS Code, สรุปข่าวเทคโนโลยี, เปิดเพลง..."
            aria-label="ข้อความถึง NEXA"
          />
          <button
            type="button"
            className="ic"
            id="mic"
            ref={micRef}
            aria-label="พูดกับ NEXA"
          >
            <svg viewBox="0 0 24 24">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
          <button
            type="button"
            className="ic"
            id="go"
            ref={goRef}
            aria-label="ส่งข้อความ"
          >
            <svg viewBox="0 0 24 24">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
