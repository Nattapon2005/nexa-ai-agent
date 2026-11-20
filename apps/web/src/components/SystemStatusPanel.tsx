"use client";

import { useEffect, useState } from "react";
import { Clock, RefreshCw, Users } from "lucide-react";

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
  const [onlineUsers, setOnlineUsers] = useState<PresenceUser[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(Boolean(userId));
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
        const payload = (await res.json()) as { users?: PresenceUser[]; count?: number; authenticated?: boolean };
        if (Array.isArray(payload.users)) {
          setOnlineUsers(payload.users);
        }
        if (typeof payload.count === "number") {
          setOnlineCount(payload.count);
        }
        if (typeof payload.authenticated === "boolean") {
          setIsAuthenticated(payload.authenticated);
        }
      }
    } catch {
      // ignore
    }
  }

  async function loadStatus() {
    setLoading(true);
    try {
      await sendPresenceAndFetch();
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

  return (
    <section className="panel system-status-panel" style={{ marginTop: 20 }}>
      <div className="panel-heading" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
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
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#f3f4f6" }}>
              ระบบติดตามผู้ใช้งานบนเว็บแบบเรียลไทม์ · สถานะระบบ · ผู้ช่วย AI ประจำเซิร์ฟเวอร์
            </h3>
          </div>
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

      {/* ผู้ที่กำลังออนไลน์และใช้งานเว็บอยู่ตอนนี้ */}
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
            <Users size={15} color="#10b981" />
            <strong style={{ fontSize: 13.5, color: "#f3f4f6" }}>
              ผู้ที่กำลังออนไลน์และใช้งานเว็บอยู่ตอนนี้ ({onlineCount || onlineUsers.length} คน)
            </strong>
          </div>
          <span style={{ fontSize: 11.5, color: "#6ee7b7" }}>อัปเดตสดอัตโนมัติทุก 15 วินาที</span>
        </div>

        {!isAuthenticated ? (
          <p style={{ fontSize: 12.5, color: "#9ca3af", margin: 0 }}>
            🔒 เพื่อคุ้มครองความเป็นส่วนตัวตามกฎหมาย PDPA รายชื่อสมาชิกจะแสดงเฉพาะผู้ที่เข้าสู่ระบบแล้วเท่านั้น (ขณะนี้มีผู้ใช้งานออนไลน์ {onlineCount} คน)
          </p>
        ) : onlineUsers.length === 0 ? (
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
    </section>
  );
}
