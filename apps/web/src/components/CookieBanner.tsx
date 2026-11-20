"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

const CONSENT_KEY = "nexa.pdpa.cookie.acknowledged.v1";

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(CONSENT_KEY) !== "true") {
        setVisible(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function acknowledge() {
    try {
      localStorage.setItem(CONSENT_KEY, "true");
    } catch {}
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label="การแจ้งเตือนคุกกี้และความเป็นส่วนตัว (PDPA)"
      style={{
        position: "fixed",
        bottom: 96,
        right: 20,
        zIndex: 110,
        maxWidth: 400,
        width: "calc(100vw - 32px)",
        padding: "16px 18px",
        borderRadius: 16,
        background: "rgba(13, 20, 15, 0.96)",
        backdropFilter: "blur(16px)",
        border: "1px solid rgba(178, 255, 90, 0.28)",
        boxShadow: "0 18px 45px rgba(0, 0, 0, 0.6)",
        color: "#e5e7eb",
        fontSize: 13,
        lineHeight: 1.55,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, color: "#b2ff5a", fontWeight: 700 }}>
        <ShieldCheck size={17} />
        <span>ความเป็นส่วนตัวและคุกกี้ (PDPA)</span>
      </div>
      <p style={{ margin: "0 0 12px", color: "#cbd5e1", fontSize: 12.5 }}>
        เว็บไซต์ <strong>NEXA Studio</strong> ใช้เฉพาะคุกกี้ที่จำเป็นสำหรับการเข้าสู่ระบบผ่าน Discord OAuth2 และการจดจำการตั้งค่าเบราว์เซอร์เท่านั้น ไม่มีการติดตามโฆษณา{" "}
        <Link href="/privacy" style={{ color: "#6ee7b7", textDecoration: "underline" }}>
          อ่านนโยบายความเป็นส่วนตัว (PDPA)
        </Link>
      </p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button
          type="button"
          onClick={acknowledge}
          style={{
            background: "#b2ff5a",
            color: "#081204",
            border: "none",
            borderRadius: 999,
            padding: "7px 18px",
            fontWeight: 700,
            fontSize: 12.5,
            cursor: "pointer",
          }}
        >
          รับทราบและยอมรับ
        </button>
      </div>
    </aside>
  );
}

