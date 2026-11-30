import React, { memo, useEffect, useState } from "react";
import {
  FileText,
  ListOrdered,
  Loader2,
  Maximize2,
  PanelRight,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Star,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { RepeatMode, Track } from "../types/music";
import { formatTime } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { ArtistLinks } from "./ArtistLinks";

interface ProgressScrubberProps {
  track: Track | null;
  duration: number;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  onSeek: (time: number) => void;
}

const ProgressScrubber: React.FC<ProgressScrubberProps> = ({
  track,
  duration,
  subscribeTime,
  onSeek,
}) => {
  const [currentTime, setCurrentTime] = useState(0);
  const [liveDur, setLiveDur] = useState(duration);

  useEffect(() => {
    setLiveDur(duration);
  }, [duration]);

  useEffect(() => {
    return subscribeTime((t, d) => {
      setCurrentTime(t);
      if (d > 0) setLiveDur(d);
    });
  }, [subscribeTime]);

  const maxDur = liveDur > 0 ? liveDur : track?.duration || 0;

  return (
    <div className="flex w-full items-center gap-2.5">
      <span className="font-mono-tabular w-9 text-right text-[11px] text-neutral-400">
        {formatTime(currentTime)}
      </span>
      <input
        type="range"
        min={0}
        max={maxDur > 0 ? maxDur : 100}
        step={0.5}
        value={Math.min(currentTime, maxDur || 100)}
        disabled={!track}
        aria-label="Seek progress"
        onChange={(e) => onSeek(Number(e.target.value))}
        className="aura-range flex-1 disabled:opacity-40"
      />
      <span className="font-mono-tabular w-9 text-[11px] text-neutral-400">
        {formatTime(maxDur)}
      </span>
    </div>
  );
};

interface DesktopPlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isFavorite: boolean;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (track: Track) => void;
  rightSidebarOpen?: boolean;
  onToggleRightSidebar?: () => void;
  onOpenFullPlayer: () => void;
  onOpenFullTab: (tab: "lyrics" | "eq" | "queue") => void;
  onSelectArtist?: (artistName: string) => void;
}

const DesktopPlayerBarInner: React.FC<DesktopPlayerBarProps> = ({
  track,
  isPlaying,
  isLoading,
  duration,
  volume,
  shuffle,
  repeatMode,
  isFavorite,
  subscribeTime,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  rightSidebarOpen = false,
  onToggleRightSidebar,
  onOpenFullPlayer,
  onOpenFullTab,
  onSelectArtist,
}) => {
  return (
    <footer className="hidden lg:grid grid-cols-12 items-center gap-4 border-t border-white/10 bg-[#1C1C1E]/85 backdrop-blur-xl px-4 py-2.5 shrink-0">
      {/* Left: Cover + Title + Favorite */}
      <div className="col-span-4 flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenFullPlayer}
          className="relative h-14 w-14 overflow-hidden rounded-lg bg-[#2C2C2E] shrink-0 group"
          aria-label="Buka Now Playing layar penuh"
        >
          <img
            src={track?.coverUrl || DEFAULT_COVER_IMAGE}
            alt={track ? track.title : "Spitifi"}
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
            }}
            className="h-full w-full object-cover object-center"
          />
          {isLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55">
              <Loader2 className="h-4 w-4 animate-spin text-[#FA243C]" />
            </div>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenFullPlayer}
            className="block max-w-full truncate text-left text-sm font-bold text-white hover:underline"
          >
            {track ? track.title : "Siap Memutar Musik"}
          </button>
          <div className="truncate text-xs text-[#8E8E93]">
            {track ? (
              <ArtistLinks artist={track.artist} onSelectArtist={onSelectArtist} />
            ) : (
              "Pilih lagu di Home, Cari, atau Koleksi Kamu"
            )}
          </div>
        </div>

        {track && (
          <button
            type="button"
            onClick={() => onToggleFavorite(track)}
            aria-label={isFavorite ? "Hapus dari favorit" : "Sukai lagu"}
            className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-300 hover:text-white shrink-0"
          >
            <Star
              className={`h-5 w-5 transition-colors ${
                isFavorite ? "fill-[#FA243C] text-[#FA243C]" : "text-neutral-400"
              }`}
            />
          </button>
        )}
      </div>

      {/* Center: Transport Controls + Isolated Progress Scrubber */}
      <div className="col-span-4 flex flex-col items-center gap-1.5">
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Acak antrean"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              shuffle ? "text-[#FA243C]" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Shuffle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            aria-label="Lagu sebelumnya"
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-200 hover:text-white"
          >
            <SkipBack className="h-4.5 w-4.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Jeda" : "Putar"}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95"
          >
            {isPlaying ? (
              <Pause className="h-4.5 w-4.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4.5 w-4.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Lagu berikutnya"
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-200 hover:text-white"
          >
            <SkipForward className="h-4.5 w-4.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Mode ulang: ${repeatMode}`}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              repeatMode !== "off" ? "text-[#FA243C]" : "text-neutral-400 hover:text-white"
            }`}
          >
            {repeatMode === "one" ? (
              <Repeat1 className="h-4 w-4" />
            ) : (
              <Repeat className="h-4 w-4" />
            )}
          </button>
        </div>

        <ProgressScrubber
          track={track}
          duration={duration}
          subscribeTime={subscribeTime}
          onSeek={onSeek}
        />
      </div>

      {/* Right: Lyrics, EQ, Queue, Volume, Fullscreen */}
      <div className="col-span-4 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => onOpenFullTab("lyrics")}
          title="Lirik Sinkron"
          aria-label="Buka Lirik"
          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:text-white"
        >
          <FileText className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onOpenFullTab("eq")}
          title="5-Band Equalizer"
          aria-label="Buka Equalizer"
          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:text-white"
        >
          <Sliders className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onOpenFullTab("queue")}
          title="Antrean Lagu"
          aria-label="Buka Antrean"
          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:text-white"
        >
          <ListOrdered className="h-4 w-4" />
        </button>

        <div className="ml-1 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
            aria-label={volume === 0 ? "Nyalakan suara" : "Bisukan suara"}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:text-white shrink-0"
          >
            {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            aria-label="Volume"
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="aura-range w-24"
          />
        </div>

        {onToggleRightSidebar && (
          <button
            type="button"
            onClick={onToggleRightSidebar}
            title="Panel Now Playing"
            aria-label="Toggle Panel Now Playing"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
              rightSidebarOpen ? "text-[#FA243C]" : "text-neutral-400 hover:text-white"
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenFullPlayer}
          title="Layar Penuh Now Playing"
          aria-label="Layar Penuh Now Playing"
          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>
    </footer>
  );
};

export const DesktopPlayerBar = memo(DesktopPlayerBarInner);
