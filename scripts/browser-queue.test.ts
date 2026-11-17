import { test } from "node:test";
import assert from "node:assert/strict";
import type { Track } from "../packages/shared/src/index";
import { nextPreview, nextRepeatMode } from "../apps/web/src/lib/browser-queue";

const track = (id: string): Track => ({
  id, title: id, artist: "Artist", artwork: null, durationMs: 30000,
  streamUrl: `https://example.test/${id}`, requestedBy: "", source: "itunes-preview",
});

test("preview repeat cycles through off, one song, and queue", () => {
  assert.equal(nextRepeatMode("off"), "song");
  assert.equal(nextRepeatMode("song"), "queue");
  assert.equal(nextRepeatMode("queue"), "off");
});

test("one-song repeat replays only at natural end; skip advances", () => {
  const first = track("first");
  const second = track("second");
  assert.deepEqual(nextPreview(first, [second], "song", "ended"), {
    next: first, queue: [second], replayCurrent: true,
  });
  assert.deepEqual(nextPreview(first, [second], "song", "skip"), {
    next: second, queue: [], replayCurrent: false,
  });
});

test("queue repeat cycles played previews, including a single song", () => {
  const first = track("first");
  const second = track("second");
  assert.deepEqual(nextPreview(first, [second], "queue", "ended"), {
    next: second, queue: [first], replayCurrent: false,
  });
  assert.deepEqual(nextPreview(first, [], "queue", "ended"), {
    next: first, queue: [], replayCurrent: false,
  });
  assert.deepEqual(nextPreview(first, [], "off", "ended"), {
    next: null, queue: [], replayCurrent: false,
  });
});
