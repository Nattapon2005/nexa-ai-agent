export type SpotifyEmbed = { url: string; kind: "track" | "album" | "playlist"; id: string };

/** Only construct embeds from canonical Spotify content URLs. */
export function spotifyEmbedFromUrl(input: string): SpotifyEmbed | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "open.spotify.com") return null;
  const match = url.pathname.match(/^\/(?:intl-[a-z]{2}\/)?(track|album|playlist)\/([A-Za-z0-9]{22})\/?$/i);
  if (!match) return null;
  const kind = match[1]!.toLowerCase() as SpotifyEmbed["kind"];
  const id = match[2]!;
  return { kind, id, url: `https://open.spotify.com/embed/${kind}/${id}` };
}
