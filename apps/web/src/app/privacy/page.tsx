import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy - NEXA AI Companion",
  description: "Privacy Policy and Data Protection Practices for NEXA Discord Bot & Web Dashboard.",
};

export default function PrivacyPage() {
  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "48px 24px", color: "#e2e8f0", fontFamily: "sans-serif" }}>
      <header style={{ marginBottom: 32 }}>
        <Link href="/" style={{ color: "#22c55e", textDecoration: "none", fontSize: "0.95rem" }}>
          &larr; Back to NEXA Dashboard
        </Link>
        <h1 style={{ fontSize: "2rem", fontWeight: 700, marginTop: 16, color: "#ffffff" }}>Privacy Policy</h1>
        <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>Last updated: November 2026</p>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 24, lineHeight: 1.7, fontSize: "1rem" }}>
        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>1. Data Collection</h2>
          <p>
            NEXA collects minimal data required to provide its services. When you log in via Discord OAuth, we access your public Discord profile (User ID, username, and avatar) and the list of Discord servers you belong to in order to display relevant server dashboards.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>2. Audio Data</h2>
          <p>
            Voice and audio data received during music playback or voice AI interactions are processed in real-time in memory and are never recorded, stored permanently, or shared with third parties.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>3. Data Retention and Security</h2>
          <p>
            We retain session tokens strictly for the duration of your active login. You may revoke access at any time through your Discord Authorized Apps settings.
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.25rem", color: "#38bdf8", marginBottom: 8 }}>4. Contact</h2>
          <p>
            For questions regarding this privacy policy or to request data removal, please contact the developer via Discord or the official repository.
          </p>
        </section>
      </div>
    </div>
  );
}
