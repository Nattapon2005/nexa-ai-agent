"use client";

import { useEffect, useState, useCallback } from "react";
import { Check, PhoneOff, Radio, RefreshCw, Volume2, VolumeX } from "lucide-react";
import { Dropdown } from "./AccountControls";

export type ChannelInfo = {
  id: string;
  name: string;
  type: number;
  isVoice: boolean;
  position: number;
  isCurrent?: boolean;
};

type Props = {
  guildId: string;
  voiceChannelId: string | null;
  onSelectChannel: (channelId: string) => void;
  onLeaveChannel: () => void;
  disabled?: boolean;
};

export default function ChannelSelector({
  guildId,
  voiceChannelId,
  onSelectChannel,
  onLeaveChannel,
  disabled = false,
}: Props) {
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchChannels = useCallback(async () => {
    if (!guildId) {
      setChannels([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/guilds/${guildId}/channels`, { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Failed to fetch channels");
      }
      const data = await res.json();
      setChannels(data.voiceChannels ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading channels");
    } finally {
      setLoading(false);
    }
  }, [guildId]);

  useEffect(() => {
    void fetchChannels();
  }, [fetchChannels]);

  const activeChannel = channels.find(c => c.id === voiceChannelId);

  return (
    <Dropdown
      label="Select Discord voice channel"
      className="channel-dropdown server-dropdown"
      disabled={disabled || !guildId}
      trigger={
        <>
          {activeChannel ? (
            <Volume2 size={18} className="text-emerald-400 animate-pulse" />
          ) : voiceChannelId ? (
            <Volume2 size={18} className="text-cyan-400" />
          ) : (
            <VolumeX size={18} className="text-zinc-400" />
          )}
          <span className="server-name" title={activeChannel ? `In: ${activeChannel.name}` : "Choose voice channel"}>
            {activeChannel ? activeChannel.name : voiceChannelId ? "Voice Connected" : "Select Voice Channel"}
          </span>
          <span
            className={`connection-dot ${voiceChannelId ? "connected" : ""}`}
            title={voiceChannelId ? `Connected to ${activeChannel?.name ?? "voice"}` : "Bot is not in voice"}
          />
        </>
      }
    >
      {close => (
        <>
          <div className="dropdown-heading flex items-center justify-between">
            <span>VOICE CHANNELS</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">{channels.length}</span>
              <button
                type="button"
                className="p-1 text-zinc-400 hover:text-cyan-400 transition"
                title="Refresh channels"
                onClick={e => {
                  e.stopPropagation();
                  void fetchChannels();
                }}
              >
                <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          <div className="server-options max-h-60 overflow-y-auto">
            {loading && !channels.length ? (
              <p className="dropdown-empty">Loading voice channels…</p>
            ) : error && !channels.length ? (
              <p className="dropdown-empty text-red-400">{error}</p>
            ) : !channels.length ? (
              <p className="dropdown-empty">No voice channels found.</p>
            ) : (
              channels.map(channel => {
                const isSelected = channel.id === voiceChannelId;
                return (
                  <button
                    type="button"
                    key={channel.id}
                    className={`server-option ${isSelected ? "selected" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      onSelectChannel(channel.id);
                      close();
                    }}
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <Volume2 size={16} className={isSelected ? "text-emerald-400" : "text-zinc-400"} />
                      <div className="flex flex-col text-left truncate">
                        <strong className="truncate">{channel.name}</strong>
                        <small className="text-xs text-zinc-400">
                          {isSelected ? "Currently connected" : "Click to join"}
                        </small>
                      </div>
                    </div>
                    {isSelected && <Check size={16} className="text-emerald-400 shrink-0 ml-2" />}
                  </button>
                );
              })
            )}
          </div>

          {voiceChannelId && (
            <div className="pt-2 border-t border-zinc-800/80 mt-1">
              <button
                type="button"
                className="server-option text-red-400 hover:bg-red-500/10 hover:text-red-300 w-full flex items-center gap-2.5 justify-center py-2 rounded transition"
                onClick={() => {
                  onLeaveChannel();
                  close();
                }}
              >
                <PhoneOff size={15} />
                <span className="text-xs font-semibold">Disconnect / ออกจากห้องเสียง</span>
              </button>
            </div>
          )}

          <p className="dropdown-footnote">Bot will join and stream audio to this voice channel.</p>
        </>
      )}
    </Dropdown>
  );
}

