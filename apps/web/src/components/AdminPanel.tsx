"use client";
import { useCallback, useEffect, useState } from "react";

type Member = { id: string; name: string; nickname: string | null; bot: boolean; joinedAt: string };
type Overview = { members: Member[]; total: number | null; online: number | null; activity: { date: string; count: number }[]; next: string | null };
type NodeMetrics = {
  redisOk: boolean;
  activeVoiceRooms: number;
  playingRooms: number;
  totalQueuedTracks: number;
  onlineWebUsers: number;
  memoryMb: number;
  heapUsedMb: number;
  uptimeSec: number;
};

function formatUptime(sec: number) {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export default function AdminPanel({ guildId, view = "overview" }: { guildId: string; view?: "overview" | "users" | "activity" }) {
  const [data, setData] = useState<Overview | null>(null);
  const [metrics, setMetrics] = useState<NodeMetrics | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState<Member | null>(null);
  const [nickname, setNickname] = useState("");
  const [remove, setRemove] = useState<Member | null>(null);

  const load = useCallback(async (after?: string, signal?: AbortSignal) => {
    setBusy(true);
    setError("");
    try {
      const [r, mr] = await Promise.all([
        fetch(`/api/guilds/${guildId}/admin${after ? `?after=${after}` : ""}`, { signal }),
        !after ? fetch("/api/admin/metrics", { signal, cache: "no-store" }).catch(() => null) : Promise.resolve(null),
      ]);
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      if (!signal?.aborted) {
        setData(old => ({ ...d, members: after ? [...(old?.members ?? []), ...d.members] : d.members }));
      }
      if (mr && mr.ok && !signal?.aborted) {
        const md = (await mr.json()) as NodeMetrics;
        setMetrics(md);
      }
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : "Could not load members");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [guildId]);

  useEffect(() => {
    const c = new AbortController();
    setData(null);
    void load(undefined, c.signal);
    return () => c.abort();
  }, [load]);

  async function save(method: "PATCH" | "DELETE", member: Member) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/guilds/${guildId}/admin`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.id, nickname }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setEdit(null);
      setRemove(null);
      if (method === "PATCH") {
        setData(old => old ? { ...old, members: old.members.map(m => m.id === member.id ? { ...m, nickname } : m) } : old);
      } else {
        setError("Saved app profile and AI conversations in this server deleted.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  const max = Math.max(1, ...(data?.activity.map(d => d.count) ?? []));

  return (
    <section className={"admin-panel admin-view-" + view}>
      <div className="section-head">
        <div>
          <span className="section-kicker">SERVER ADMINISTRATION &amp; NODE MONITOR</span>
          <h2>Your community, at a glance.</h2>
        </div>
        <button className="text-button" disabled={busy} onClick={() => load()}>Refresh</button>
      </div>
      {error && <div role="status" className="notice">{error}</div>}

      {view !== "users" && (
        <>
          {/* Live Cluster & Node Load Monitor */}
          {metrics && (
            <div className="analytics-card" style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                <div>
                  <span className="section-kicker" style={{ color: "#b2ff5a" }}>LIVE CLUSTER &amp; NODE HEALTH</span>
                  <h3 style={{ margin: "4px 0 0" }}>สถานะโหนดและโหลดระบบแบบเรียลไทม์</h3>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 999, background: metrics.redisOk ? "rgba(16,185,129,0.16)" : "rgba(239,68,68,0.16)", color: metrics.redisOk ? "#6ee7b7" : "#fca5a5" }}>
                  {metrics.redisOk ? "● Redis Connected" : "● Redis Degraded"}
                </span>
              </div>
              <div className="stats" style={{ marginBottom: 0 }}>
                <div className="stat">
                  <span>ACTIVE VOICE ROOMS</span>
                  <strong>{metrics.playingRooms} / {metrics.activeVoiceRooms}</strong>
                  <small>กำลังเล่น / เชื่อมต่อทั้งหมด</small>
                </div>
                <div className="stat">
                  <span>TOTAL QUEUED</span>
                  <strong>{metrics.totalQueuedTracks}</strong>
                  <small>เพลงในคิวรวมทุกเซิร์ฟเวอร์</small>
                </div>
                <div className="stat">
                  <span>WEB ONLINE</span>
                  <strong>{metrics.onlineWebUsers}</strong>
                  <small>ผู้ใช้งานออนไลน์บนเว็บ</small>
                </div>
                <div className="stat">
                  <span>NODE RAM / UPTIME</span>
                  <strong>{metrics.memoryMb} MB</strong>
                  <small>Heap {metrics.heapUsedMb} MB · Up {formatUptime(metrics.uptimeSec)}</small>
                </div>
              </div>
            </div>
          )}

          <div className="stats">
            <div className="stat"><span>MEMBERS</span><strong>{data?.total ?? "--"}</strong><small>Discord server members</small></div>
            <div className="stat"><span>ONLINE</span><strong>{data?.online ?? "--"}</strong><small>Approximate Discord presence</small></div>
            <div className="stat"><span>TRACKS THIS WEEK</span><strong>{data?.activity.reduce((s, d) => s + d.count, 0) ?? "--"}</strong><small>Last 7 days (UTC)</small></div>
          </div>

          <div className="analytics-card">
            <h3>Music activity</h3>
            <p className="muted">Actual tracks played per day / UTC</p>
            <div className="activity-chart" role="img" aria-label={data?.activity.map(d => `${d.date}: ${d.count} tracks`).join(", ") ?? "Loading activity"}>
              {data?.activity.map(d => (
                <div className="chart-column" key={d.date}>
                  <strong>{d.count}</strong>
                  <div className="chart-track"><span style={{ height: `${(d.count / max) * 100}%` }} /></div>
                  <small>{d.date.slice(5)}</small>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {view === "users" && (
        <>
          <div className="section-head">
            <h2>Server members</h2>
            <input className="member-search" aria-label="Filter loaded members" placeholder="Filter loaded members..." value={filter} onChange={e => setFilter(e.target.value)} />
          </div>
          <p className="muted">Edit Discord nicknames. Delete app data removes this server&apos;s saved profile and AI conversations; the Discord account and membership stay intact.</p>
          <div className="members-table">
            <table>
              <thead><tr><th>Member</th><th>Joined</th><th>Actions</th></tr></thead>
              <tbody>
                {data?.members.filter(m => `${m.name} ${m.nickname ?? ""} ${m.id}`.toLowerCase().includes(filter.toLowerCase())).map(m => (
                  <tr key={m.id}>
                    <td><strong>{m.nickname || m.name}</strong>{m.bot && <span className="role-badge">BOT</span>}<small>{m.name} / {m.id}</small></td>
                    <td>{new Date(m.joinedAt).toLocaleDateString()}</td>
                    <td>
                      <button className="text-button" disabled={busy} onClick={() => { setEdit(m); setNickname(m.nickname ?? ""); }}>Edit</button>
                      <button className="danger-button" disabled={busy} onClick={() => setRemove(m)}>Delete app data</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {busy && <p role="status" className="muted">Loading...</p>}
            {data && !data.members.length && <p className="muted">No members available.</p>}
          </div>
          {data?.next && <button className="primary" disabled={busy} onClick={() => load(data.next!)}>Load more members</button>}
          {(edit || remove) && (
            <div className="dialog-backdrop">
              <section className="member-dialog" role="dialog" aria-modal="true" aria-labelledby="member-dialog-title">
                <h2 id="member-dialog-title">{edit ? `Edit ${edit.name}` : `Delete app data for ${remove?.name}?`}</h2>
                {edit ? (
                  <label>Server nickname<input autoFocus maxLength={32} value={nickname} onChange={e => setNickname(e.target.value)} /></label>
                ) : (
                  <p>This permanently deletes saved profile and AI conversations in this server. It does not kick the member or delete data in other servers.</p>
                )}
                <div className="dialog-actions">
                  <button className="text-button" disabled={busy} onClick={() => { setEdit(null); setRemove(null); }}>Cancel</button>
                  <button className="primary" disabled={busy} onClick={() => save(edit ? "PATCH" : "DELETE", (edit ?? remove)!)}>{busy ? "Saving..." : edit ? "Save nickname" : "Delete app data"}</button>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </section>
  );
}
