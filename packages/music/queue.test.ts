import { test } from "node:test";
import assert from "node:assert/strict";
import { GuildQueue, isUnofficialVariantQuery, scoreSoundCloudCandidate, scoreYouTubeSearchCandidate, youtubeVideoId } from "./src/index.ts";
import type { Track } from "@nexa/shared";
const track = (id: string): Track => ({id,title:`Song ${id}`,artist:"Artist",artwork:null,durationMs:30000,streamUrl:`https://example.com/${id}.mp3`,requestedBy:"u1",source:"itunes-preview"});

test("guild queues remain isolated and advance in order", () => {
  const a = new GuildQueue("guild-a"), b = new GuildQueue("guild-b");
  a.add(track("1")); a.add(track("2")); b.add(track("3"));
  assert.equal(a.advance()?.id,"2");
  assert.equal(b.state.current?.id,"3");
  assert.equal(a.state.previous[0]?.id,"1");
});

test("loop song replays; previous restores last song", () => {
  const queue = new GuildQueue("guild-a");
  queue.add(track("1")); queue.add(track("2")); queue.setLoop("song");
  assert.equal(queue.advance("ended")?.id,"1");
  assert.equal(queue.state.previous.length, 0);
  queue.setLoop("off");
  assert.equal(queue.advance("ended")?.id,"2");
  assert.equal(queue.back()?.id,"1");
});

test("queue repeat moves each finished song to the end of the queue", () => {
  const queue = new GuildQueue("guild-a");
  queue.add(track("1"));
  queue.add(track("2"));
  queue.setLoop("queue");
  assert.equal(queue.advance("ended")?.id, "2");
  assert.deepEqual(queue.state.upcoming.map(song => song.id), ["1"]);
  assert.equal(queue.advance("ended")?.id, "1");
  assert.deepEqual(queue.state.upcoming.map(song => song.id), ["2"]);
});

test("volume and removal reject invalid positions", () => {
  const queue = new GuildQueue("guild-a");
  assert.throws(()=>queue.setVolume(101));
  assert.equal(queue.remove(-1),undefined);
  queue.add(track("1")); queue.add(track("2"));
  assert.equal(queue.remove(0)?.id,"2");
});

test("YouTube links accept known hosts and reject lookalikes", () => {
  assert.equal(youtubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),"dQw4w9WgXcQ");
  assert.equal(youtubeVideoId("https://youtu.be/dQw4w9WgXcQ"),"dQw4w9WgXcQ");
  assert.equal(youtubeVideoId("https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ"),null);
  assert.equal(youtubeVideoId("http://youtube.com/watch?v=dQw4w9WgXcQ"),null);
});


test("pause and resume preserve elapsed time, including repeated commands", () => {
  const queue = new GuildQueue("guild-a");
  queue.add(track("1"));
  queue.state.startedAt = 1000;
  queue.pause(6000);
  queue.pause(8000);
  assert.equal(queue.state.pausedAt,6000);
  queue.resume(11000);
  assert.equal(queue.state.startedAt,6000);
  assert.equal(11000 - queue.state.startedAt!,5000);
  queue.resume(12000);
  assert.equal(queue.state.startedAt,6000);
  queue.stop();
  assert.equal(queue.state.pausedAt,null);
  assert.equal(queue.state.current,null);
  assert.equal(queue.state.upcoming.length,0);
});

test("pausing an empty player does not mark it paused", () => {
  const queue = new GuildQueue("guild-a");
  queue.pause();
  assert.equal(queue.state.paused,false);
});

test("official artist and topic tracks rank above covers, remixes, and sped-up edits", () => {
  const query = "ทรงอย่างแบด Paper Planes";
  assert.equal(isUnofficialVariantQuery(query), false);

  const officialTopic = scoreYouTubeSearchCandidate(
    { id: "abc12345678", title: "ทรงอย่างแบด (Bad Boy)", artist: "Paper Planes - Topic", durationMs: 214_000 },
    query,
  );
  const officialArtistMv = scoreYouTubeSearchCandidate(
    { id: "def12345678", title: "ทรงอย่างแบด (Bad Boy) - Paper Planes「Official MV」", artist: "genierock", durationMs: 245_000, isVerified: true },
    query,
  );
  const randomCover = scoreYouTubeSearchCandidate(
    { id: "cov12345678", title: "ทรงอย่างแบด - Paper Planes (Cover by Somchai)", artist: "Somchai Acoustic", durationMs: 210_000 },
    query,
  );
  const djRemix = scoreYouTubeSearchCandidate(
    { id: "rem12345678", title: "ทรงอย่างแบด สายย่อ 3ช่า เบสหนัก Sped Up", artist: "DJ Remix Club", durationMs: 220_000 },
    query,
  );

  assert.ok(officialTopic > randomCover + 100);
  assert.ok(officialArtistMv > randomCover + 80);
  assert.ok(officialTopic > djRemix + 150);
});

test("explicit cover or remix search allows requested variant", () => {
  const coverQuery = "Alone Pt II cover";
  assert.equal(isUnofficialVariantQuery(coverQuery), true);
  const coverCand = scoreYouTubeSearchCandidate(
    { id: "cov99999999", title: "Alan Walker - Alone, Pt. II (Acoustic Cover)", artist: "Indie Singer", durationMs: 185_000 },
    coverQuery,
  );
  assert.ok(coverCand > 100);
});

test("SoundCloud fallback scorer accepts full original tracks (even on unverified accounts or MV duration diff) while blocking covers and remixes", () => {
  const targetTitle = "Alan Walker & Ava Max - Alone, Pt. II (Official Music Video)";
  const targetArtist = "Alan Walker";
  const mvDurationMs = 245_000;

  const originalUnverified = scoreSoundCloudCandidate(
    {
      title: "AlanWalker_Ft_Ava_Max_-_Alone_Pt_II",
      duration: 194_494,
      user: { username: "abdo", verified: false },
      publisher_metadata: { artist: "Alan Walker Ft. Ava Max" },
    },
    targetTitle,
    targetArtist,
    mvDurationMs,
  );
  const coverVerified = scoreSoundCloudCandidate(
    {
      title: "Alan Walker & Ava Max - Alone, Pt. II (Cover) | Sapphire",
      duration: 182_773,
      user: { username: "SAPPHIRE", verified: true },
    },
    targetTitle,
    targetArtist,
    mvDurationMs,
  );
  const djRemix = scoreSoundCloudCandidate(
    {
      title: "Alan Walker & Ava Max - Alone, Pt. II (Slowking Remix)",
      duration: 177_191,
      user: { username: "Slowking", verified: false },
    },
    targetTitle,
    targetArtist,
    mvDurationMs,
  );

  assert.ok(originalUnverified < 85, `expected original song to pass (<85), got ${originalUnverified}`);
  assert.equal(coverVerified, 999);
  assert.equal(djRemix, 999);

  // Thai song check: NONT TANONT - โต๊ะริม (melt)
  const thaiOriginal = scoreSoundCloudCandidate(
    {
      title: "Nont Tanont - โต๊ะริม (Melt) (Lyrics)",
      duration: 247_000,
      user: { username: "เจ้าชาย แห่งพันธสัญญา", verified: false },
    },
    "NONT TANONT - โต๊ะริม (melt) [Official MV]",
    "LOVEiS+",
    299_000,
  );
  const thaiSpeedUp = scoreSoundCloudCandidate(
    {
      title: "โต๊ะริม - NONT TANONT ( speed up )",
      duration: 203_000,
      user: { username: "gboylooksogood", verified: false },
    },
    "NONT TANONT - โต๊ะริม (melt) [Official MV]",
    "LOVEiS+",
    299_000,
  );
  assert.ok(thaiOriginal < 85, `expected Thai original song to pass (<85), got ${thaiOriginal}`);
  assert.equal(thaiSpeedUp, 999);

  // Collab session title & Unicode stylized remix check
  const collabOriginal = scoreSoundCloudCandidate(
    {
      title: "อย่ามากกว่าฉันก็พอ_GAVIN:D & Violette Wautier",
      duration: 226_858,
      user: { username: "zhaocaicha", verified: false },
    },
    "GAVIN:D x Violette Wautier - อย่ามากกว่าฉันก็พอ [IN MY ROOM SESSION]",
    "GAVIN:D",
    227_000,
  );
  const studioSolo = scoreSoundCloudCandidate(
    {
      title: "อย่ามากกว่าฉันก็พอ [Official Visual Audio] - GAVIN D",
      duration: 242_648,
      user: { username: "whuduyuduhh", verified: false },
    },
    "GAVIN:D x Violette Wautier - อย่ามากกว่าฉันก็พอ [IN MY ROOM SESSION]",
    "GAVIN:D",
    227_000,
  );
  const stylizedRemix = scoreSoundCloudCandidate(
    {
      title: "GAVIN D x Violette Wautier - อย่ามากกว่าฉันก็พอ - 𝙉𝙚𝙬 𝙍𝙚𝙢𝙞𝙭 - 𝙋𝙧𝙞𝙫𝙖𝙩𝙚 𝙁𝙤𝙧",
      duration: 272_085,
      user: { username: "d1ez ดิวะ", verified: false },
    },
    "GAVIN:D x Violette Wautier - อย่ามากกว่าฉันก็พอ [IN MY ROOM SESSION]",
    "GAVIN:D",
    227_000,
  );
  assert.ok(collabOriginal < 85, `expected collab original to pass (<85), got ${collabOriginal}`);
  assert.ok(studioSolo < 85, `expected studio solo to pass (<85), got ${studioSolo}`);
  assert.equal(stylizedRemix, 999);

  // Bilibili CJK-subtitled upload with Japanese corner brackets 「Official MV」
  const biliSubtitled = scoreSoundCloudCandidate(
    {
      title: "[中字]GAVIN:D ft. BLVCKHEART - ได้แค่เดินมาส่ง (只能送你到这/The Last Walk)「Official MV」",
      duration: 276_000,
      user: { username: "做猫要做加菲猫", verified: false },
    },
    "GAVIN:D ft. BLVCKHEART - ได้แค่เดินมาส่ง (The Last Walk)「Official MV」",
    "GAVIN:D และ BLVCKHEART",
    276_000,
  );
  assert.ok(biliSubtitled < 85, `expected Bilibili subtitled full track to pass (<85), got ${biliSubtitled}`);
});
