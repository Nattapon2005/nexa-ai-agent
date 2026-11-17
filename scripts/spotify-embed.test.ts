import { test } from "node:test";
import assert from "node:assert/strict";
import { spotifyEmbedFromUrl } from "../apps/web/src/lib/spotify-embed";

test("Spotify links produce only canonical Spotify iframe URLs", () => {
  const id = "0Lr4kGOYn9l83EjuK6cZFQ";
  assert.deepEqual(spotifyEmbedFromUrl(`https://open.spotify.com/track/${id}?si=abc`), { kind: "track", id, url: `https://open.spotify.com/embed/track/${id}` });
  assert.equal(spotifyEmbedFromUrl(`https://open.spotify.com.evil.test/track/${id}`), null);
  assert.equal(spotifyEmbedFromUrl(`http://open.spotify.com/track/${id}`), null);
  assert.equal(spotifyEmbedFromUrl(`https://open.spotify.com/embed/track/${id}`), null);
  assert.equal(spotifyEmbedFromUrl(`https://open.spotify.com/track/${id}/other`), null);
});
