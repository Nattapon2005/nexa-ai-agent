import { config } from "dotenv";
config({path:".env.local"});
const id = process.env.DISCORD_CLIENT_ID;
const secret = process.env.DISCORD_CLIENT_SECRET;
if (!id || !secret) throw new Error("Discord client ID or client secret is missing");
if (secret === process.env.DISCORD_TOKEN) {
  console.error("DISCORD_CLIENT_SECRET is set to the bot token; use the OAuth2 Client Secret instead.");
  process.exit(1);
}
// A deliberately invalid code tests client authentication without issuing tokens.
const response = await fetch("https://discord.com/api/v10/oauth2/token", {
  method:"POST",
  headers:{"Content-Type":"application/x-www-form-urlencoded"},
  body:new URLSearchParams({client_id:id,client_secret:secret,grant_type:"authorization_code",code:"nexa-invalid-diagnostic-code",redirect_uri:new URL("/api/auth/callback/discord",process.env.NEXTAUTH_URL ?? "http://localhost:3000").toString()}),
  signal:AbortSignal.timeout(10000)
});
const result = await response.json();
const error = typeof result.error === "string" ? result.error : "unexpected_response";
console.log(`Discord OAuth client check: HTTP ${response.status}, ${error}`);
if (error === "invalid_client") process.exitCode = 1;
