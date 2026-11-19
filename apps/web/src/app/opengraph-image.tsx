import { ImageResponse } from "next/og";

export const alt = "NEXA Studio — Web Dashboard (Under Development)";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "28px",
          background: "#08080c",
          fontFamily: "sans-serif",
          color: "#f5f5f6",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Ambient Glow */}
        <div
          style={{
            position: "absolute",
            top: "-100px",
            right: "15%",
            width: "500px",
            height: "400px",
            borderRadius: "9999px",
            background: "radial-gradient(circle, rgba(178,255,90,0.12) 0%, rgba(16,185,129,0.04) 50%, transparent 70%)",
          }}
        />

        {/* Window Container */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            borderRadius: "18px",
            border: "1px solid #27272e",
            background: "#0e0e13",
            overflow: "hidden",
            boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.7)",
          }}
        >
          {/* Top Window Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              height: "46px",
              padding: "0 20px",
              borderBottom: "1px solid #24242a",
              background: "#15151b",
            }}
          >
            {/* Traffic Lights */}
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#ef4444" }} />
              <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#eab308" }} />
              <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#10b981" }} />
            </div>

            {/* URL Address Bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "4px 24px",
                borderRadius: "8px",
                background: "#0b0b0f",
                border: "1px solid #27272e",
                color: "#9ca3af",
                fontSize: "13px",
                fontWeight: 500,
              }}
            >
              <span style={{ color: "#10b981" }}>🔒</span>
              <span>https://nexamusic.duckdns.org</span>
            </div>

            {/* Development Badge */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "4px 12px",
                borderRadius: "999px",
                background: "rgba(234, 179, 8, 0.15)",
                border: "1px solid rgba(234, 179, 8, 0.35)",
                color: "#fde047",
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.05em",
              }}
            >
              <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#eab308" }} />
              UNDER DEVELOPMENT
            </div>
          </div>

          {/* Window Body (Sidebar + Main Workspace) */}
          <div style={{ display: "flex", flex: 1, width: "100%", height: "calc(100% - 46px)" }}>
            {/* Left Sidebar */}
            <div
              style={{
                width: "240px",
                borderRight: "1px solid #24242a",
                background: "#0e0e13",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "20px 16px",
              }}
            >
              {/* Brand Header */}
              <div style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "10px",
                      background: "#b2ff5a",
                      color: "#0c1503",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 900,
                      fontSize: "20px",
                    }}
                  >
                    N
                  </div>
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <span style={{ fontSize: "16px", fontWeight: 800, letterSpacing: "0.05em", color: "#ffffff" }}>
                      NEXA STUDIO
                    </span>
                    <span style={{ fontSize: "11px", color: "#898994" }}>Web Dashboard</span>
                  </div>
                </div>

                {/* Nav Items */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "9px 14px",
                      borderRadius: "8px",
                      background: "#b2ff5a",
                      color: "#0c1503",
                      fontWeight: 700,
                      fontSize: "13px",
                    }}
                  >
                    <span>📊</span>
                    <span>Dashboard</span>
                  </div>
                  {["🤖 AI Assistant", "🎵 Music Studio", "📋 Queue & History", "⚙️ Settings"].map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "9px 14px",
                        borderRadius: "8px",
                        color: "#898994",
                        fontSize: "13px",
                        fontWeight: 500,
                      }}
                    >
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom Server Status */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  background: "#15151b",
                  border: "1px solid #24242a",
                }}
              >
                <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }} />
                <span style={{ fontSize: "12px", color: "#a7f3d0", fontWeight: 600 }}>Bot Online 24/7</span>
              </div>
            </div>

            {/* Main Content Area */}
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                background: "#0b0b0f",
                padding: "24px 32px",
                justifyContent: "space-between",
              }}
            >
              {/* Header Title */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span style={{ fontSize: "12px", fontWeight: 700, letterSpacing: "0.1em", color: "#898994" }}>
                  THE CONTROL ROOM / NEXA STUDIO
                </span>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: "30px", fontWeight: 800, color: "#ffffff" }}>Good to see you.</span>
                  {/* Under Development Pill */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "6px 16px",
                      borderRadius: "999px",
                      background: "rgba(178,255,90,0.1)",
                      border: "1px solid rgba(178,255,90,0.3)",
                      color: "#b2ff5a",
                      fontSize: "13px",
                      fontWeight: 600,
                    }}
                  >
                    <span>⚡ กำลังอยู่ในส่วนพัฒนา (Under Development)</span>
                  </div>
                </div>
              </div>

              {/* Center 2-Column Mockup Dashboard */}
              <div style={{ display: "flex", gap: "20px", marginTop: "14px", flex: 1 }}>
                {/* Music Player Mockup Card */}
                <div
                  style={{
                    flex: 1.1,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "20px",
                    borderRadius: "14px",
                    background: "#15151b",
                    border: "1px solid #27272e",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                    {/* Vinyl / Cover Art */}
                    <div
                      style={{
                        width: "74px",
                        height: "74px",
                        borderRadius: "12px",
                        background: "linear-gradient(135deg, #10b981 0%, #064e3b 100%)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "30px",
                        boxShadow: "0 8px 20px rgba(16, 185, 129, 0.25)",
                      }}
                    >
                      🎧
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "18px", fontWeight: 700, color: "#ffffff" }}>
                        NEXA High-Fidelity Audio
                      </span>
                      <span style={{ fontSize: "13px", color: "#10b981", fontWeight: 600 }}>
                        128kbps Studio Opus • EBU R128 Loudnorm
                      </span>
                      <span style={{ fontSize: "11px", color: "#898994" }}>
                        Voice Channel: General Lounge
                      </span>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", margin: "14px 0" }}>
                    <div
                      style={{
                        width: "100%",
                        height: "6px",
                        borderRadius: "999px",
                        background: "#24242a",
                        overflow: "hidden",
                        display: "flex",
                      }}
                    >
                      <div
                        style={{
                          width: "58%",
                          height: "100%",
                          background: "linear-gradient(90deg, #10b981, #b2ff5a)",
                          borderRadius: "999px",
                        }}
                      />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#898994" }}>
                      <span>02:14</span>
                      <span>03:48</span>
                    </div>
                  </div>

                  {/* Playback Controls */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingTop: "6px",
                      borderTop: "1px solid #24242a",
                    }}
                  >
                    <div style={{ display: "flex", gap: "14px", alignItems: "center" }}>
                      <span style={{ fontSize: "16px", color: "#898994" }}>⏮</span>
                      <div
                        style={{
                          width: "34px",
                          height: "34px",
                          borderRadius: "50%",
                          background: "#b2ff5a",
                          color: "#0c1503",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "14px",
                          fontWeight: 800,
                        }}
                      >
                        ⏸
                      </div>
                      <span style={{ fontSize: "16px", color: "#898994" }}>⏭</span>
                    </div>
                    <span style={{ fontSize: "12px", color: "#9ca3af" }}>🔊 Volume 100%</span>
                  </div>
                </div>

                {/* J.A.R.V.I.S. AI Card */}
                <div
                  style={{
                    flex: 0.9,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "20px",
                    borderRadius: "14px",
                    background: "#15151b",
                    border: "1px solid #27272e",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{ fontSize: "15px", fontWeight: 700, color: "#ffffff" }}>
                        🤖 J.A.R.V.I.S. Core
                      </span>
                      <span style={{ fontSize: "11px", color: "#10b981", fontWeight: 600 }}>● Online</span>
                    </div>

                    {/* Chat Bubble Mockup */}
                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: "10px",
                        background: "#1b1b23",
                        border: "1px solid #27272e",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <span style={{ fontSize: "11px", color: "#b2ff5a", fontWeight: 700 }}>Eiji (J.A.R.V.I.S.)</span>
                      <span style={{ fontSize: "12px", color: "#e5e7eb", lineHeight: 1.4 }}>
                        "พร้อมดูแลบอสและสมาชิกทุกคนในเซิร์ฟเวอร์ครับ"
                      </span>
                    </div>
                  </div>

                  {/* System Metrics */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      background: "#111116",
                      fontSize: "11px",
                      color: "#9ca3af",
                    }}
                  >
                    <span>Latency: 15ms</span>
                    <span style={{ color: "#10b981" }}>SSL Encrypted</span>
                  </div>
                </div>
              </div>

              {/* Bottom Notice */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginTop: "12px",
                  paddingTop: "10px",
                  borderTop: "1px solid #24242a",
                  fontSize: "12px",
                  color: "#6b7280",
                }}
              >
                <span>NEXA Studio © 2026 • Powered by Next.js &amp; Discord Gateway</span>
                <span style={{ color: "#9ca3af" }}>ระบบกำลังอยู่ในระหว่างการพัฒนาอย่างต่อเนื่อง</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
