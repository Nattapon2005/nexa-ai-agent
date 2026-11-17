import { config } from "dotenv";
config({path:".env.local"});
config({path:".env"});

const token = process.env.DISCORD_TOKEN;
const id = process.env.DISCORD_CLIENT_ID;
const secret = process.env.DISCORD_CLIENT_SECRET;
if (!token || !id || !secret) {
  console.error("Discord credentials incomplete");
  process.exitCode = 1;
} else {
  try {
    const response = await fetch("https://discord.com/api/v10/users/@me", {headers:{Authorization:`Bot ${token}`},signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw new Error(`Discord API returned ${response.status}`);
    const bot = await response.json();
    if (bot.id !== id) throw new Error("DISCORD_CLIENT_ID does not match the bot token");
    console.log(`Discord bot authenticated: ${bot.username} (${bot.id})`);
    const guildResponse = await fetch("https://discord.com/api/v10/users/@me/guilds", {headers:{Authorization:`Bot ${token}`},signal:AbortSignal.timeout(10000)});
    if (guildResponse.ok) {
      const guilds = await guildResponse.json();
      console.log(`Bot servers: ${guilds.length}`);
    } else console.log(`Bot server list unavailable (${guildResponse.status})`);
  } catch (error) { console.error(error instanceof Error ? error.message : "Discord check failed"); process.exitCode = 1; }
}
