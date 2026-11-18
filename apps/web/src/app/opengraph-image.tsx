import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "NEXA Studio — Autonomous AI Agent & High-Fidelity Audio Workspace";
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
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #050908 0%, #0b1913 48%, #070b10 100%)",
          color: "#f4f7f5",
          fontFamily: "sans-serif",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Ambient Glow Orbs */}
        <div
          style={{
            position: "absolute",
            top: "-140px",
            right: "-100px",
            width: "520px",
            height: "520px",
            borderRadius: "9999px",
            background: "radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(16,185,129,0) 70%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-180px",
            left: "-100px",
            width: "480px",
            height: "480px",
            borderRadius: "9999px",
            background: "radial-gradient(circle, rgba(178,255,90,0.18) 0%, rgba(178,255,90,0) 70%)",
          }}
        />

        {/* Top Header Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "58px",
                height: "58px",
                borderRadius: "16px",
                background: "linear-gradient(135deg, #b2ff5a 0%, #10b981 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#06120b",
                fontSize: "30px",
                fontWeight: 900,
                boxShadow: "0 10px 30px rgba(16,185,129,0.35)",
              }}
            >
              N
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  fontSize: "28px",
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  color: "#ffffff",
                }}
              >
                NEXA STUDIO
              </span>
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  letterSpacing: "0.2em",
                  color: "#10b981",
                }}
              >
                AI AGENT & AUDIO WORKSPACE
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "10px 20px",
              borderRadius: "999px",
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(16, 185, 129, 0.4)",
              color: "#a7f3d0",
              fontSize: "15px",
              fontWeight: 700,
              letterSpacing: "0.06em",
            }}
          >
            <div
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "999px",
                background: "#b2ff5a",
              }}
            />
            LIVE REAL-TIME SYNC • 24/7
          </div>
        </div>

        {/* Center Hero Typography */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            maxWidth: "980px",
            marginTop: "12px",
          }}
        >
          <div
            style={{
              fontSize: "62px",
              fontWeight: 900,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: "#ffffff",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <span>Autonomous AI Secretary</span>
            <span style={{ color: "#b2ff5a" }}>& High-Fidelity Music Engine.</span>
          </div>
          <div
            style={{
              fontSize: "24px",
              lineHeight: 1.45,
              color: "#9ca3af",
              maxWidth: "880px",
            }}
          >
            Real-time multi-server audio streaming, voice-activated control, long-term RAG memory, and intelligent workspace automation.
          </div>
        </div>

        {/* Bottom Feature Pills */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            width: "100%",
          }}
        >
          {[
            { title: "48kHz OggOpus", sub: "Zero-Lag Audio Stream" },
            { title: "Personal AI Brain", sub: "RAG & Long-Term Memory" },
            { title: "Voice Control", sub: "Thai & English Speech" },
            { title: "Multi-Server", sub: "Live Channel Selector" },
          ].map(item => (
            <div
              key={item.title}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "18px 22px",
                borderRadius: "16px",
                background: "rgba(255, 255, 255, 0.04)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
              }}
            >
              <span style={{ fontSize: "19px", fontWeight: 800, color: "#f3f4f6" }}>{item.title}</span>
              <span style={{ fontSize: "14px", color: "#10b981", fontWeight: 600 }}>{item.sub}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
