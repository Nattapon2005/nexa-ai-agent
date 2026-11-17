import test from "node:test";
import assert from "node:assert/strict";
import { parseAICommand } from "@nexa/ai";
import { GuildQueue } from "@nexa/music";

test("NEXA AI accurately parses voice channel and server switching intents", () => {
  // Join channel commands (Thai & English)
  const cmd1 = parseAICommand("เข้าห้องเสียง ทั่วไป");
  assert.equal(cmd1?.type, "discord");
  assert.equal((cmd1 as any)?.action, "join_channel");
  assert.equal((cmd1 as any)?.channelName, "ทั่วไป");

  const cmd2 = parseAICommand("เน็กซ่า ย้ายไปห้องเสียง root ให้หน่อย");
  assert.equal(cmd2?.type, "discord");
  assert.equal((cmd2 as any)?.action, "join_channel");
  assert.equal((cmd2 as any)?.channelName, "root");

  const cmd3 = parseAICommand("join voice channel Gaming");
  assert.equal(cmd3?.type, "discord");
  assert.equal((cmd3 as any)?.action, "join_channel");
  assert.equal((cmd3 as any)?.channelName, "Gaming");

  // Leave channel commands
  const leaveCmd1 = parseAICommand("ออกจากห้องเสียง");
  assert.equal(leaveCmd1?.type, "discord");
  assert.equal((leaveCmd1 as any)?.action, "leave_channel");

  const leaveCmd2 = parseAICommand("disconnect voice");
  assert.equal(leaveCmd2?.type, "discord");
  assert.equal((leaveCmd2 as any)?.action, "leave_channel");

  // List channels
  const listCmd = parseAICommand("มีห้องเสียงอะไรบ้าง");
  assert.equal(listCmd?.type, "discord");
  assert.equal((listCmd as any)?.action, "list_channels");

  // Switch server
  const switchGuildCmd = parseAICommand("สลับไปดิส Nutto Server ให้หน่อย");
  assert.equal(switchGuildCmd?.type, "discord");
  assert.equal((switchGuildCmd as any)?.action, "switch_guild");
  assert.equal((switchGuildCmd as any)?.guildName, "Nutto Server");
});

test("Multi-guild queues remain completely isolated per server", () => {
  const guild1Queue = new GuildQueue("guild-alpha");
  const guild2Queue = new GuildQueue("guild-beta");

  const track1 = {
    id: "track-1",
    title: "Alpha Song",
    artist: "Artist A",
    artwork: null,
    durationMs: 180000,
    streamUrl: "https://example.com/stream-1",
    requestedBy: "user-1",
    source: "itunes-preview" as const,
  };

  const track2 = {
    id: "track-2",
    title: "Beta Song",
    artist: "Artist B",
    artwork: null,
    durationMs: 240000,
    streamUrl: "https://example.com/stream-2",
    requestedBy: "user-2",
    source: "itunes-preview" as const,
  };

  guild1Queue.add(track1);
  guild2Queue.add(track2);

  // In GuildQueue, the first added track becomes current
  assert.equal(guild1Queue.state.current?.title, "Alpha Song");
  assert.equal(guild2Queue.state.current?.title, "Beta Song");

  // Add another to guild1 to test upcoming isolation
  guild1Queue.add({ ...track1, id: "track-1-b", title: "Alpha Next" });
  assert.equal(guild1Queue.state.upcoming.length, 1);
  assert.equal(guild2Queue.state.upcoming.length, 0);

  // Advance guild 1, verify guild 2 is unaffected
  const nextTrack1 = guild1Queue.advance("ended");
  assert.equal(nextTrack1?.title, "Alpha Next");
  assert.equal(guild2Queue.state.current?.title, "Beta Song");
});
