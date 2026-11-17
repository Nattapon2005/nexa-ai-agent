"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { signIn, signOut } from "next-auth/react";
import { ArrowLeft, Check, ChevronDown, Disc3, LogOut, Palette, Search, Settings, Shield, User } from "lucide-react";
import type { Guild } from "./navigation";

export function UserAvatar({ avatar, name }: { avatar: string | null; name: string }) {
  return <span className="avatar">{avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : name.slice(0, 1).toUpperCase()}</span>;
}
export function GuildIcon({ guild }: { guild: Guild }) {
  return <span className="guild-icon">{guild.icon ? <img src={`https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=64`} alt="" /> : <Disc3 size={18} />}</span>;
}
export function Dropdown({ label, trigger, children, className = "", disabled = false }: {
  label: string; trigger: ReactNode; children: (close: () => void) => ReactNode; className?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = () => { setOpen(false); button.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); button.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  function navigate(event: KeyboardEvent) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (event.target instanceof HTMLInputElement && ["Home", "End"].includes(event.key)) return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input") ?? []);
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : event.key === "ArrowDown" ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  }
  return <div ref={root} className={`dropdown ${className}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <button ref={button} type="button" className="dropdown-trigger" disabled={disabled} aria-label={label} aria-expanded={open} aria-haspopup="dialog" aria-controls={id} onClick={() => setOpen(!open)} onKeyDown={event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault(); setOpen(true);
        requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("input, button, a[href]")?.focus());
      }
    }}>{trigger}<ChevronDown size={14} className={open ? "chevron is-open" : "chevron"} /></button>
    <div ref={panel} id={id} role="dialog" aria-label={label} className={`dropdown-panel ${open ? "is-open" : ""}`} inert={!open} aria-hidden={!open} onKeyDown={navigate}>{children(close)}</div>
  </div>;
}
export function ServerSelector({ guilds, guildId, onSelect, signedIn, connected }: {
  guilds: Guild[]; guildId: string; onSelect: (id: string) => void; signedIn: boolean; connected: boolean;
}) {
  const [search, setSearch] = useState("");
  const selected = guilds.find(guild => guild.id === guildId);
  const filtered = guilds.filter(guild => guild.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return <Dropdown label="Select a server" className="server-dropdown" disabled={!signedIn} trigger={<>
    {selected ? <GuildIcon guild={selected} /> : <Disc3 size={18} />}
    <span className="server-name">{selected?.name ?? "Select a server"}</span>
    {selected && <span className={`connection-dot ${connected ? "connected" : ""}`} title={connected ? "Live updates connected" : "Live updates reconnecting"} />}
  </>}>{close => <>
    <div className="dropdown-heading">YOUR DISCORD SERVERS <span>{guilds.length}</span></div>
    {guilds.length > 5 && <label className="server-search"><Search size={16} /><input aria-label="Search servers" placeholder="Search servers…" value={search} onChange={event => setSearch(event.target.value)} /></label>}
    <div className="server-options">{filtered.map(guild => <button type="button" className={`server-option ${guild.id === guildId ? "selected" : ""}`} key={guild.id} aria-pressed={guild.id === guildId} onClick={() => { onSelect(guild.id); setSearch(""); close(); }}>
      <GuildIcon guild={guild} /><span><strong>{guild.name}</strong><small>{guild.id === guildId && connected ? "Live updates connected" : guild.isAdmin ? "Server administrator" : "Discord member"}</small></span>{guild.id === guildId && <Check size={16} />}
    </button>)}</div>
    {!filtered.length && <p className="dropdown-empty">{guilds.length ? "No matching servers." : "No servers available."}</p>}
    <p className="dropdown-footnote">Access follows your Discord server permissions.</p>
  </>}</Dropdown>;
}
export function UserMenu({ avatar, name, signedIn, canAdmin, adminMode, onNavigate }: {
  avatar: string | null; name: string; signedIn: boolean; canAdmin: boolean; adminMode: boolean; onNavigate?: (tab: string) => void;
}) {
  if (!signedIn) return <button type="button" className="primary" onClick={() => signIn("discord")}>Sign in</button>;
  return <Dropdown label="Account menu" className="user-dropdown" trigger={<span className="avatar-status"><UserAvatar avatar={avatar} name={name} /><span className="connection-dot connected" /></span>}>
    {close => <>
      <div className="account-summary"><UserAvatar avatar={avatar} name={name} /><div><strong>{name}</strong><small><span className="connection-dot connected" /> Signed in with Discord</small></div></div>
      <div className="menu-group">
        <button type="button" onClick={() => { close(); onNavigate?.("My Profile"); }}><User size={17} />My Profile</button>
        <button type="button" onClick={() => { close(); onNavigate?.("Settings"); }}><Settings size={17} />Account Settings</button>
        <button type="button" onClick={() => { close(); onNavigate?.("Settings"); }}><Palette size={17} />Appearance</button>
      </div>
      {canAdmin && <div className="menu-group"><Link href={adminMode ? "/dashboard" : "/admin"} onClick={close}>{adminMode ? <ArrowLeft size={17} /> : <Shield size={17} />}{adminMode ? "Back to NEXA" : "Admin Console"}</Link></div>}
      <div className="menu-group"><button type="button" className="logout-action" onClick={() => { close(); void signOut({ callbackUrl: "/" }); }}><LogOut size={17} />Log out</button></div>
    </>}
  </Dropdown>;
}
