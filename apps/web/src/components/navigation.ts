import { Activity, Disc3, History, Home, ListMusic, Music2, Settings, Sparkles, Users } from "lucide-react";

export const workspaceNav = [
  { label: "Dashboard", href: "/dashboard", icon: Home },
  { label: "Music", href: "/music", icon: Music2 },
  { label: "Queue", href: "/queue", icon: ListMusic },
  { label: "AI Assistant", href: "/ai-assistant", icon: Sparkles },
  { label: "Servers", href: "/servers", icon: Disc3 },
  { label: "History", href: "/history", icon: History },
  { label: "Settings", href: "/settings", icon: Settings },
];

// Only expose administration features supported by the existing application.
export const adminNav = [
  { label: "Overview", href: "/admin", icon: Activity },
  { label: "Users", href: "/admin?section=users", icon: Users },
  { label: "Servers", href: "/admin?section=servers", icon: Disc3 },
  { label: "Music Activity", href: "/admin?section=activity", icon: Music2 },
];

export type Guild = { id: string; name: string; icon: string | null; isAdmin: boolean };
