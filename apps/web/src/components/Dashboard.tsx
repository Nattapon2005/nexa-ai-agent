"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import { adminNav, workspaceNav, type Guild } from "./navigation";
import Sidebar from "./Sidebar";
import WorkspaceNavbar from "./WorkspaceNavbar";
import WorkspaceViews from "./WorkspaceViews";
import BottomPlayer from "./BottomPlayer";
import { PlayerProvider } from "@/context/PlayerContext";
import { spotifyEmbedFromUrl } from "@/lib/spotify-embed";
import { emptyState, type LoopMode, type PlayerState, type Track } from "@nexa/shared";
import { type BrowserPlayerAction } from "./PersonalPlayer";

type WirePlayerState = Partial<PlayerState> & {
  serverNow?: number;
  positionMs?: number;
  stateSeq?: number;
};

function normalizePlayerState(
  guildId: string,
  raw: WirePlayerState | null | undefined,
  prev?: PlayerState | null,
): PlayerState | null {
  if (!raw) return null;
  const localNow = Date.now();
  let startedAt = raw.startedAt ?? null;
  let pausedAt = raw.pausedAt ?? null;

  if (typeof raw.positionMs === "number" && Number.isFinite(raw.positionMs) && raw.startedAt != null) {
    startedAt = localNow - Math.max(0, raw.positionMs);
    pausedAt = raw.paused ? localNow : null;
  } else if (typeof raw.serverNow === "number" && Number.isFinite(raw.serverNow)) {
    const skew = localNow - raw.serverNow;
    if (startedAt != null) startedAt += skew;
    if (pausedAt != null) pausedAt += skew;
  }

  // Anti-jitter monotonic lock: prevent minor SSE/HTTP latency variance from jumping the timer backwards or forwards!
  if (
    prev?.current &&
    raw.current &&
    prev.current.id === raw.current.id &&
    !prev.paused &&
    !raw.paused &&
    prev.startedAt != null &&
    startedAt != null
  ) {
    const prevElapsed = Math.max(0, localNow - prev.startedAt);
    const nextElapsed = Math.max(0, localNow - startedAt);
    const diff = nextElapsed - prevElapsed;
    // Ignore backward jitter up to 1.5s (unless track genuinely restarted near 0:00) and small forward jitter < 0.8s
    if (nextElapsed >= 2500 && diff < 0 && diff > -1500) {
      startedAt = prev.startedAt;
    } else if (diff > 0 && diff < 800) {
      startedAt = Math.round(prev.startedAt * 0.7 + startedAt * 0.3);
    }
  }

  return {
    ...emptyState(guildId),
    ...raw,
    startedAt,
    pausedAt,
    upcoming: Array.isArray(raw.upcoming) ? raw.upcoming : [],
    previous: Array.isArray(raw.previous) ? raw.previous : [],
  };
}

function applyOptimisticState(
  prev: PlayerState | null,
  guildId: string,
  action: string,
  track?: Track,
  value?: number | string,
): PlayerState {
  const base: PlayerState = prev ? {
    ...prev,
    upcoming: [...(prev.upcoming ?? [])],
    previous: [...(prev.previous ?? [])],
  } : emptyState(guildId);
  const ts = Date.now();

  switch (action) {
    case "play": {
      if (!track) return base;
      if (value === "queue" && base.current) {
        base.upcoming.push(track);
      } else {
        if (base.current && base.current.id !== track.id) {
          base.previous.unshift(base.current);
          if (base.previous.length > 30) base.previous.length = 30;
        }
        base.current = track;
        // Wait for Discord AudioPlayerStatus.Playing before ticking the timer so web & Discord audio stay 100% synced!
        base.startedAt = null;
        base.paused = false;
        base.pausedAt = null;
      }
      return base;
    }
    case "pause": {
      if (base.current && !base.paused) {
        base.paused = true;
        base.pausedAt = ts;
      }
      return base;
    }
    case "resume": {
      if (!base.current) {
        const last = base.previous.shift();
        if (last) {
          base.current = last;
          base.startedAt = ts;
          base.paused = false;
          base.pausedAt = null;
        }
        return base;
      }
      if (base.paused) {
        if (base.startedAt != null && base.pausedAt != null) {
          base.startedAt += ts - base.pausedAt;
        } else {
          base.startedAt = ts;
        }
        base.paused = false;
        base.pausedAt = null;
      }
      return base;
    }
    case "stop": {
      if (base.current) {
        if (base.previous[0]?.id !== base.current.id) {
          base.previous.unshift(base.current);
          if (base.previous.length > 30) base.previous.length = 30;
        }
        // Keep the current song visible on screen in stopped state
        base.paused = true;
        base.startedAt = null;
        base.pausedAt = null;
      } else {
        base.paused = false;
        base.startedAt = null;
        base.pausedAt = null;
      }
      return base;
    }
    case "skip": {
      if (base.current) {
        base.previous.unshift(base.current);
        if (base.previous.length > 30) base.previous.length = 30;
        if (base.loop === "queue") base.upcoming.push(base.current);
      }
      base.current = base.upcoming.shift() ?? null;
      base.startedAt = null;
      base.paused = false;
      base.pausedAt = null;
      return base;
    }
    case "previous": {
      const prior = base.previous.shift();
      if (prior) {
        if (base.current) base.upcoming.unshift(base.current);
        base.current = prior;
        base.startedAt = null;
        base.paused = false;
        base.pausedAt = null;
      }
      return base;
    }
    case "volume": {
      const vol = Number(value);
      if (Number.isFinite(vol) && vol >= 0 && vol <= 100) base.volume = vol;
      return base;
    }
    case "shuffle": {
      base.shuffle = !base.shuffle;
      return base;
    }
    case "loop": {
      if (value === "off" || value === "song" || value === "queue") {
        base.loop = value as LoopMode;
      }
      return base;
    }
    case "remove": {
      const idx = Number(value);
      if (Number.isInteger(idx) && idx >= 0 && idx < base.upcoming.length) {
        base.upcoming.splice(idx, 1);
      }
      return base;
    }
    case "clear": {
      base.upcoming = [];
      return base;
    }
    default:
      return base;
  }
}

type DashboardProps = {
  signedIn: boolean;
  userName: string;
  avatar: string | null;
  email?: string | null;
  discordUserId?: string | null;
  isSystemAdmin?: boolean;
  initialTab?: string;
  adminMode?: boolean;
  initialGuilds?: Guild[];
};

export default function Dashboard({
  signedIn,
  userName,
  avatar,
  email = null,
  discordUserId = null,
  isSystemAdmin = false,
  initialTab = "Dashboard",
  adminMode = false,
  initialGuilds = [],
}: DashboardProps) {
  const [guilds, setGuilds] = useState<Guild[]>(initialGuilds);
  const [guildsLoading, setGuildsLoading] = useState(signedIn);
  const [guildId, setGuildId] = useState("");
  const [state, setState] = useState<PlayerState | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [musicMode, setMusicMode] = useState<"browser" | "discord">("discord");
  const [tab, setActiveTab] = useState(initialTab);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [listening, setListening] = useState(false);
  const [browserSignal, setBrowserSignal] = useState<BrowserPlayerAction | null>(null);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState("");
  const [volume, setVolume] = useState(70);
  const [now, setNow] = useState(Date.now());
  const commandSeqRef = useRef(0);
  const lastStateSeqRef = useRef(0);
  const voiceRef = useRef<{ abort: () => void } | null>(null);

  useEffect(() => {
    try { setSidebarCollapsed(localStorage.getItem("nexa.sidebar.collapsed") === "true"); }
    catch {}
  }, []);
  function toggleSidebar() {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try { localStorage.setItem("nexa.sidebar.collapsed", String(next)); } catch {}
  }

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  function setTab(label: string) {
    setActiveTab(label);
  }

  useEffect(() => setActiveTab(initialTab), [initialTab]);
  useEffect(() => {
    const restore = () => {
      const path = window.location.pathname + window.location.search;
      const destination = (adminMode ? adminNav : workspaceNav).find(item => item.href === path)?.label;
      setActiveTab(destination ?? (window.location.pathname === "/profile" ? "My Profile" : adminMode ? "Overview" : "Dashboard"));
      closeDrawer();
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [adminMode, closeDrawer]);

  useEffect(() => () => voiceRef.current?.abort(), []);
  useEffect(() => { setVolume(state?.volume ?? 70); }, [state?.volume]);
  useEffect(() => {
    if (!state?.current || state.paused) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [state?.current?.id, state?.paused]);

  useEffect(() => {
    const selectedGuildName = guilds.find(g => g.id === guildId)?.name ?? null;
    const sendBeat = () => {
      let sessionGuestId = discordUserId;
      if (!sessionGuestId && typeof window !== "undefined") {
        try {
          sessionGuestId = sessionStorage.getItem("nexa.guest.id");
          if (!sessionGuestId) {
            sessionGuestId = `guest-${Math.random().toString(36).slice(2, 8)}`;
            sessionStorage.setItem("nexa.guest.id", sessionGuestId);
          }
        } catch {}
      }
      void fetch("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: sessionGuestId || userName || "guest",
          userName: userName || "Guest",
          avatar,
          guildId: guildId || null,
          guildName: selectedGuildName,
          activeTab: tab,
        }),
      }).catch(() => undefined);
    };
    sendBeat();
    const timer = setInterval(sendBeat, 15_000);
    return () => clearInterval(timer);
  }, [discordUserId, userName, avatar, guildId, guilds, tab]);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    setGuildsLoading(true);
    fetch("/api/guilds", { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => {
        const all: Guild[] = data.guilds ?? [];
        const items = adminMode ? all.filter(guild => guild.isAdmin) : all;
        setGuilds(items);
        let remembered: string | null = null;
        try { remembered = sessionStorage.getItem("nexa.guild"); } catch {}
        setGuildId(items.find(guild => guild.id === remembered)?.id ?? items[0]?.id ?? "");
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Could not load your servers. Refresh to try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setGuildsLoading(false);
      });
    return () => controller.abort();
  }, [signedIn, adminMode]);

  function selectGuild(id: string) {
    if (id === guildId) return;
    lastStateSeqRef.current = 0;
    setGuildId(id);
    setState(null);
    setConnected(false);
    setNotice("");
    try { sessionStorage.setItem("nexa.guild", id); } catch {}
  }

  const applyIncomingWireState = useCallback((targetGuildId: string, incoming: WirePlayerState | null | undefined) => {
    if (!incoming) return;
    if (typeof incoming.stateSeq === "number" && incoming.stateSeq > 0) {
      if (incoming.stateSeq < lastStateSeqRef.current) return;
      lastStateSeqRef.current = incoming.stateSeq;
    }
    setNow(Date.now());
    setState(prev => normalizePlayerState(targetGuildId, incoming, prev));
  }, []);

  const personalMode = !adminMode && (tab === "Music" || tab === "Dashboard") && musicMode === "browser";
  useEffect(() => {
    if (!guildId) { setConnected(false); return; }
    lastStateSeqRef.current = 0;
    let poll: ReturnType<typeof setInterval> | undefined;
    const syncState = () => fetch(`/api/guilds/${guildId}/state`, { cache: "no-store" })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => applyIncomingWireState(guildId, data))
      .catch(() => undefined);
    const events = new EventSource(`/api/guilds/${guildId}/events`);
    events.onopen = () => {
      setConnected(true);
      if (poll) { clearInterval(poll); poll = undefined; }
    };
    events.onerror = () => {
      setConnected(false);
      void syncState();
      if (!poll) poll = setInterval(syncState, 2500);
    };
    events.onmessage = event => {
      try { applyIncomingWireState(guildId, JSON.parse(event.data)); } catch {}
    };
    void syncState();
    return () => {
      events.close();
      if (poll) clearInterval(poll);
    };
  }, [guildId, applyIncomingWireState]);

  useEffect(() => {
    const controller = new AbortController();
    const term = query.trim();
    setResults([]);
    if (!signedIn || term.length < 2 || spotifyEmbedFromUrl(term)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw Error(data.error ?? "Search failed");
        if (!controller.signal.aborted) setResults(data.tracks ?? []);
      } catch (error) {
        if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : "Search failed");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, signedIn]);

  async function command(action: string, track?: Track, value?: number | string, voiceChannelId?: string) {
    if (!guildId) return;
    const seq = ++commandSeqRef.current;
    setNow(Date.now());
    setState(prev => applyOptimisticState(prev, guildId, action, track, value));
    if (action === "play") {
      setNotice(value === "queue" ? `เพิ่ม "${track?.title}" เข้าคิว Song in Discord แล้ว` : `กำลังเล่น "${track?.title}" — Song in Discord`);
    } else if (action === "pause") {
      setNotice("หยุดชั่วคราวแล้ว");
    } else if (action === "resume") {
      setNotice("เล่นเพลงต่อแล้ว");
    } else if (action === "stop") {
      setNotice("หยุดเล่นเพลงแล้ว");
    } else if (action === "join_channel") {
      setNotice("กำลังเชื่อมต่อห้องเสียง...");
    } else if (action === "leave_channel") {
      setNotice("ออกจากห้องเสียงแล้ว");
    }
    try {
      const response = await fetch(`/api/guilds/${guildId}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, track, value, voiceChannelId }),
      });
      const data = await response.json() as { ok?: boolean; error?: string; state?: WirePlayerState };
      if (!response.ok) {
        setNotice(data.error ?? "Command failed");
        if (data.state && seq === commandSeqRef.current) applyIncomingWireState(guildId, data.state);
      } else if (data.state && seq === commandSeqRef.current) {
        applyIncomingWireState(guildId, data.state);
        if (action === "join_channel") setNotice("เชื่อมต่อห้องเสียงเรียบร้อยแล้ว");
      }
    } catch {
      if (seq === commandSeqRef.current) {
        setNotice("Could not reach the music service. Please try again.");
      }
    } finally {
      if (seq === commandSeqRef.current) {
        setPending("");
      }
    }
  }

  function voiceSearch() {
    type SpeechResult = { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> };
    type Recognition = {
      lang: string;
      interimResults: boolean;
      onresult: ((event: SpeechResult) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      abort: () => void;
    };
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Engine) {
      setNotice("Voice search needs Chrome or Edge with microphone access.");
      return;
    }
    if (listening) {
      voiceRef.current?.abort();
      return;
    }
    const recognition = new Engine();
    voiceRef.current = recognition;
    recognition.lang = "th-TH";
    recognition.interimResults = true;
    recognition.onresult = event => {
      const item = event.results[event.results.length - 1];
      const raw = item?.[0]?.transcript?.trim();
      if (!raw) return;
      const cleaned = raw.replace(/^hey\s+nexa[,\s]*/i, "").replace(/^เฮ้\s*เน็กซ่า[,\s]*/u, "").trim();
      if (item?.isFinal === false) { setQuery(cleaned); return; }

      const isExplicitDiscord = /(ในดิส|ในดิสคอร์ด|in discord|บนดิส)/i.test(cleaned);
      const isExplicitBrowser = /(บนเว็บ|ในเว็บ|ในบราวเซอร์|in browser|บนเครื่อง)/i.test(cleaned);
      const targetMode: "discord" | "browser" = isExplicitDiscord ? "discord" : isExplicitBrowser ? "browser" : musicMode;

      if (/^(pause|หยุด|หยุดเพลง|หยุดชั่วคราว|พักเพลง)$/i.test(cleaned)) {
        if (targetMode === "browser") {
          setBrowserSignal({ action: "pause", timestamp: Date.now() });
          setNotice("หยุดเล่นบนเว็บแล้ว");
        } else {
          void command("pause");
        }
        return;
      }
      if (/^(resume|เล่นต่อ|เปิดต่อ)$/i.test(cleaned)) {
        if (targetMode === "browser") {
          setBrowserSignal({ action: "resume", timestamp: Date.now() });
          setNotice("เล่นต่อบนเว็บแล้ว");
        } else {
          void command("resume");
        }
        return;
      }
      if (/^(skip|next|ข้าม|ข้ามเพลง|เพลงถัดไป)$/i.test(cleaned)) {
        if (targetMode === "browser") {
          setBrowserSignal({ action: "skip", timestamp: Date.now() });
          setNotice("ข้ามเพลงบนเว็บแล้ว");
        } else {
          void command("skip");
        }
        return;
      }
      if (/^(stop|หยุดเล่น|ปิดเพลง)$/i.test(cleaned)) {
        if (targetMode === "browser") {
          setBrowserSignal({ action: "stop", timestamp: Date.now() });
          setNotice("หยุดเล่นบนเว็บแล้ว");
        } else {
          void command("stop");
        }
        return;
      }

      if (/^(เปิดในดิส|เล่นในดิส|ฟังในดิส|สลับไปดิส)$/i.test(cleaned)) {
        setMusicMode("discord");
        setNotice("สลับเป็นโหมด Song in Discord แล้ว — พูดชื่อเพลงที่ต้องการเปิดได้เลย");
        return;
      }
      if (/^(เปิดบนเว็บ|เล่นบนเว็บ|ฟังบนเว็บ|สลับไปบนเว็บ|ฟังในบราวเซอร์)$/i.test(cleaned)) {
        setMusicMode("browser");
        setNotice("สลับเป็นโหมด Listen in browser แล้ว — พูดชื่อเพลงที่ต้องการเปิดได้เลย");
        return;
      }

      const songQuery = cleaned
        .replace(/^(play|search|find)\s+/i, "")
        .replace(/^(เปิดเพลง|เล่นเพลง|ฟังเพลง|หาเพลง|ค้นหาเพลง|เปิด)\s*/u, "")
        .replace(/\s*(ในดิส|ในดิสคอร์ด|บนเว็บ|ในเว็บ|ในบราวเซอร์|in discord|in browser)$/i, "")
        .trim();

      if (!songQuery) return;
      setQuery(songQuery);
      if (tab !== "Dashboard" && tab !== "Music") setTab("Music");
      setMusicMode(targetMode);

      if (targetMode === "discord" && guildId) {
        setNotice(`กำลังค้นหาและเปิด "${songQuery}" ใน Discord...`);
        void fetch(`/api/search?q=${encodeURIComponent(songQuery)}`)
          .then(res => res.ok ? res.json() : Promise.reject())
          .then(data => {
            const tracks: Track[] = data.tracks ?? [];
            setResults(tracks);
            if (tracks[0]) {
              void command("play", tracks[0]);
              setNotice(`กำลังเปิด "${tracks[0].title}" — Song in Discord`);
            } else {
              setNotice(`ไม่พบเพลง "${songQuery}"`);
            }
          })
          .catch(() => setNotice(`ค้นหาเพลง "${songQuery}" ไม่สำเร็จ`));
      } else {
        setNotice(`กำลังค้นหาและเปิด "${songQuery}" บนเว็บ...`);
        void fetch(`/api/search?q=${encodeURIComponent(songQuery)}`)
          .then(res => res.ok ? res.json() : Promise.reject())
          .then(data => {
            const tracks: Track[] = data.tracks ?? [];
            setResults(tracks);
            if (tracks[0]) {
              setBrowserSignal({ action: "play", track: tracks[0], timestamp: Date.now() });
              setNotice(`กำลังเปิด "${tracks[0].title}" — Listen in browser`);
            } else {
              setNotice(`ไม่พบเพลง "${songQuery}"`);
            }
          })
          .catch(() => setNotice(`ค้นหาเพลง "${songQuery}" ไม่สำเร็จ`));
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setNotice("Could not recognize speech. Check microphone access.");
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    try { recognition.start(); }
    catch {
      setListening(false);
      setNotice("Microphone could not start. Please try again.");
    }
  }

  const selected = guilds.find(guild => guild.id === guildId);
  const isAdmin = !!selected?.isAdmin;
  // Only System Owner / explicit Admins see the Admin Console menu (never regular users)
  const canAdmin = isSystemAdmin;
  const visibleNav = adminMode ? adminNav : workspaceNav;
  const current = state?.current;
  const elapsed = current && state?.startedAt != null
    ? Math.min(current.durationMs, Math.max(0, (state.paused ? state.pausedAt ?? now : now) - state.startedAt))
    : 0;

  return (
    <PlayerProvider
      state={state}
      baseElapsed={elapsed}
      volume={volume}
      pending={!!pending}
      connected={connected}
      activeTab={tab}
      onCommand={command}
      onVolumeChange={setVolume}
      onNavigate={setTab}
    >
      <div className={["shell", adminMode && "admin-shell", sidebarCollapsed && "sidebar-collapsed"].filter(Boolean).join(" ")}>
        <Sidebar
          adminMode={adminMode}
          tab={tab}
          onNavigate={setTab}
          open={drawerOpen}
          onClose={closeDrawer}
          signedIn={signedIn}
          name={userName}
        />

        <main className="main" inert={drawerOpen}>
          <WorkspaceNavbar
            adminMode={adminMode}
            avatar={avatar}
            canAdmin={canAdmin}
            connected={connected}
            drawerOpen={drawerOpen}
            guildId={guildId}
            guilds={guilds}
            listening={listening}
            musicMode={musicMode}
            name={userName}
            query={query}
            sidebarCollapsed={sidebarCollapsed}
            signedIn={signedIn}
            voiceChannelId={state?.voiceChannelId ?? null}
            onSelectChannel={channelId => command("join_channel", undefined, undefined, channelId)}
            onLeaveChannel={() => command("leave_channel")}
            onOpenDrawer={() => setDrawerOpen(true)}
            onSearch={value => { setQuery(value); if (tab !== "Dashboard" && tab !== "Music") setTab("Music"); }}
            onSelectGuild={selectGuild}
            onToggleSidebar={toggleSidebar}
            onVoiceSearch={voiceSearch}
            onNavigate={setTab}
          />

          <WorkspaceViews
            adminMode={adminMode}
            avatar={avatar}
            browserSignal={browserSignal}
            connected={connected}
            discordUserId={discordUserId}
            elapsed={elapsed}
            email={email}
            guildId={guildId}
            guilds={guilds}
            guildsLoading={guildsLoading}
            isAdmin={isAdmin}
            listening={listening}
            loading={loading}
            musicMode={musicMode}
            notice={notice}
            pending={pending}
            query={query}
            results={results}
            signedIn={signedIn}
            state={state}
            tab={tab}
            userName={userName}
            volume={volume}
            onCommand={command}
            onMusicModeChange={mode => { setMusicMode(mode); setNotice(""); }}
            onSearch={setQuery}
            onSelectGuild={selectGuild}
            onVolumeChange={setVolume}
            onBrowserAction={setBrowserSignal}
            onNavigate={setTab}
          />

          {!adminMode && !personalMode && <BottomPlayer />}
        </main>

        <nav className="mobile-nav" aria-label="Quick navigation" inert={drawerOpen}>
          {visibleNav
            .filter(item => (adminMode
              ? ["Overview", "Users", "Servers"]
              : ["Music", "Queue", "AI Assistant"]).includes(item.label))
            .map(({ label, icon: Icon }) => (
              <button key={label} onClick={() => setTab(label)} className={tab === label ? "active" : ""}>
                <Icon size={20} /><span>{label}</span>
              </button>
            ))}
        </nav>
      </div>
    </PlayerProvider>
  );
}
