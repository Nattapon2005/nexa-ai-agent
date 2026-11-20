export type Track = {
  id: string;
  title: string;
  artist: string;
  artwork: string | null;
  durationMs: number;
  streamUrl: string;
  requestedBy: string;
  requestedByName?: string;
  source: "itunes-preview" | "youtube";
};

export type SkipVoteState = {
  trackId: string;
  voters: string[];
  required: number;
};

export type LoopMode = "off" | "song" | "queue";
export type PlayerState = {
  guildId: string;
  current: Track | null;
  upcoming: Track[];
  previous: Track[];
  paused: boolean;
  volume: number;
  loop: LoopMode;
  shuffle: boolean;
  fairQueue?: boolean;
  skipVotes?: SkipVoteState | null;
  startedAt: number | null;
  pausedAt?: number | null;
  voiceChannelId: string | null;
};
export type MusicAction =
  | "play"
  | "pause"
  | "resume"
  | "skip"
  | "previous"
  | "stop"
  | "volume"
  | "shuffle"
  | "loop"
  | "remove"
  | "clear"
  | "join_channel"
  | "leave_channel";

export type DiscordGuildChannel = {
  id: string;
  name: string;
  type: number;
  isVoice: boolean;
  position?: number;
};

export type MusicCommand = { guildId: string; action: MusicAction; track?: Track; value?: number | string; userId: string; userName?: string; voiceChannelId?: string; requestId?: string };

export function emptyState(guildId: string): PlayerState {
  return { guildId, current: null, upcoming: [], previous: [], paused: false, volume: 70, loop: "off", shuffle: false, startedAt: null, voiceChannelId: null };
}
