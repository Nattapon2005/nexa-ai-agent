import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./chat.css";
import "./workspace.css";
import "./music-modes.css";
import "./listening-polish.css";

const siteUrl = process.env.NEXTAUTH_URL || "https://nexa-ai-agent-pyhr.onrender.com";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#10b981",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "NEXA Studio — Autonomous AI Agent & High-Fidelity Audio Workspace",
    template: "%s | NEXA Studio",
  },
  description:
    "แพลตฟอร์มผู้ช่วยอัจฉริยะ NEXA AI Agent และสตูดิโอควบคุมระบบเสียงระดับไฮเอนด์แบบเรียลไทม์ รองรับการสั่งงานด้วยเสียง ความจำระยะยาว RAG และการจัดการคิวเพลงอัจฉริยะ",
  applicationName: "NEXA Studio",
  keywords: [
    "NEXA",
    "NEXA Studio",
    "AI Agent",
    "Personal AI Secretary",
    "Audio Workspace",
    "Music Controller",
    "RAG Knowledge Base",
    "Voice Control",
    "Next.js",
  ],
  authors: [{ name: "Nattapon Phliwan" }],
  creator: "Nattapon Phliwan",
  publisher: "NEXA Studio",
  category: "technology",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "th_TH",
    alternateLocale: ["en_US"],
    url: "/",
    siteName: "NEXA Studio",
    title: "NEXA Studio — Autonomous AI Agent & High-Fidelity Audio Workspace",
    description:
      "ผู้ช่วยอัจฉริยะ NEXA AI Agent พร้อมแดชบอร์ดควบคุมเพลงและระบบเสียงแบบเรียลไทม์ สั่งงานด้วยเสียง ภาษาธรรมชาติ และความจำระยะยาว RAG",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "NEXA Studio — Autonomous AI Agent & High-Fidelity Audio Workspace",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEXA Studio — Autonomous AI Agent & High-Fidelity Audio Workspace",
    description:
      "ผู้ช่วยอัจฉริยะ NEXA AI Agent พร้อมแดชบอร์ดควบคุมเพลงและระบบเสียงแบบเรียลไทม์ สั่งงานด้วยเสียงและความจำระยะยาว RAG",
    images: ["/twitter-image"],
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
