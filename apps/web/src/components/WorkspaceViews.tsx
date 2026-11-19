"use client";

import { signIn } from "next-auth/react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Bot, Disc3, Music2 } from "lucide-react";
import type { PlayerState, Track } from "@nexa/shared";
import type { Guild } from "./navigation";
import DiscordMusicView from "./DiscordMusicView";
import PersonalPlayer, { type BrowserPlayerAction } from "./PersonalPlayer";
import ProfileCard from "./ProfileCard";

const AIChat = dynamic(() => import("./AIChat"));
const AdminPanel = dynamic(() => import("./AdminPanel"));
const SystemStatusPanel = dynamic(() => import("./SystemStatusPanel"));

type Props = {
  adminMode: boolean;
  avatar: string | null;
  browserSignal?: BrowserPlayerAction | null;
  canAdmin?: boolean;
  connected: boolean;
  discordUserId: string | null;
  elapsed: number;
  email: string | null;
  guildId: string;
  guilds: Guild[];
  guildsLoading: boolean;
  isAdmin: boolean;
  listening: boolean;
  loading: boolean;
  musicMode: "browser" | "discord";
  notice: string;
  pending: string;
  query: string;
  results: Track[];
  signedIn: boolean;
  state: PlayerState | null;
  tab: string;
  userName: string;
  volume: number;
  onCommand: (action: string, track?: Track, value?: number | string, voiceChannelId?: string) => void;
  onMusicModeChange: (mode: "browser" | "discord") => void;
  onSearch: (value: string) => void;
  onSelectGuild: (id: string) => void;
  onVolumeChange: (value: number) => void;
  onBrowserAction?: (signal: BrowserPlayerAction) => void;
  onNavigate?: (tab: string) => void;
};

export default function WorkspaceViews(props: Props) {
  const {
    adminMode, avatar, connected, discordUserId, elapsed, email, guildId,
    guilds, guildsLoading, isAdmin, listening, loading, musicMode, notice,
    pending, query, results, signedIn, state, tab, userName, volume,
    browserSignal,
    onCommand, onMusicModeChange, onSearch, onSelectGuild, onVolumeChange, onBrowserAction, onNavigate,
  } = props;
  const selected = guilds.find(guild => guild.id === guildId);
  const browserMusic = !adminMode && (tab === "Music" || tab === "Dashboard") && musicMode === "browser";

  function renderPage() {
    if (tab === "My Profile") {
      return <ProfileCard name={userName} avatar={avatar} email={email} discordUserId={discordUserId} guilds={guilds} selectedId={guildId} onSelect={onSelectGuild} />;
    }
    if (guildsLoading) {
      return <div className="empty-hero" role="status"><Disc3 size={34} /><h2>Loading your servers…</h2></div>;
    }
    if (guilds.length === 0) {
      return <div className="empty-hero"><Bot size={42} /><h2>No servers found</h2><p>Join a Discord server and invite Nexa to start playing music.</p></div>;
    }
    if (adminMode && tab !== "Servers") {
      return isAdmin
        ? <AdminPanel key={guildId} guildId={guildId} view={tab === "Users" ? "users" : tab === "Music Activity" ? "activity" : "overview"} />
        : <div className="notice">Select a server you administer to continue.</div>;
    }
    if (tab === "AI Assistant") {
      return (
        <AIChat
          key={guildId}
          guildId={guildId}
          guildName={selected?.name ?? "NEXA SERVER"}
          guilds={guilds}
          onSelectGuild={onSelectGuild}
          state={state}
          musicMode={musicMode}
          onCommand={onCommand}
          onBrowserAction={onBrowserAction}
          onNavigate={onNavigate}
          onExit={() => onNavigate?.("Dashboard")}
        />
      );
    }
    if (tab === "Servers") return <ServerCards guilds={guilds} onSelect={onSelectGuild} />;
    if (tab === "Settings") {
      return (
        <Settings
          userId={discordUserId}
          userName={userName}
          avatar={avatar}
          guildId={guildId}
          guildName={selected?.name ?? null}
          isAdmin={isAdmin}
          volume={volume}
          pending={!!pending}
          onCommand={onCommand}
          onVolumeChange={onVolumeChange}
        />
      );
    }
    if (tab === "History") return <History tracks={state?.previous ?? []} onCommand={onCommand} />;

    return (
      <>
        <DiscordMusicView
          state={state}
          connected={connected}
          query={query}
          results={results}
          loading={loading}
          elapsed={elapsed}
          queueOnly={tab === "Queue"}
          onCommand={onCommand}
        />
        {tab === "Dashboard" && (
          <SystemStatusPanel
            userId={discordUserId}
            userName={userName}
            avatar={avatar}
            guildId={guildId}
            guildName={selected?.name ?? null}
            activeTab={tab}
          />
        )}
      </>
    );
  }

  const isMusicOrDashboard = !adminMode && (tab === "Music" || tab === "Dashboard") && signedIn;

  return (
    <div className="content">
      <div
        className="eyebrow"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: isMusicOrDashboard ? 16 : undefined,
        }}
      >
        <div>
          {adminMode ? "COMMUNITY MANAGEMENT" : "THE CONTROL ROOM"} <span> / </span> {selected?.name ?? "NEXA"}
        </div>
        {isMusicOrDashboard && (
          <div className="music-mode-switch" style={{ margin: 0 }} role="group" aria-label="Music playback mode">
            <button type="button" className={musicMode === "discord" ? "selected" : ""} aria-pressed={musicMode === "discord"} onClick={() => onMusicModeChange("discord")}>Song in Discord</button>
            <button type="button" className={musicMode === "browser" ? "selected" : ""} aria-pressed={musicMode === "browser"} onClick={() => onMusicModeChange("browser")}>Listen in browser</button>
          </div>
        )}
      </div>

      {!isMusicOrDashboard && (
        <div className="page-title">
          <div>
            <h1>{tab === "Dashboard" ? "Good to see you." : tab}</h1>
            <p>{adminMode
              ? "Manage your community with the permissions you have in Discord."
              : signedIn ? "Set the vibe. Nexa takes care of the rest." : "Connect Discord to bring your servers and music together."}</p>
          </div>
          {adminMode && (
            <Link className="text-button" href="/dashboard">Back to NEXA</Link>
          )}
        </div>
      )}

      {!signedIn ? (
        <>
          <div className="empty-hero">
            <div className="hero-orbit"><Music2 size={60} /></div>
            <h2>NEXA Audio Studio &amp; J.A.R.V.I.S. Control Center</h2>
            <p>Web audio companion for managing music queues, real-time volume sync, and AI server assistance.</p>
            <button className="primary" onClick={() => signIn("discord")}>เข้าสู่ระบบเพื่อใช้งาน (Connect Account)</button>
            <div style={{ marginTop: 14, fontSize: 12, color: "#9ca3af", display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
              <span>🔒 ยืนยันตัวตนผ่านระบบ OAuth2 ทางการ (ไม่เก็บหรือถามรหัสผ่าน)</span>
              <Link href="/terms" style={{ color: "#6ee7b7", textDecoration: "underline" }}>Terms of Service</Link>
              <Link href="/privacy" style={{ color: "#6ee7b7", textDecoration: "underline" }}>Privacy Policy</Link>
            </div>
          </div>
          <SystemStatusPanel
            userId={null}
            userName="Guest Visitor"
            avatar={null}
            guildId={null}
            guildName={null}
            activeTab="Landing"
          />
        </>
      ) : (
        <>
          {pending && <div className="notice" role="status">Sending {pending}...</div>}
          {listening && <div className="notice" role="status">Listening in Thai... Say a song or artist name. Tap the microphone to cancel.</div>}
          {notice && <div className="notice" role="status">{notice}</div>}
          <div style={{ display: browserMusic ? "block" : "none" }}>
            <PersonalPlayer query={query} results={results} loading={loading} onSearch={onSearch} actionSignal={browserSignal} />
          </div>
          {!browserMusic && renderPage()}
        </>
      )}
    </div>
  );
}

function ServerCards({ guilds, onSelect }: { guilds: Guild[]; onSelect: (id: string) => void }) {
  return (
    <div className="server-grid">
      {guilds.map(guild => (
        <button key={guild.id} className="server-card" onClick={() => onSelect(guild.id)}>
          <Disc3 /><h2>{guild.name}</h2><span>{guild.isAdmin ? "Administrator" : "Member"}</span>
        </button>
      ))}
    </div>
  );
}

function Settings({ userId, userName, avatar, guildId, guildName, isAdmin, volume, pending, onCommand, onVolumeChange }: {
  userId: string | null;
  userName: string;
  avatar: string | null;
  guildId: string;
  guildName: string | null;
  isAdmin: boolean;
  volume: number;
  pending: boolean;
  onCommand: Props["onCommand"];
  onVolumeChange: (value: number) => void;
}) {
  return (
    <>
      <section className="analytics-card">
        <h2>Your workspace</h2>
        <p>Signed in as {userName} · <Link href="/profile">View your profile</Link></p>
        <p>Role: {isAdmin ? "Server administrator" : "Member"}</p>
        <p>Voice search language: Thai. Say a song or artist name, then choose a result.</p>
        <p>Join the bot's Discord voice channel to control music.</p>
        <label>
          Player volume ({volume}%) — ซิงค์ทั้งเซิร์ฟเวอร์แบบเรียลไทม์
          <input type="range" min="0" max="100" value={volume}
            onChange={event => onVolumeChange(Number(event.target.value))}
            onPointerUp={() => onCommand("volume", undefined, volume)}
            onKeyUp={() => onCommand("volume", undefined, volume)} />
        </label>
      </section>
      <SystemStatusPanel
        userId={userId}
        userName={userName}
        avatar={avatar}
        guildId={guildId}
        guildName={guildName}
        activeTab="Settings"
      />
      <section id="appearance" className="profile-card">
        <span className="section-kicker">APPEARANCE</span>
        <h2>Made for the late-night queue.</h2>
        <p className="profile-note">NEXA Dark · Lime accents · Motion follows your device accessibility preferences.</p>
        <div className="appearance-preview" aria-label="Dark theme with lime accent"><span /><span /><span /><span /></div>
      </section>
    </>
  );
}

function History({ tracks, onCommand }: { tracks: Track[]; onCommand: Props["onCommand"] }) {
  return (
    <section className="analytics-card">
      <h2>Recent tracks</h2>
      <p className="muted">Recent playback from the current bot session</p>
      {tracks.length ? tracks.map((track, index) => (
        <button className="song-row" key={`${track.id}-${index}`} onClick={() => onCommand("play", track)}>
          <Music2 />
          <div><strong>{track.title}</strong><span>{track.artist}</span></div>
          <span>{formatDuration(track.durationMs)}</span><span>+</span>
        </button>
      )) : <p className="muted">No playback history yet.</p>}
    </section>
  );
}

const formatDuration = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
