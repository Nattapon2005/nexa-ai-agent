import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service - NEXA AI Companion",
  description: "Terms of Service and Usage Guidelines for NEXA Discord Bot & Web Dashboard.",
};

export default function TermsPage() {
  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "48px 24px", color: "#e2e8f0", fontFamily: "sans-serif" }}>
      <header style={{ marginBottom: 32 }}>
        <Link href="/" style={{ color: "#22c55e", textDecoration: "none", fontSize: "0.95rem" }}>
          &larr; Back to NEXA Dashboard
        </Link>
        <h1 style={{ fontSize: "2rem", fontWeight: 700, marginTop: 16, color: "#ffffff" }}>Terms of Service</h1>
        <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>Last updated: November 2026</p>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 24, lineHeight: 1.7, fontSize: "1rem" }}>
        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>1. Acceptance of Terms</h2>
          <p>
            By adding NEXA to your Discord server or using the NEXA Web Dashboard, you agree to comply with and be bound by these Terms of Service, Discord&apos;s Terms of Service, and Community Guidelines.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>2. Service Description</h2>
          <p>
            NEXA is a high-fidelity Discord music and AI assistant bot designed to provide music streaming, community tools, and conversational AI assistance. The service is provided &quot;as is&quot; without warranties of any kind.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>3. User Conduct</h2>
          <p>
            Users must not attempt to exploit, reverse engineer, or abuse the bot or web dashboard. Any actions intended to disrupt voice playback, bypass rate limits, or compromise server security are strictly prohibited.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>4. Termination</h2>
          <p>
            We reserve the right to suspend or terminate access to NEXA for any user or Discord guild violating these terms without prior notice.
          </p>
        </section>
      </div>
    </div>
  );
}
