import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./chat.css";
import "./workspace.css";
import "./music-modes.css";
import "./listening-polish.css";
import CookieBanner from "@/components/CookieBanner";

const siteUrl = process.env.NEXTAUTH_URL || "https://nexamusic.duckdns.org";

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
    default: "NEXA Studio — กำลังอยู่ในระหว่างการพัฒนา (Under Development)",
    template: "%s | NEXA Studio",
  },
  description:
    "NEXA Studio — ระบบแดชบอร์ดและผู้ช่วยอัจฉริยะ กำลังอยู่ในช่วงพัฒนา (Under Development) ติดตามอัปเดตและพร้อมใช้งานเร็วๆ นี้",
  applicationName: "NEXA Studio",
  keywords: [
    "NEXA",
    "NEXA Studio",
    "Under Development",
    "Dashboard",
    "Music Bot",
    "Discord",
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
    title: "NEXA Studio",
    description:
      "ระบบแดชบอร์ด NEXA Studio กำลังอยู่ในช่วงพัฒนา (Under Development)",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "NEXA Studio — Web Dashboard (Under Development)",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEXA Studio",
    description:
      "ระบบแดชบอร์ด NEXA Studio กำลังอยู่ในช่วงพัฒนา (Under Development)",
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
      <body>
        {children}
        <CookieBanner />
      </body>
    </html>
  );
}
