import { Check, Disc3, Shield } from "lucide-react";
import { GuildIcon, UserAvatar } from "./AccountControls";
import type { Guild } from "./navigation";

export default function ProfileCard({ name, avatar, email, discordUserId, guilds, selectedId, onSelect }: {
  name: string; avatar: string | null; email: string | null; discordUserId: string | null; guilds: Guild[]; selectedId: string; onSelect: (id: string) => void;
}) {
  const selected = guilds.find(guild => guild.id === selectedId);
  return <div className="profile-layout">
    <section className="profile-card"><div className="profile-heading"><UserAvatar avatar={avatar} name={name} /><div><span className="section-kicker">YOUR ACCOUNT</span><h2>{name}</h2><p>Connected through Discord</p></div></div>
      <dl className="profile-details">
        <div><dt>Discord account name</dt><dd>{name}</dd></div>
        {discordUserId && <div><dt>Discord user ID</dt><dd>{discordUserId}</dd></div>}
        <div><dt>Email</dt><dd>{email ?? "Not provided by Discord"}</dd></div>
        <div><dt>Role in selected server</dt><dd><span className="account-badge"><Shield size={13} />{selected ? selected.isAdmin ? "ADMIN" : "USER" : "No server selected"}</span></dd></div>
        <div><dt>Account status</dt><dd><span className="connection-dot connected" /> Signed in</dd></div>
        <div><dt>Connected account</dt><dd><Disc3 size={15} /> Discord</dd></div>
      </dl><p className="profile-note">Roles are based on your permissions in each Discord server.</p>
    </section>
    <section className="profile-card"><span className="section-kicker">YOUR COMMUNITIES</span><h2>Available servers <span className="count-badge">{guilds.length}</span></h2><p className="profile-note">Servers shared by Discord. Music availability depends on NEXA being installed.</p>
      <div className="profile-servers">{guilds.map(guild => <button key={guild.id} className={`server-option ${guild.id === selectedId ? "selected" : ""}`} aria-pressed={guild.id === selectedId} onClick={() => onSelect(guild.id)}><GuildIcon guild={guild} /><span><strong>{guild.name}</strong><small>{guild.isAdmin ? "Administrator" : "Member"}</small></span>{guild.id === selectedId && <Check size={16} />}</button>)}</div>
      {!guilds.length && <p className="profile-note">No servers available.</p>}
    </section>
  </div>;
}
