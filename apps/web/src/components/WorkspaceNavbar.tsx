"use client";

import { Activity, Menu, Mic, Search } from "lucide-react";
import { ServerSelector, UserMenu } from "./AccountControls";
import ChannelSelector from "./ChannelSelector";
import type { Guild } from "./navigation";

type Props = {
  adminMode: boolean;
  avatar: string | null;
  canAdmin: boolean;
  connected: boolean;
  drawerOpen: boolean;
  guildId: string;
  guilds: Guild[];
  listening: boolean;
  musicMode: "browser" | "discord";
  name: string;
  query: string;
  sidebarCollapsed: boolean;
  signedIn: boolean;
  voiceChannelId?: string | null;
  onOpenDrawer: () => void;
  onSearch: (value: string) => void;
  onSelectGuild: (id: string) => void;
  onSelectChannel?: (channelId: string) => void;
  onLeaveChannel?: () => void;
  onToggleSidebar: () => void;
  onVoiceSearch: () => void;
  onNavigate?: (tab: string) => void;
};

export default function WorkspaceNavbar({
  adminMode, avatar, canAdmin, connected, drawerOpen, guildId, guilds,
  listening, musicMode, name, query, sidebarCollapsed, signedIn, voiceChannelId,
  onOpenDrawer, onSearch, onSelectGuild, onSelectChannel, onLeaveChannel, onToggleSidebar, onVoiceSearch, onNavigate,
}: Props) {
  return (
    <header className="topbar">
      <div className="navbar-identity">
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
          title={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
          aria-expanded={!sidebarCollapsed}
          aria-controls="workspace-navigation"
          onClick={onToggleSidebar}
        >
          <Menu size={21} />
        </button>
        <button
          type="button"
          className="drawer-toggle"
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
          aria-controls="workspace-navigation"
          onClick={onOpenDrawer}
        >
          <Menu size={21} />
        </button>
        <div className="brand-mark"><Activity size={21} /></div>
        <div className="brand-name">
          <strong>NEXA</strong>
          <span>{adminMode ? "ADMIN CONSOLE" : "YOUR DISCORD COMPANION"}</span>
        </div>
      </div>

      {adminMode ? (
        <div className="console-title">NEXA <span>Admin Console</span></div>
      ) : (
        <div className="top-search">
          <Search size={18} />
          <input
            aria-label="Search music"
            value={query}
            onChange={event => onSearch(event.target.value)}
            placeholder={musicMode === "browser"
              ? "Song, artist, or Spotify link..."
              : "Song, artist, or YouTube link..."}
            disabled={!signedIn}
          />
          <button
            type="button"
            className={listening ? "mic-button listening" : "mic-button"}
            aria-label="Search songs by voice"
            title="Search songs by voice"
            aria-pressed={listening}
            disabled={!signedIn}
            onClick={onVoiceSearch}
          >
            <Mic size={18} />
          </button>
        </div>
      )}

      <div className="top-actions">
        <ServerSelector
          guilds={guilds}
          guildId={guildId}
          onSelect={onSelectGuild}
          signedIn={signedIn}
          connected={connected}
        />
        {onSelectChannel && onLeaveChannel && (
          <ChannelSelector
            guildId={guildId}
            voiceChannelId={voiceChannelId ?? null}
            onSelectChannel={onSelectChannel}
            onLeaveChannel={onLeaveChannel}
            disabled={!signedIn}
          />
        )}
        <UserMenu
          avatar={avatar}
          name={name}
          signedIn={signedIn}
          canAdmin={canAdmin}
          adminMode={adminMode}
          onNavigate={onNavigate}
        />
      </div>
    </header>
  );
}
