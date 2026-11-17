import { config } from "dotenv";
config({path:".env.local"});
const expected = new URL("/api/auth/callback/discord", process.env.NEXTAUTH_URL ?? "http://localhost:3000").toString();
const response = await fetch("https://discord.com/api/v10/applications/@me", {
  headers:{Authorization:`Bot ${process.env.DISCORD_TOKEN}`},
  signal:AbortSignal.timeout(10000)
});
if (!response.ok) throw new Error(`Discord application check returned ${response.status}`);
const app = await response.json();
console.log(`Expected callback: ${expected}`);
console.log(`Registered redirects: ${Array.isArray(app.redirect_uris) ? JSON.stringify(app.redirect_uris) : "not included in bot API response"}`);
if (Array.isArray(app.redirect_uris) && !app.redirect_uris.includes(expected)) process.exitCode = 1;
