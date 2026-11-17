import type { Metadata } from "next";
import "./globals.css";
import "./chat.css";
import "./workspace.css";
import "./music-modes.css";
import "./listening-polish.css";
export const metadata: Metadata = {title:"NEXA — Discord Music & AI",description:"Control your Discord music bot"};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
