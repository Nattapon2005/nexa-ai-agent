import { config } from "dotenv";
config({path:"../../.env.local"});
config({path:"../../.env"});
config({path:".env.local"});
config({path:".env"});
import { PermissionFlagsBits, REST, Routes, SlashCommandBuilder } from "discord.js";

export const slashCommandsJson = [
  new SlashCommandBuilder().setName("play").setDescription("Search a song or play a YouTube/Apple Music link").addStringOption(x => x.setName("query").setDescription("Song, artist, or link").setRequired(true)),
  ...["pause","resume","skip","previous","stop","queue","nowplaying","shuffle","clear","leave","status"].map(name => new SlashCommandBuilder().setName(name).setDescription(`${name} music or show status`)),
  new SlashCommandBuilder().setName("join").setDescription("Join a voice channel").addChannelOption(x => x.setName("channel").setDescription("Specific voice channel to join (optional)")),
  new SlashCommandBuilder().setName("volume").setDescription("Set volume").addIntegerOption(x => x.setName("percent").setDescription("0–100").setMinValue(0).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder().setName("loop").setDescription("Set loop mode").addStringOption(x => x.setName("mode").setDescription("Loop mode").setRequired(true).addChoices({name:"Off",value:"off"},{name:"Song",value:"song"},{name:"Queue",value:"queue"})),
  new SlashCommandBuilder().setName("remove").setDescription("Remove a queued song").addIntegerOption(x => x.setName("position").setDescription("Queue position").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("skipto").setDescription("Jump directly to a song position in the queue").addIntegerOption(x => x.setName("position").setDescription("Queue position (1, 2, 3...)").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("move").setDescription("Move a song from one queue position to another").addIntegerOption(x => x.setName("from").setDescription("Current position").setMinValue(1).setRequired(true)).addIntegerOption(x => x.setName("to").setDescription("New position").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("lyrics").setDescription("แสดงเนื้อเพลงของเพลงที่กำลังเล่นอยู่ตอนนี้"),
  new SlashCommandBuilder().setName("247").setDescription("เปิด/ปิดโหมดให้บอท NEXA เฝ้าห้องเสียงตลอด 24/7"),
  new SlashCommandBuilder().setName("fairqueue").setDescription("เปิด/ปิดโหมดคิวยุติธรรม (Round-Robin สลับเพลงของแต่ละคนไม่ให้คนเดียวแย่งคิว)"),
  new SlashCommandBuilder().setName("voteskip").setDescription("โหวตข้ามเพลงปัจจุบันเมื่อมีคนฟังหลายคนในห้องเสียง"),
  new SlashCommandBuilder()
    .setName("playlist")
    .setDescription("บันทึก โหลด หรือจัดการเพลย์ลิสต์ส่วนตัวและของเซิร์ฟเวอร์")
    .addSubcommand(s => s.setName("save").setDescription("บันทึกคิวเพลงปัจจุบันเป็นเพลย์ลิสต์").addStringOption(o => o.setName("name").setDescription("ชื่อเพลย์ลิสต์").setRequired(true)))
    .addSubcommand(s => s.setName("load").setDescription("โหลดเพลย์ลิสต์ที่บันทึกไว้เข้าคิว").addStringOption(o => o.setName("name").setDescription("ชื่อเพลย์ลิสต์").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("ดูรายชื่อเพลย์ลิสต์ทั้งหมดที่บันทึกไว้"))
    .addSubcommand(s => s.setName("delete").setDescription("ลบเพลย์ลิสต์ที่บันทึกไว้").addStringOption(o => o.setName("name").setDescription("ชื่อเพลย์ลิสต์").setRequired(true))),
  new SlashCommandBuilder().setName("invite").setDescription("รับลิงก์เชิญบอท NEXA เข้าเซิร์ฟเวอร์ (สิทธิ์ปลอดภัย ไม่ขอผู้ดูแลระบบ)"),
  new SlashCommandBuilder().setName("ai").setDescription("พูดคุยกับ J.A.R.V.I.S. / NEXA AI เหมือน ChatGPT").addStringOption(x => x.setName("question").setDescription("พิมพ์ข้อความหรือคำสั่งของคุณ").setRequired(true)),
  new SlashCommandBuilder().setName("jarvis").setDescription("เปิดแผงควบคุม J.A.R.V.I.S. (เช็คคนออนไลน์, รับยศ, ซ่อมระบบ, สถานะเซิร์ฟเวอร์)"),
  new SlashCommandBuilder().setName("online").setDescription("เช็คว่าตอนนี้ใครกำลังออนไลน์และใช้งานเว็บ NEXA อยู่"),
  new SlashCommandBuilder().setName("role").setDescription("รับยศหรือสลับยศพิเศษในเซิร์ฟเวอร์อัตโนมัติ").addStringOption(x => x.setName("badge").setDescription("เลือกยศที่ต้องการรับ").setRequired(true).addChoices(
    { name: "🎧 NEXA DJ (ผู้ควบคุมเพลง)", value: "dj" },
    { name: "🎵 Music Lover (สายฟังเพลง)", value: "music" },
    { name: "🤖 AI Explorer (ผู้ใช้งาน J.A.R.V.I.S.)", value: "vip" },
  )),
  new SlashCommandBuilder().setName("time").setDescription("Time in a city").addStringOption(x => x.setName("city").setDescription("Bangkok, Tokyo, or London").setRequired(true)),
  new SlashCommandBuilder().setName("voice").setDescription("Admin voice search settings").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).addSubcommand(x=>x.setName("enable").setDescription("Allow one-shot voice search with /listen")).addSubcommand(x=>x.setName("disable").setDescription("Disable voice search")).addSubcommand(x=>x.setName("status").setDescription("Show voice search status")),
  new SlashCommandBuilder().setName("listen").setDescription("Speak your next song request in voice channel"),
].map(x => x.toJSON());

const isMain = process.argv[1]?.endsWith("register.ts") || process.argv[1]?.endsWith("register.js");
if (isMain) {
  const token = process.env.DISCORD_TOKEN, clientId = process.env.DISCORD_CLIENT_ID;
  if (!token || !clientId) throw new Error("Set DISCORD_TOKEN and DISCORD_CLIENT_ID");
  await new REST({version:"10"}).setToken(token).put(Routes.applicationCommands(clientId), {body:slashCommandsJson});
  console.log(`Registered ${slashCommandsJson.length} commands`);
}
