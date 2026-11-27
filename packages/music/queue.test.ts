import { test } from "node:test";
import assert from "node:assert/strict";
import { GuildQueue, isUnofficialVariantQuery, scoreYouTubeSearchCandidate, youtubeVideoId } from "./src/index.ts";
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
