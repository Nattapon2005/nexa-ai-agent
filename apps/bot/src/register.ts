import { config } from "dotenv";
config({path:"../../.env.local"});
config({path:"../../.env"});
config({path:".env.local"});
config({path:".env"});
import { PermissionFlagsBits, REST, Routes, SlashCommandBuilder } from "discord.js";

const commands = [
  new SlashCommandBuilder().setName("play").setDescription("Search a song or play a YouTube/Apple Music link").addStringOption(x => x.setName("query").setDescription("Song, artist, or link").setRequired(true)),
  ...["pause","resume","skip","previous","stop","queue","nowplaying","shuffle","clear","leave","status"].map(name => new SlashCommandBuilder().setName(name).setDescription(`${name} music or show status`)),
  new SlashCommandBuilder().setName("join").setDescription("Join a voice channel").addChannelOption(x => x.setName("channel").setDescription("Specific voice channel to join (optional)")),
  new SlashCommandBuilder().setName("volume").setDescription("Set volume").addIntegerOption(x => x.setName("percent").setDescription("0–100").setMinValue(0).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder().setName("loop").setDescription("Set loop mode").addStringOption(x => x.setName("mode").setDescription("Loop mode").setRequired(true).addChoices({name:"Off",value:"off"},{name:"Song",value:"song"},{name:"Queue",value:"queue"})),
  new SlashCommandBuilder().setName("remove").setDescription("Remove a queued song").addIntegerOption(x => x.setName("position").setDescription("Queue position").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("ai").setDescription("Ask Nexa").addStringOption(x => x.setName("question").setDescription("Your question").setRequired(true)),
  new SlashCommandBuilder().setName("time").setDescription("Time in a city").addStringOption(x => x.setName("city").setDescription("Bangkok, Tokyo, or London").setRequired(true))
  ,new SlashCommandBuilder().setName("voice").setDescription("Admin voice search settings").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).addSubcommand(x=>x.setName("enable").setDescription("Allow one-shot voice search with /listen")).addSubcommand(x=>x.setName("disable").setDescription("Disable voice search")).addSubcommand(x=>x.setName("status").setDescription("Show voice search status"))
  ,new SlashCommandBuilder().setName("listen").setDescription("Speak your next song request in voice channel")
].map(x => x.toJSON());

const token = process.env.DISCORD_TOKEN, clientId = process.env.DISCORD_CLIENT_ID;
if (!token || !clientId) throw new Error("Set DISCORD_TOKEN and DISCORD_CLIENT_ID");
await new REST({version:"10"}).setToken(token).put(Routes.applicationCommands(clientId), {body:commands});
console.log(`Registered ${commands.length} commands`);
