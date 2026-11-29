import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileText,
  ListOrdered,
  Maximize2,
  Plus,
  Sliders,
  X,
} from "lucide-react";
import type { AudioSettings, EQPresetName, Track } from "../types/music";
import { AudioVisualizer } from "./AudioVisualizer";
import { EqualizerPanel } from "./EqualizerPanel";
import { QueuePanel } from "./QueuePanel";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { getLyrics, saveLyrics } from "../services/db";
import { getActiveLyricIndex, parseLyrics } from "../services/lrcParser";
import { fetchLyricsWithVercelFallback } from "./LyricsPanel";
import type { AudioPlaybackMode } from "../hooks/useAuraPlayer";

export type RightSidebarTab = "now" | "eq" | "queue";

interface DesktopNowPlayingSidebarProps {
  open: boolean;
  activeTab: RightSidebarTab;
  onChangeTab: (tab: RightSidebarTab) => void;
  onClose: () => void;
  track: Track | null;
  queue: Track[];
  queueIndex: number;
  ambientColor: string;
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
  onSelectQueueTrack: (track: Track) => void;
  onRemoveQueueIndex: (idx: number) => void;
  onClearQueue: () => void;
}

export const DesktopNowPlayingSidebar: React.FC<DesktopNowPlayingSidebarProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  track,
  queue,
  queueIndex,
  ambientColor,
  isPlaying,
  isUsingIframe,
  audioMode = "stream",
  audioStatusReason,
  duration,
  settings,
  analyserRef,
  isFavorite,
  subscribeTime,
  onToggleFavorite,
  onHideAndSkip,
  onOpenFullLyrics,
  onOpenFullPlayer,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  onSelectQueueTrack,
  onRemoveQueueIndex,
  onClearQueue,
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

    void getLyrics(track.id).then(async (stored) => {
      if (!mounted) return;
      if (stored || track.lyrics) {
        setLyricsRaw(stored || track.lyrics || "");
        return;
      }
      setLyricsRaw("");
      if (!navigator.onLine || !track.title) return;
      try {
        const found = await fetchLyricsWithVercelFallback(track, controller.signal);
        if (mounted && found) {
          setLyricsRaw(found);
          void saveLyrics(track.id, found);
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
      className="hidden lg:flex w-[270px] xl:w-[320px] shrink-0 flex-col rounded-xl bg-[#121212] overflow-hidden"
    >
      {/* Top Bar: Context Title + Quick Mode Switchers + Expand + Close */}
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-white/[0.06]">
        <p className="truncate text-sm font-extrabold text-white">{sourceTitle}</p>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenFullPlayer}
            title="Layar Penuh"
            aria-label="Perbesar Now Playing"
            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-[#242424] hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Tutup panel kanan"
            aria-label="Tutup panel kanan"
            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-[#242424] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inner Segmented Tabs: Now Playing / Equalizer / Queue */}
      <div className="grid grid-cols-3 gap-1 px-3 py-2 border-b border-white/[0.06] bg-[#161616]">
        <button
          type="button"
          onClick={() => onChangeTab("now")}
          className={`rounded-md py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === "now"
              ? "bg-[#282828] text-[#1ED760]"
              : "text-neutral-400 hover:text-white"
          }`}
        >
          Now Playing
        </button>
        <button
          type="button"
          onClick={() => onChangeTab("eq")}
          className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === "eq"
              ? "bg-[#282828] text-[#1ED760]"
              : "text-neutral-400 hover:text-white"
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
              ? "bg-[#282828] text-[#1ED760]"
              : "text-neutral-400 hover:text-white"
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
            eqPreset={settings.eqPreset}
            eqBands={settings.eqBands}
            bassBoost={settings.bassBoost}
            onSelectPreset={onSelectPreset}
            onChangeBand={onChangeBand}
            onToggleBassBoost={onToggleBassBoost}
            isYouTube={isUsingIframe}
          />
        ) : activeTab === "queue" ? (
          <QueuePanel
            queue={queue}
            queueIndex={queueIndex}
            onSelectIndex={onSelectQueueTrack}
            onRemoveIndex={onRemoveQueueIndex}
            onClearQueue={onClearQueue}
          />
        ) : !track ? (
          <div className="rounded-xl bg-[#181818] p-6 text-center space-y-2">
            <img
              src={DEFAULT_COVER_IMAGE}
              alt="AURA SOUND"
              className="mx-auto h-36 w-36 rounded-xl object-cover shadow-lg"
            />
            <p className="pt-2 text-sm font-bold text-white">Siap Memutar</p>
            <p className="text-xs text-neutral-400">
              Pilih lagu dari beranda, pencarian, atau musik offline kamu.
            </p>
          </div>
        ) : (
          <>
            {/* Square Cover Art */}
            <button
              type="button"
              onClick={onOpenFullPlayer}
              className="block w-full overflow-hidden rounded-xl bg-[#181818] shadow-xl group"
              aria-label="Buka Now Playing layar penuh"
            >
              <img
                src={track.coverUrl || DEFAULT_COVER_IMAGE}
                alt={track.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>

            {/* Title + Artist + Hide & Favorite */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onOpenFullPlayer}
                  className="block w-full truncate text-left text-lg font-extrabold text-white hover:underline"
                >
                  {track.title}
                </button>
                <p className="truncate text-xs font-medium text-neutral-400">
                  {track.artist}
                </p>
                {audioMode === "synth-fallback" && (
                  <p className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-400/25 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" />
                    <span className="truncate">
                      Mode Audio Cadangan{audioStatusReason ? ` · ${audioStatusReason}` : ""}
                    </span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onHideAndSkip(track.id)}
                  title="Lewati & sembunyikan"
                  aria-label="Lewati lagu"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-[#242424] hover:text-rose-300"
                >
                  <X className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(track)}
                  title={isFavorite ? "Tersimpan di Disukai" : "Sukai lagu"}
                  aria-label={isFavorite ? "Hapus favorit" : "Sukai lagu"}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white hover:bg-[#242424]"
                >
                  {isFavorite ? (
                    <CheckCircle2 className="h-5 w-5 fill-[#1DB954] text-[#121212]" />
                  ) : (
                    <Plus className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Live Bass & Frequency Spectrum Card */}
            {settings.visualizerEnabled && (
              <div className="rounded-xl bg-[#181818] p-3 space-y-1.5 border border-white/[0.05]">
                <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-400">
                  <span>Spektrum Bass &amp; Audio</span>
                  <span className="text-[#1ED760]">{settings.eqPreset}</span>
                </div>
                <AudioVisualizer
                  analyserRef={analyserRef}
                  isPlaying={isPlaying}
                  enabled={settings.visualizerEnabled}
                  isYouTube={isUsingIframe}
                  compact
                />
              </div>
            )}

            {/* Spotify-Style Warm Lyrics Preview Card */}
            <div
              style={{
                background: `linear-gradient(160deg, ${ambientColor || "#4E2E0B"} 0%, #241908 100%)`,
              }}
              className="rounded-xl p-4 space-y-2.5 shadow-lg"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white">Pratinjau Lirik</span>
                <button
                  type="button"
                  onClick={onOpenFullLyrics}
                  className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-black/55"
                >
                  <FileText className="h-3 w-3" />
                  <span>Buka Lirik</span>
                </button>
              </div>

              {previewLines.hasLyrics ? (
                <div className="space-y-1.5">
                  {previewLines.lines.map((line, i) => (
                    <p
                      key={`prev_lyr_${i}`}
                      className={`leading-snug font-extrabold ${
                        i === 0
                          ? "text-base text-white"
                          : "text-sm text-amber-200/75"
                      }`}
                    >
                      {line}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-medium text-neutral-200/80">
                  Klik Buka Lirik untuk menampilkan atau menyinkronkan lirik lagu ini secara otomatis.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
