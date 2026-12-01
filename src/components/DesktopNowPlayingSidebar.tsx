import React, { useEffect, useMemo, useState } from "react";
import {
  FileText,
  ListOrdered,
  Maximize2,
  Sliders,
  Star,
  X,
} from "lucide-react";
import type { AudioSettings, EQPresetName, Track } from "../types/music";
import { EqualizerPanel } from "./EqualizerPanel";
import { QueuePanel } from "./QueuePanel";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { getLyrics, saveLyrics } from "../services/db";
import { getActiveLyricIndex, parseLyrics } from "../services/lrcParser";
import { fetchLyricsWithVercelFallback } from "./LyricsPanel";
import type { AudioPlaybackMode } from "../hooks/useAuraPlayer";
import type { AmbientPalette } from "../services/colorExtractor";
import { AmbientLyricsBackdrop } from "./AmbientLyricsBackdrop";

export type RightSidebarTab = "now" | "eq" | "queue";

interface DesktopNowPlayingSidebarProps {
  open: boolean;
  activeTab: RightSidebarTab;
  onChangeTab: (tab: RightSidebarTab) => void;
  onClose: () => void;
  track: Track | null;
  queue: Track[];
  queueIndex: number;
  playHistory: Track[];
  campurMode: boolean;
  ambientColor: string;
  ambientPalette: AmbientPalette;
  isPlaying: boolean;
  isLoading: boolean;
  isUsingIframe: boolean;
  audioMode?: AudioPlaybackMode;
  audioStatusReason?: string | null;
  duration: number;
  settings: AudioSettings;
  analyserRef: React.RefObject<AnalyserNode | null>;
  isFavorite: boolean;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  onToggleFavorite: (track: Track) => void;
  onHideAndSkip: (trackId: string) => void;
  onOpenFullLyrics: () => void;
  onOpenFullPlayer: () => void;
  onSelectPreset: (preset: Exclude<EQPresetName, "Custom">) => void;
  onChangeBand: (index: number, value: number) => void;
  onToggleBassBoost: () => void;
  onUpdateSettings: (patch: Partial<AudioSettings>) => void;
  onResetDSP: () => void;
  onToggleCampurMode: () => void;
  onSelectQueueTrack: (track: Track) => void;
  onRemoveQueueIndex: (idx: number) => void;
  onReorderQueue: (fromIdx: number, toIdx: number) => void;
  onClearQueue: () => void;
  onClearHistory: () => void;
}

export const DesktopNowPlayingSidebar: React.FC<DesktopNowPlayingSidebarProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  track,
  queue,
  queueIndex,
  playHistory,
  campurMode,
  ambientColor,
  ambientPalette,
  isPlaying,
  isUsingIframe,
  duration,
  settings,
  isFavorite,
  subscribeTime,
  onToggleFavorite,
  onHideAndSkip,
  onOpenFullLyrics,
  onOpenFullPlayer,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  onUpdateSettings,
  onResetDSP,
  onToggleCampurMode,
  onSelectQueueTrack,
  onRemoveQueueIndex,
  onReorderQueue,
  onClearQueue,
  onClearHistory,
}) => {
  const [lyricsRaw, setLyricsRaw] = useState("");
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    if (!open || activeTab !== "now") return;
    return subscribeTime((t) => setCurrentTime(t));
  }, [open, activeTab, subscribeTime]);

  useEffect(() => {
    if (!track) {
      setLyricsRaw("");
      return;
    }
    let mounted = true;
    const controller = new AbortController();

    const lyricKey = `v2_${track.id}`;
    void getLyrics(lyricKey).then(async (stored) => {
      if (!mounted) return;
      if (stored || track.lyrics) {
        setLyricsRaw(stored || track.lyrics || "");
        return;
      }
      setLyricsRaw("");
      if (!navigator.onLine || !track.title) return;
      try {
        const found = await fetchLyricsWithVercelFallback(
          track,
          controller.signal,
          duration > 0 ? duration : track.duration
        );
        if (mounted && found) {
          setLyricsRaw(found);
          void saveLyrics(lyricKey, found);
        }
      } catch {
        // ignore abort
      }
    });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [track]);

  const parsedLyrics = useMemo(() => parseLyrics(lyricsRaw), [lyricsRaw]);

  const previewLines = useMemo(() => {
    if (parsedLyrics.isSynced && parsedLyrics.lines.length > 0) {
      const activeIdx = Math.max(0, getActiveLyricIndex(parsedLyrics.lines, currentTime));
      const slice = parsedLyrics.lines
        .slice(activeIdx, activeIdx + 3)
        .map((l) => l.text)
        .filter(Boolean);
      return { lines: slice, hasLyrics: slice.length > 0 };
    }
    if (parsedLyrics.plainLines.length > 0) {
      const totalDur = duration > 0 ? duration : track?.duration || 0;
      const start =
        totalDur > 0 && currentTime > 0
          ? Math.min(
              Math.max(0, parsedLyrics.plainLines.length - 3),
              Math.floor((currentTime / totalDur) * parsedLyrics.plainLines.length)
            )
          : 0;
      return {
        lines: parsedLyrics.plainLines.slice(start, start + 3),
        hasLyrics: true,
      };
    }
    return { lines: [] as string[], hasLyrics: false };
  }, [parsedLyrics, currentTime, duration, track?.duration]);

  if (!open) return null;

  const sourceTitle = track
    ? track.sourceType === "local"
      ? "Musik Offline"
      : track.album || "Official Studio"
    : "Sedang Diputar";

  return (
    <aside
      aria-label="Panel Now Playing"
      className="hidden lg:flex w-[270px] xl:w-[320px] shrink-0 flex-col rounded-2xl border border-white/[0.08] bg-[#18181C]/78 backdrop-blur-xl overflow-hidden"
    >
      {/* Top Bar: Context Title + Quick Mode Switchers + Expand + Close */}
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-white/[0.08]">
        <p className="truncate text-sm font-extrabold text-[#FAFAFA]">{sourceTitle}</p>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenFullPlayer}
            title="Layar Penuh"
            aria-label="Perbesar Now Playing"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-[#242429] hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Tutup panel kanan"
            aria-label="Tutup panel kanan"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-[#242429] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inner Segmented Tabs: Now Playing / Equalizer / Queue */}
      <div className="grid grid-cols-3 gap-1 px-3 py-2 border-b border-white/[0.08] bg-[#09090B]/40">
        <button
          type="button"
          onClick={() => onChangeTab("now")}
          className={`rounded-md py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === "now"
              ? "bg-[#242429] text-[#FF6B35]"
              : "text-[#A1A1AA] hover:text-white"
          }`}
        >
          Now Playing
        </button>
        <button
          type="button"
          onClick={() => onChangeTab("eq")}
          className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === "eq"
              ? "bg-[#242429] text-[#FF6B35]"
              : "text-[#A1A1AA] hover:text-white"
          }`}
        >
          <Sliders className="h-3 w-3" />
          <span>5-Band EQ</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab("queue")}
          className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === "queue"
              ? "bg-[#242429] text-[#FF6B35]"
              : "text-[#A1A1AA] hover:text-white"
          }`}
        >
          <ListOrdered className="h-3 w-3" />
          <span>Antrean</span>
        </button>
      </div>

      {/* Scrollable Sidebar Body */}
      <div className="aura-scroll flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
        {activeTab === "eq" ? (
          <EqualizerPanel
            settings={settings}
            onSelectPreset={onSelectPreset}
            onChangeBand={onChangeBand}
            onToggleBassBoost={onToggleBassBoost}
            onUpdateSettings={onUpdateSettings}
            onResetDSP={onResetDSP}
            isYouTube={isUsingIframe}
          />
        ) : activeTab === "queue" ? (
          <QueuePanel
            queue={queue}
            queueIndex={queueIndex}
            historyTracks={playHistory}
            campurMode={campurMode}
            onToggleCampurMode={onToggleCampurMode}
            onSelectIndex={onSelectQueueTrack}
            onRemoveIndex={onRemoveQueueIndex}
            onReorderQueue={onReorderQueue}
            onClearQueue={onClearQueue}
            onClearHistory={onClearHistory}
          />
        ) : !track ? (
          <div className="rounded-xl bg-[#242429]/60 p-6 text-center space-y-2">
            <img
              src={DEFAULT_COVER_IMAGE}
              alt="Sonus"
              className="mx-auto h-36 w-36 rounded-xl object-cover object-center shadow-lg"
            />
            <p className="pt-2 text-sm font-bold text-[#FAFAFA]">Siap Memutar</p>
            <p className="text-xs text-[#A1A1AA]">
              Pilih lagu dari beranda, pencarian, atau musik offline kamu.
            </p>
          </div>
        ) : (
          <>
            {/* Square Cover Art */}
            <button
              type="button"
              onClick={onOpenFullPlayer}
              className="block w-full overflow-hidden rounded-xl bg-[#09090B] shadow-xl group"
              aria-label="Buka Now Playing layar penuh"
            >
              <img
                src={track.coverUrl || DEFAULT_COVER_IMAGE}
                alt={track.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="aspect-square w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>

            {/* Title + Artist + Hide & Favorite */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onOpenFullPlayer}
                  className="block w-full truncate text-left text-lg font-extrabold text-[#FAFAFA] hover:underline"
                >
                  {track.title}
                </button>
                <p className="truncate text-xs font-medium text-[#A1A1AA]">
                  {track.artist}
                </p>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onHideAndSkip(track.id)}
                  title="Lewati & sembunyikan"
                  aria-label="Lewati lagu"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-[#242429] hover:text-[#F43F5E]"
                >
                  <X className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(track)}
                  title={isFavorite ? "Tersimpan di Disukai" : "Sukai lagu"}
                  aria-label={isFavorite ? "Hapus favorit" : "Sukai lagu"}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-[#242429]"
                >
                  <Star
                    className={`h-5 w-5 transition-colors ${
                      isFavorite ? "fill-[#FF6B35] text-[#FF6B35]" : "text-[#A1A1AA]"
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Animated Ambient Color Lyrics Preview Card */}
            <div
              style={{
                background: `linear-gradient(160deg, ${ambientColor || "#3A1F18"} 0%, #121216 100%)`,
              }}
              className="relative overflow-hidden rounded-xl p-4 space-y-2.5 shadow-lg border border-white/[0.08]"
            >
              <AmbientLyricsBackdrop
                palette={ambientPalette}
                intensity={settings.ambientIntensity === "vibrant" ? "vibrant" : "subtle"}
              />

              <div className="relative z-10 flex items-center justify-between">
                <span className="text-xs font-extrabold text-white drop-shadow">
                  Pratinjau Lirik
                </span>
                <button
                  type="button"
                  onClick={onOpenFullLyrics}
                  className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md hover:bg-black/65"
                >
                  <FileText className="h-3 w-3" />
                  <span>Buka Lirik</span>
                </button>
              </div>

              {previewLines.hasLyrics ? (
                <div className="relative z-10 space-y-1.5">
                  {previewLines.lines.map((line, i) => (
                    <p
                      key={`prev_lyr_${i}`}
                      className={`leading-snug font-extrabold drop-shadow ${
                        i === 0
                          ? "text-base text-white"
                          : "text-sm text-white/75"
                      }`}
                    >
                      {line}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="relative z-10 text-xs font-medium text-neutral-200/85">
                  Klik Buka Lirik untuk melihat lirik lagu ini secara sinkron.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
