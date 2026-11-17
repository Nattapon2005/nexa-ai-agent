"use client";

import { useEffect, useRef, useState } from "react";
import { Disc3, ListMusic, Music2, Pause, Play, Plus, Repeat1, Repeat2, Search, SkipForward, Square, Volume2 } from "lucide-react";
import type { Track } from "@nexa/shared";
import { spotifyEmbedFromUrl } from "@/lib/spotify-embed";
import { nextPreview, nextRepeatMode, type PreviewRepeatMode } from "@/lib/browser-queue";

const duration = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export type BrowserPlayerAction = {
  action: "play" | "pause" | "resume" | "skip" | "stop" | "volume";
  track?: Track;
  value?: number;
  timestamp: number;
};

export default function PersonalPlayer({ query, results, loading, onSearch, actionSignal }: {
  query: string; results: Track[]; loading: boolean; onSearch: (value: string) => void;
  actionSignal?: BrowserPlayerAction | null;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<Track[]>([]);
  const currentRef = useRef<Track | null>(null);
  const lastTrackRef = useRef<Track | null>(null);
  const repeatRef = useRef<PreviewRepeatMode>("off");
  const [queue, setQueue] = useState<Track[]>([]);
  const [current, setCurrent] = useState<Track | null>(null);
  const [lastTrack, setLastTrack] = useState<Track | null>(null);
  const [repeatMode, setRepeatMode] = useState<PreviewRepeatMode>("off");
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(70);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState("");
  const [spotifyInput, setSpotifyInput] = useState("");
  const [spotifyUrl, setSpotifyUrl] = useState<string | null>(null);
  const [youtubeId, setYoutubeId] = useState<string | null>(null);

  function playTrack(track: Track) {
    if (track.source === "youtube") {
      audio.current?.pause(); setPlaying(false); setCurrent(null); currentRef.current = null;
      lastTrackRef.current = track; setLastTrack(track);
      setSpotifyUrl(null); setYoutubeId(track.id); setError("");
      return;
    }
    const player = audio.current;
    if (!player) return;
    setSpotifyUrl(null);
    setYoutubeId(null);
    player.pause();
    player.src = track.streamUrl;
    player.currentTime = 0;
    setPosition(0);
    currentRef.current = track;
    lastTrackRef.current = track;
    setCurrent(track);
    setLastTrack(track);
    setError("");
    void player.play().then(() => setPlaying(true)).catch(() => {
      setPlaying(false);
      setError("Could not play this preview. Try another track or check your connection.");
    });
  }
  function next(reason: "skip" | "ended" = "skip") {
    const decision = nextPreview(currentRef.current, queueRef.current, repeatRef.current, reason);
    if (decision.replayCurrent && audio.current) {
      audio.current.currentTime = 0;
      setPosition(0);
      void audio.current.play().then(() => setPlaying(true)).catch(() => {
        setPlaying(false);
        setError("Could not replay this preview. Try another track or check your connection.");
      });
      return;
    }
    queueRef.current = decision.queue;
    setQueue(decision.queue);
    if (decision.next) playTrack(decision.next);
    else {
      audio.current?.pause();
      currentRef.current = null;
      setPlaying(false);
      setCurrent(null);
      setPosition(0);
    }
  }
  function cycleRepeat() {
    const mode = nextRepeatMode(repeatRef.current);
    repeatRef.current = mode;
    setRepeatMode(mode);
  }
  function add(track: Track, queueOnly = false) {
    if (!queueOnly || (!current && !youtubeId)) {
      playTrack(track);
    } else {
      queueRef.current = [...queueRef.current, track];
      setQueue(queueRef.current);
    }
  }
  function toggle() {
    if (!current) {
      if (lastTrackRef.current) playTrack(lastTrackRef.current);
      return;
    }
    if (!audio.current) return;
    if (audio.current.paused) void audio.current.play().then(() => setPlaying(true)).catch(() => setError("Playback was blocked. Press play again."));
    else { audio.current.pause(); setPlaying(false); }
  }
  function stop() {
    audio.current?.pause();
    if (audio.current) {
      audio.current.currentTime = 0;
    }
    // Stop playback while keeping current song on screen so user can see it and replay
    setPlaying(false);
    setPosition(0);
  }
  function openSpotify() {
    const embed = spotifyEmbedFromUrl(spotifyInput || query);
    if (!embed) { setError("Paste a Spotify track, album, or playlist link from open.spotify.com."); return; }
    audio.current?.pause(); setPlaying(false); setCurrent(null); currentRef.current = null; setError("");
    setYoutubeId(null);
    setSpotifyUrl(embed.url);
  }
  useEffect(() => {
    const player = new Audio();
    player.preload = "auto";
    player.volume = 0.7;
    audio.current = player;
    player.onended = () => next("ended");
    player.onerror = () => { setPlaying(false); setError("The preview stream stopped. Check your connection or try another track."); };
    player.ontimeupdate = () => setPosition(player.currentTime);
    return () => { player.pause(); player.removeAttribute("src"); player.load(); audio.current = null; };
  // The audio element is created once; queueRef holds the latest queue for onended.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!actionSignal) return;
    if (actionSignal.action === "play" && actionSignal.track) {
      playTrack(actionSignal.track);
    } else if (actionSignal.action === "pause") {
      audio.current?.pause();
      setPlaying(false);
    } else if (actionSignal.action === "resume") {
      if (audio.current && currentRef.current) {
        void audio.current.play().then(() => setPlaying(true)).catch(() => {});
      } else if (lastTrackRef.current) {
        playTrack(lastTrackRef.current);
      }
    } else if (actionSignal.action === "skip") {
      next();
    } else if (actionSignal.action === "stop") {
      stop();
    } else if (actionSignal.action === "volume" && typeof actionSignal.value === "number") {
      const clamped = Math.min(100, Math.max(0, actionSignal.value));
      setVolume(clamped);
      if (audio.current) audio.current.volume = clamped / 100;
    }
  }, [actionSignal?.timestamp]);

  const spotifyQuery = spotifyEmbedFromUrl(query);
  return <div className="personal-player">
    <section className="personal-intro"><div className="personal-intro-icon"><HeadphonesIcon /></div><div><span className="section-kicker">LISTEN HERE</span><h2>Your browser is the player.</h2><p>Listen without choosing a Discord server or joining a voice channel. This session plays only on this device.</p></div></section>

    <section className="personal-card personal-now" aria-label="Browser playback and queue">
      <div className="personal-now-heading"><div className="personal-cover">{current?.artwork ? <img src={current.artwork} alt=""/> : <Music2 size={30}/>}</div><div><span className="section-kicker">NOW PLAYING · THIS DEVICE</span><h2>{current?.title ?? (spotifyUrl ? "Listening with Spotify" : youtubeId ? "Listening with YouTube" : "Your next favorite awaits")}</h2><p>{current ? `${current.artist} · 30-second preview` : spotifyUrl || youtubeId ? "Use the embedded player's controls below." : "Find a song below to start listening."}</p></div></div>
      <input className="personal-seek" aria-label="Seek preview" type="range" min="0" max={current ? current.durationMs / 1000 : 30} step="0.1" value={current ? Math.min(position,current.durationMs / 1000) : 0} disabled={!current} onChange={event => { const value=Number(event.target.value); if(audio.current) audio.current.currentTime=value; setPosition(value); }}/>
      <div className="personal-controls">
        <button type="button" disabled={!current && !lastTrack} onClick={toggle} aria-label={playing ? "Pause preview" : "Play preview"} className="play-button">
          {playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
        </button>
        <button type="button" disabled={!current && !queue.length} onClick={() => next()} aria-label="Next preview"><SkipForward size={20} /></button>
        <button type="button" disabled={!current && !queue.length && !youtubeId} onClick={stop} aria-label="Stop browser playback"><Square size={18} /></button>
        <button
          type="button"
          className={`repeat-control ${repeatMode !== "off" ? "active-control" : ""}`}
          onClick={cycleRepeat}
          aria-label={`Repeat previews: ${repeatMode === "song" ? "One" : repeatMode === "queue" ? "Queue" : "Off"}`}
          aria-pressed={repeatMode !== "off"}
          title="Repeat previews: Off → One → Queue"
        >
          {repeatMode === "song" ? <Repeat1 size={18} /> : <Repeat2 size={18} />}
          <span>{repeatMode === "song" ? "One" : repeatMode === "queue" ? "Queue" : "Off"}</span>
        </button>
        <span className="personal-time">{duration(position * 1000)} / {current ? duration(current.durationMs) : "0:00"}</span>
        <label className="personal-volume">
          <Volume2 size={18} />
          <input type="range" aria-label="Browser volume" min="0" max="100" value={volume}
            onChange={event => {
              const value = Number(event.target.value);
              setVolume(value);
              if (audio.current) audio.current.volume = value / 100;
            }} />
        </label>
      </div>
      <div className="personal-queue"><ListMusic size={16}/><span>{queue.length ? `${queue.length} up next` : "Queue is empty"}</span>{queue.length > 0 && <button type="button" className="text-button" onClick={() => { queueRef.current = []; setQueue([]); }}>Clear queue</button>}</div>
      {queue.map((track, index) => <div className="personal-queue-item" key={`${track.id}-${index}`}><span>{index + 1}</span><strong>{track.title}</strong><small>{track.artist}</small></div>)}
    </section>

    <div className="personal-columns">
      <section className="personal-card"><div className="section-head compact"><div><span className="section-kicker">SPOTIFY</span><h2>Play from Spotify</h2></div></div>
        <p>Paste a Spotify song, album, or playlist link. Playback and availability are handled by Spotify in the player below.</p>
        <div className="spotify-link-row"><input aria-label="Spotify link" value={spotifyInput} onChange={event => setSpotifyInput(event.target.value)} onKeyDown={event => { if (event.key === "Enter") openSpotify(); }} placeholder="https://open.spotify.com/track/…" /><button className="primary" type="button" onClick={openSpotify}>Open player</button></div>
        {spotifyQuery && !spotifyInput && <button className="text-button" type="button" onClick={openSpotify}>Open the Spotify link from search</button>}
        {spotifyUrl ? <iframe key={spotifyUrl} className="spotify-frame" title="Spotify player" src={spotifyUrl} width="100%" height="352" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" /> : <div className="spotify-placeholder"><Disc3 size={34}/><strong>Spotify player</strong><span>Your Spotify link will open here.</span></div>}
        {spotifyUrl && <a className="spotify-open-link" href={spotifyUrl.replace("/embed/", "/")} target="_blank" rel="noopener noreferrer">Open this on Spotify ↗</a>}
      </section>

      <section className="personal-card"><div className="section-head compact"><div><span className="section-kicker">BROWSER MUSIC</span><h2>Search and listen</h2></div><span className="preview-badge">Previews + links</span></div>
        <p>Search songs for 30-second previews, or paste a YouTube link to open its full player here.</p>
        <label className="personal-search"><Search size={17}/><input aria-label="Search browser previews" value={query} onChange={event => onSearch(event.target.value)} placeholder="Song or artist name"/></label>
        {!query.trim() ? <div className="personal-empty"><Search size={27}/><strong>Find a song</strong><span>Type a title or artist in the search bar.</span></div> : spotifyQuery ? <p className="personal-empty">Use the Spotify player for this link.</p> : loading ? <p className="muted" role="status">Searching…</p> : results.length ? <div className="personal-results">{results.map(track => <button type="button" className="song-row" key={`${track.source}-${track.id}`} onClick={() => add(track, false)}><div className="song-cover">{track.artwork ? <img src={track.artwork} alt="" /> : <Music2 size={18}/>}</div><div><strong>{track.title}</strong><span>{track.artist}</span></div><span className="song-duration">{track.source === "itunes-preview" ? "0:30" : duration(track.durationMs)}</span><span className="row-add" title="Add to queue" onClick={e => { e.stopPropagation(); add(track, true); }}><Plus size={18} /></span></button>)}</div> : <div className="personal-empty"><Search size={27}/><strong>No playable preview found</strong><span>Try another song or paste a Spotify link.</span></div>}
      </section>
    </div>

    {youtubeId && <section className="personal-card"><div className="section-head compact"><div><span className="section-kicker">YOUTUBE</span><h2>Playing on this device</h2></div></div><iframe key={youtubeId} className="youtube-frame" title="YouTube player" src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&playsinline=1`} width="100%" height="360" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></section>}
    {error && <p role="status" className="notice">{error}</p>}
  </div>;
}

function HeadphonesIcon() { return <Music2 size={27}/>; }
