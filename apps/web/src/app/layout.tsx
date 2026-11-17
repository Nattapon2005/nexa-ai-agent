import type { Metadata } from "next";
import "./globals.css";
import "./chat.css";
import "./workspace.css";
import "./music-modes.css";
import "./listening-polish.css";
export const metadata: Metadata = {
  title: "NEXA Studio — Personal AI & Audio Workspace",
  description: "Autonomous personal AI assistant and audio controller workspace",
  robots: { index: false, follow: false },
};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="th"><body>{children}</body></html>; }
