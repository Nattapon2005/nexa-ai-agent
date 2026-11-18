"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, RefreshCw, Sparkles, Wrench, XCircle } from "lucide-react";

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

export default function SystemStatusPanel() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadStatus() {
    setLoading(true);
    try {
      const res = await fetch("/api/system/status", { cache: "no-store" });
      if (res.ok) {
        setData((await res.json()) as StatusPayload);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  if (loading && !data) {
    return (
      <section className="panel system-status-panel" style={{ marginTop: 20 }}>
        <div className="panel-heading">
          <div>
            <h3>System Status & AI Capabilities</h3>
            <p>กำลังตรวจสอบสถานะระบบแบบเรียลไทม์...</p>
          </div>
        </div>
      </section>
    );
  }

  if (!data) return null;

  return (
    <section className="panel system-status-panel" style={{ marginTop: 20 }}>
      <div className="panel-heading" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <h3>สถานะระบบ &amp; ความสามารถของ NEXA AI</h3>
          <p>ตรวจสอบสถานะจริงของระบบ ปัญหาที่พบ และฟีเจอร์ที่กำลังพัฒนา</p>
        </div>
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

      {/* 2. What NEXA AI Can Do */}
      <div style={{ marginTop: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Sparkles size={16} color="#b2ff5a" />
          <strong style={{ fontSize: 14 }}>ความสามารถของ NEXA AI ในตอนนี้</strong>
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
    </section>
  );
}

