"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Cpu, RefreshCw, ShieldCheck, Sparkles, Users, Wrench, XCircle } from "lucide-react";

type StatusPayload = {
  updatedAt: string;
  overall: "operational" | "degraded" | "issue";
  checks: Array<{
    id: string;
    name: string;
    status: "operational" | "degraded" | "issue";
    detail: string;
  }>;
  capabilities: Array<{ title: string; desc: string }>;
  inDevelopment: Array<{ title: string; progress: string }>;
};

type PresenceUser = {
  userId: string;
  userName: string;
  avatar: string | null;
  isBoss: boolean;
  guildId: string | null;
  guildName: string | null;
  activeTab: string;
  lastSeenAt: number;
};

type SystemStatusPanelProps = {
  userId?: string | null;
  userName?: string;
  avatar?: string | null;
  guildId?: string | null;
  guildName?: string | null;
  activeTab?: string;
  compact?: boolean;
};

export default function SystemStatusPanel({
  userId = null,
  userName = "Guest",
  avatar = null,
  guildId = null,
  guildName = null,
  activeTab = "Dashboard",
  compact = false,
}: SystemStatusPanelProps) {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<PresenceUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [thaiClock, setThaiClock] = useState<string>("");

  async function sendPresenceAndFetch() {
    try {
      let sessionGuestId = userId;
      if (!sessionGuestId && typeof window !== "undefined") {
        sessionGuestId = sessionStorage.getItem("nexa.guest.id");
        if (!sessionGuestId) {
          sessionGuestId = `guest-${Math.random().toString(36).slice(2, 8)}`;
          sessionStorage.setItem("nexa.guest.id", sessionGuestId);
        }
      }

      const res = await fetch("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: sessionGuestId || "guest",
          userName: userName || "Guest",
          avatar,
          guildId,
          guildName,
          activeTab,
        }),
        cache: "no-store",
      });
      if (res.ok) {
        const payload = (await res.json()) as { users?: PresenceUser[] };
        if (Array.isArray(payload.users)) {
          setOnlineUsers(payload.users);
        }
      }
    } catch {
      // ignore
    }
  }

  async function loadStatus() {
    setLoading(true);
    try {
      const [statusRes] = await Promise.all([
        fetch("/api/system/status", { cache: "no-store" }),
        sendPresenceAndFetch(),
      ]);
      if (statusRes.ok) {
        setData((await statusRes.json()) as StatusPayload);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
    const presenceInterval = setInterval(() => {
      void sendPresenceAndFetch();
    }, 15_000);
    return () => clearInterval(presenceInterval);
  }, [userId, userName, avatar, guildId, guildName, activeTab]);

  useEffect(() => {
    const updateClock = () => {
      try {
        const formatted = new Intl.DateTimeFormat("th-TH", {
          timeZone: "Asia/Bangkok",
          dateStyle: "full",
          timeStyle: "medium",
        }).format(new Date());
        setThaiClock(formatted);
      } catch {
        setThaiClock(new Date().toLocaleString("th-TH"));
      }
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  if (loading && !data && onlineUsers.length === 0) {
    return (
      <section className="panel system-status-panel" style={{ marginTop: 20 }}>
        <div className="panel-heading">
          <div>
            <h3>J.A.R.V.I.S. System Status &amp; Live Presence</h3>
            <p>กำลังตรวจสอบสถานะระบบและผู้ใช้งานออนไลน์แบบเรียลไทม์...</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel system-status-panel" style={{ marginTop: 20 }}>
      <div className="panel-heading" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <ShieldCheck size={18} color="#b2ff5a" />
            <h3 style={{ margin: 0 }}>J.A.R.V.I.S. Control Center &amp; Live Presence</h3>
          </div>
          <p style={{ marginTop: 4 }}>ระบบติดตามผู้ใช้งานบนเว็บแบบเรียลไทม์ · สถานะระบบ · ผู้ช่วย AI ประจำเซิร์ฟเวอร์</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {thaiClock && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                padding: "5px 10px",
                borderRadius: 999,
                background: "rgba(56, 189, 248, 0.1)",
                border: "1px solid rgba(56, 189, 248, 0.25)",
                color: "#7dd3fc",
              }}
            >
              <Clock size={13} />
              <span>{thaiClock}</span>
            </span>
          )}
          <button
            type="button"
            className="text-button"
            onClick={() => void loadStatus()}
            disabled={loading}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>รีเฟรช</span>
          </button>
        </div>
      </div>

      {/* 0. Active Web Users right now */}
      <div
        style={{
          marginTop: 14,
          padding: "14px 16px",
          borderRadius: 12,
          background: "linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(56, 189, 248, 0.05))",
          border: "1px solid rgba(16, 185, 129, 0.28)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: "#10b981",
                boxShadow: "0 0 10px #10b981",
                display: "inline-block",
              }}
            />
            <Users size={15} color="#10b981" />
            <strong style={{ fontSize: 13.5 }}>ผู้ที่กำลังออนไลน์และใช้งานเว็บอยู่ตอนนี้ ({onlineUsers.length} คน)</strong>
          </div>
          <span style={{ fontSize: 11.5, color: "#6ee7b7" }}>อัปเดตสดอัตโนมัติทุก 15 วินาที</span>
        </div>

        {onlineUsers.length === 0 ? (
          <p style={{ fontSize: 12, color: "#9ca3af", margin: 0 }}>กำลังซิงค์รายชื่อผู้ใช้งานออนไลน์...</p>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {onlineUsers.map(u => (
              <div
                key={u.userId}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 12px",
                  borderRadius: 999,
                  background: u.isBoss ? "rgba(178, 255, 90, 0.12)" : "rgba(255, 255, 255, 0.05)",
                  border: u.isBoss ? "1px solid rgba(178, 255, 90, 0.4)" : "1px solid rgba(255, 255, 255, 0.12)",
                }}
              >
                {u.avatar ? (
                  <img
                    src={u.avatar}
                    alt={u.userName}
                    style={{ width: 26, height: 26, borderRadius: "50%", objectFit: "cover" }}
                  />
                ) : (
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: u.isBoss ? "#b2ff5a" : "#38bdf8",
                      color: "#090d16",
                      fontWeight: 700,
                      fontSize: 12,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    {u.userName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.25 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 12.5, color: "#f3f4f6" }}>{u.userName}</strong>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 999,
                        background: u.isBoss ? "#b2ff5a" : "rgba(56, 189, 248, 0.2)",
                        color: u.isBoss ? "#090d16" : "#7dd3fc",
                      }}
                    >
                      {u.isBoss ? "👑 BOSS" : "MEMBER"}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: "#9ca3af" }}>
                    หน้า {u.activeTab} {u.guildName ? `· เซิร์ฟเวอร์ ${u.guildName}` : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {!compact && data && (
        <>
          {/* 1. Live System Checks */}
          <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
            {data.checks.map(item => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 12,
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.03)",
                  border: `1px solid ${
                    item.status === "operational"
                      ? "rgba(16, 185, 129, 0.25)"
                      : item.status === "degraded"
                        ? "rgba(245, 158, 11, 0.35)"
                        : "rgba(239, 68, 68, 0.35)"
                  }`,
                }}
              >
                <div style={{ marginTop: 2 }}>
                  {item.status === "operational" ? (
                    <CheckCircle2 size={18} color="#10b981" />
                  ) : item.status === "degraded" ? (
                    <AlertTriangle size={18} color="#f59e0b" />
                  ) : (
                    <XCircle size={18} color="#ef4444" />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 13 }}>{item.name}</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background:
                          item.status === "operational"
                            ? "rgba(16,185,129,0.14)"
                            : item.status === "degraded"
                              ? "rgba(245,158,11,0.14)"
                              : "rgba(239,68,68,0.14)",
                        color:
                          item.status === "operational"
                            ? "#6ee7b7"
                            : item.status === "degraded"
                              ? "#fcd34d"
                              : "#fca5a5",
                      }}
                    >
                      {item.status === "operational" ? "พร้อมใช้งาน" : item.status === "degraded" ? "มีข้อจำกัด/จุดที่ต้องดู" : "พบปัญหา"}
                    </span>
                  </div>
                  <p style={{ fontSize: 12, color: "#9ca3af", marginTop: 4, lineHeight: 1.5 }}>{item.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {/* 2. What NEXA / J.A.R.V.I.S. AI Can Do */}
          <div style={{ marginTop: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <Sparkles size={16} color="#b2ff5a" />
              <strong style={{ fontSize: 14 }}>ความสามารถของ NEXA J.A.R.V.I.S. ใน Discord &amp; Web</strong>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {data.capabilities.map(cap => (
                <div
                  key={cap.title}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "rgba(178, 255, 90, 0.04)",
                    border: "1px solid rgba(178, 255, 90, 0.14)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                    <Cpu size={14} color="#b2ff5a" />
                    <strong style={{ fontSize: 12.5 }}>{cap.title}</strong>
                  </div>
                  <p style={{ fontSize: 11.5, color: "#9ca3af", lineHeight: 1.5 }}>{cap.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 3. In Development */}
          <div style={{ marginTop: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <Wrench size={16} color="#38bdf8" />
              <strong style={{ fontSize: 14 }}>ส่วนที่กำลังพัฒนาอยู่ (Roadmap)</strong>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {data.inDevelopment.map(dev => (
                <div
                  key={dev.title}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 14px",
                    borderRadius: 9,
                    background: "rgba(56, 189, 248, 0.05)",
                    border: "1px solid rgba(56, 189, 248, 0.16)",
                    fontSize: 12.5,
                  }}
                >
                  <span>{dev.title}</span>
                  <span style={{ fontSize: 11, color: "#7dd3fc", fontWeight: 600, whiteSpace: "nowrap" }}>{dev.progress}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
