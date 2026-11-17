import { test } from "node:test";
import assert from "node:assert/strict";
import { GuildQueue, youtubeVideoId } from "./src/index.ts";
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
