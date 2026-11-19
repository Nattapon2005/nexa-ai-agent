"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, PlusCircle, X } from "lucide-react";
import { adminNav, workspaceNav } from "./navigation";

type Props = {
  adminMode: boolean;
  tab: string;
  onNavigate: (label: string) => void;
  open: boolean;
  onClose: () => void;
  signedIn: boolean;
  name: string;
};

export default function Sidebar({ adminMode, tab, onNavigate, open, onClose, signedIn, name }: Props) {
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1001px)");
    const changed = () => { if (desktop.matches) onClose(); };
    desktop.addEventListener("change", changed);
    return () => desktop.removeEventListener("change", changed);
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    aside.current?.querySelector<HTMLElement>("button, a")?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key !== "Tab") return;
      const items = Array.from(aside.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? []);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener("keydown", keydown);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [open, onClose]);
  return (
    <>
      {open && (
        <button type="button" className="sidebar-backdrop" aria-label="Close navigation" tabIndex={-1} onClick={onClose} />
      )}
      <aside
        ref={aside}
        id="workspace-navigation"
        className={`sidebar ${open ? "drawer-open" : ""}`}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-label={adminMode ? "Administration navigation" : "Workspace navigation"}
      >
        <button type="button" className="drawer-close" aria-label="Close navigation" onClick={onClose}>
          <X size={20} />
        </button>
        <div className="sidebar-label">{adminMode ? "ADMINISTRATION" : "WORKSPACE"}</div>
        <nav>
          {(adminMode ? adminNav : workspaceNav).map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              className={`nav-item ${tab === label ? "active" : ""}`}
              aria-current={tab === label ? "page" : undefined}
              onClick={() => {
                onNavigate(label);
                onClose();
              }}
            >
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
        </nav>
        {adminMode ? (
          <Link className="back-to-nexa" href="/dashboard"><ArrowLeft size={17} />Back to NEXA</Link>
        ) : (
          <a
            className="nav-item"
            href="https://discord.com/oauth2/authorize?client_id=1432284178879090750&permissions=279176400128&scope=bot%20applications.commands"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              marginTop: "auto",
              marginBottom: 12,
              background: "rgba(178, 255, 90, 0.1)",
              border: "1px solid rgba(178, 255, 90, 0.3)",
              color: "#b2ff5a",
              textDecoration: "none",
              fontWeight: 700,
            }}
          >
            <PlusCircle size={18} />
            <span>เชิญบอท NEXA</span>
          </a>
        )}
        <div className="sidebar-bottom">
          <span className={`connection-dot ${signedIn ? "connected" : ""}`} />
          {signedIn ? name : "Welcome to NEXA"}
          <div className="sidebar-caption">
            {adminMode ? "Your community, thoughtfully managed." : "Your music. Your community."}
          </div>
        </div>
      </aside>
    </>
  );
}
