"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { Check, Disc3, Shield, Trash2 } from "lucide-react";
import { GuildIcon, UserAvatar } from "./AccountControls";
import type { Guild } from "./navigation";

export default function ProfileCard({ name, avatar, email, discordUserId, guilds, selectedId, onSelect }: {
  name: string; avatar: string | null; email: string | null; discordUserId: string | null; guilds: Guild[]; selectedId: string; onSelect: (id: string) => void;
}) {
  const selected = guilds.find(guild => guild.id === selectedId);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pdpaStatus, setPdpaStatus] = useState("");

  async function handleDeleteMyData() {
    setDeleting(true);
    setPdpaStatus("");
    try {
      const res = await fetch("/api/user/data", { method: "DELETE" });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setPdpaStatus(data.error ?? "ไม่สามารถลบข้อมูลได้ กรุณาลองใหม่อีกครั้ง");
        setDeleting(false);
        return;
      }
      setPdpaStatus(data.message ?? "ลบข้อมูลเรียบร้อยแล้ว กำลังออกจากระบบ...");
      setTimeout(() => {
        void signOut({ callbackUrl: "/" });
      }, 1500);
    } catch {
      setPdpaStatus("เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง");
      setDeleting(false);
    }
  }

  return (
    <div className="profile-layout">
      <section className="profile-card">
        <div className="profile-heading">
          <UserAvatar avatar={avatar} name={name} />
          <div>
            <span className="section-kicker">YOUR ACCOUNT</span>
            <h2>{name}</h2>
            <p>Connected through Discord</p>
          </div>
        </div>
        <dl className="profile-details">
          <div><dt>Discord account name</dt><dd>{name}</dd></div>
          {discordUserId && <div><dt>Discord user ID</dt><dd>{discordUserId}</dd></div>}
          <div><dt>Email</dt><dd>{email ?? "Not provided by Discord (PDPA Minimized)"}</dd></div>
          <div><dt>Role in selected server</dt><dd><span className="account-badge"><Shield size={13} />{selected ? selected.isAdmin ? "ADMIN" : "USER" : "No server selected"}</span></dd></div>
          <div><dt>Account status</dt><dd><span className="connection-dot connected" /> Signed in</dd></div>
          <div><dt>Connected account</dt><dd><Disc3 size={15} /> Discord</dd></div>
        </dl>
        <p className="profile-note">Roles are based on your permissions in each Discord server.</p>

        {/* PDPA Section 33: Right to Erasure */}
        <div
          style={{
            marginTop: 20,
            paddingTop: 18,
            borderTop: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <span className="section-kicker" style={{ color: "#fca5a5" }}>PRIVACY &amp; PDPA (มาตรา 33)</span>
          <p className="profile-note" style={{ marginTop: 6, marginBottom: 12 }}>
            คุณสามารถใช้สิทธิขอให้ลบข้อมูลส่วนบุคคล ประวัติแชท AI และความจำส่วนตัวทั้งหมดออกจากระบบ NEXA ได้ทันที{" "}
            <Link href="/privacy" style={{ color: "#6ee7b7", textDecoration: "underline" }}>
              อ่านนโยบาย PDPA
            </Link>
          </p>
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 14px",
                borderRadius: 10,
                background: "rgba(239, 68, 68, 0.12)",
                border: "1px solid rgba(239, 68, 68, 0.35)",
                color: "#fca5a5",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <Trash2 size={15} />
              <span>ลบข้อมูลส่วนตัวของฉัน (PDPA)</span>
            </button>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteMyData()}
                style={{
                  padding: "9px 14px",
                  borderRadius: 10,
                  background: "#dc2626",
                  border: "none",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {deleting ? "กำลังลบข้อมูล..." : "ยืนยันลบข้อมูลถาวรและออกจากระบบ"}
              </button>
              <button
                type="button"
                disabled={deleting}
                className="text-button"
                onClick={() => setConfirming(false)}
              >
                ยกเลิก
              </button>
            </div>
          )}
          {pdpaStatus && (
            <p style={{ marginTop: 10, fontSize: 12.5, color: "#6ee7b7" }} role="status">
              {pdpaStatus}
            </p>
          )}
        </div>
      </section>

      <section className="profile-card">
        <span className="section-kicker">YOUR COMMUNITIES</span>
        <h2>Available servers <span className="count-badge">{guilds.length}</span></h2>
        <p className="profile-note">Servers shared by Discord. Music availability depends on NEXA being installed.</p>
        <div className="profile-servers">
          {guilds.map(guild => (
            <button
              key={guild.id}
              className={`server-option ${guild.id === selectedId ? "selected" : ""}`}
              aria-pressed={guild.id === selectedId}
              onClick={() => onSelect(guild.id)}
            >
              <GuildIcon guild={guild} />
              <span>
                <strong>{guild.name}</strong>
                <small>{guild.isAdmin ? "Administrator" : "Member"}</small>
              </span>
              {guild.id === selectedId && <Check size={16} />}
            </button>
          ))}
        </div>
        {!guilds.length && <p className="profile-note">No servers available.</p>}
      </section>
    </div>
  );
}
