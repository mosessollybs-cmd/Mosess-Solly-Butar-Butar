import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  ListOrdered,
  Loader2,
  Moon,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  X,
} from "lucide-react";
import type { AudioSettings, EQPresetName, RepeatMode, Track } from "../types/music";
import { AudioVisualizer, type VisualizerVariant } from "./AudioVisualizer";
import { EqualizerPanel } from "./EqualizerPanel";
import { LyricsPanel } from "./LyricsPanel";
import { QueuePanel } from "./QueuePanel";
import { formatTime } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";

import type { AudioPlaybackMode } from "../hooks/useAuraPlayer";

export type FullPlayerPanelTab = "stage" | "lyrics" | "eq" | "queue";

interface FullScreenPlayerModalProps {
  open: boolean;
  initialTab?: FullPlayerPanelTab;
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
  sleepRemaining: number | null;
  analyserRef: React.RefObject<AnalyserNode | null>;
  isFavorite: boolean;
  isOfflineSaved: boolean;
  isDownloadingOffline: boolean;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleVisualizer: () => void;
  onSetSleepTimer: (mins: number | null) => void;
  onToggleFavorite: (track: Track) => void;
  onHideAndSkip: (trackId: string) => void;
  onSaveOffline: (track: Track) => void;
  onSelectPreset: (preset: Exclude<EQPresetName, "Custom">) => void;
  onChangeBand: (index: number, value: number) => void;
  onToggleBassBoost: () => void;
  onSelectQueueTrack: (track: Track) => void;
  onRemoveQueueIndex: (idx: number) => void;
  onClearQueue: () => void;
  onNotify: (msg: string) => void;
}

export const FullScreenPlayerModal: React.FC<FullScreenPlayerModalProps> = ({
  open,
  initialTab = "stage",
  onClose,
  track,
  queue,
  queueIndex,
  ambientColor,
  isPlaying,
  isLoading,
  isUsingIframe,
  audioMode = "stream",
  audioStatusReason,
  duration,
  settings,
  sleepRemaining,
  analyserRef,
  isFavorite,
  isOfflineSaved,
  isDownloadingOffline,
  subscribeTime,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleVisualizer,
  onSetSleepTimer,
  onToggleFavorite,
  onHideAndSkip,
  onSaveOffline,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  onSelectQueueTrack,
  onRemoveQueueIndex,
  onClearQueue,
  onNotify,
}) => {
  const [activePanel, setActivePanel] = useState<FullPlayerPanelTab>(
    initialTab === "lyrics" ? "stage" : initialTab
  );
  const [vizVariant, setVizVariant] = useState<VisualizerVariant>("bars");
  const [showDotsMenu, setShowDotsMenu] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [liveDur, setLiveDur] = useState(duration);

  const inlineLyricsRef = useRef<HTMLDivElement | null>(null);

  const scrollToInlineLyrics = useCallback(() => {
    setActivePanel("stage");
    requestAnimationFrame(() => {
      setTimeout(() => {
        inlineLyricsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    });
  }, []);

  useEffect(() => {
    if (open) {
      setActivePanel(initialTab === "lyrics" ? "stage" : initialTab);
      setShowDotsMenu(false);
      setShowSleepMenu(false);
      if (initialTab === "lyrics") {
        requestAnimationFrame(() => {
          setTimeout(() => {
            inlineLyricsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        });
      }
    }
  }, [open, initialTab]);

  useEffect(() => {
    setLiveDur(duration);
  }, [duration]);

  // Only subscribe to per-second updates while FullScreenPlayerModal is open!
  useEffect(() => {
    if (!open) return;
    return subscribeTime((t, d) => {
      setCurrentTime(t);
      if (d > 0) setLiveDur(d);
    });
  }, [open, subscribeTime]);

  if (!open) return null;

  const maxDur = liveDur > 0 ? liveDur : track?.duration || 0;
  const cover = track?.coverUrl || DEFAULT_COVER_IMAGE;
  const sourceHeader = track
    ? track.sourceType === "local"
      ? "Pustaka Offline"
      : track.album || "Official Studio Audio"
    : "AURA SOUND";

  const handleShare = async () => {
    if (!track) return;
    const shareText = `Mendengarkan "${track.title}" oleh ${track.artist} di AURA SOUND`;
    if (navigator.share) {
      try {
        await navigator.share({ title: track.title, text: shareText });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      onNotify("Info lagu disalin ke clipboard.");
    } catch {
      onNotify(shareText);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sedang Diputar"
      style={{
        background: `linear-gradient(180deg, ${ambientColor || "#1E3A2F"} 0%, #121212 72%)`,
      }}
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto text-white"
    >
      {/* Top Row: Down Arrow, Source Title, Three-Dots Menu */}
      <header className="relative mx-auto flex w-full max-w-md shrink-0 items-center justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pemutar layar penuh"
          className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-black/25 shrink-0"
        >
          <ChevronDown className="h-6 w-6" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-200/80">
            MEMUTAR DARI
          </p>
          <p className="truncate text-xs font-bold text-white">{sourceHeader}</p>
        </div>

        <button
          type="button"
          onClick={() => setShowDotsMenu((v) => !v)}
          aria-label="Menu opsi pemutar"
          className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-black/25 shrink-0"
        >
          <MoreVertical className="h-5 w-5" />
        </button>

        {showDotsMenu && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setShowDotsMenu(false)} />
            <div className="absolute right-5 top-14 z-50 w-56 rounded-xl border border-white/10 bg-[#282828] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  scrollToInlineLyrics();
                  setShowDotsMenu(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <FileText className="h-4 w-4 text-[#1DB954]" />
                <span>Gulir ke Lirik Lagu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(activePanel === "eq" ? "stage" : "eq");
                  setShowDotsMenu(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <Sliders className="h-4 w-4 text-[#1DB954]" />
                <span>5-Band Equalizer</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleVisualizer();
                  setShowDotsMenu(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <Activity className="h-4 w-4 text-[#1DB954]" />
                <span>
                  {settings.visualizerEnabled ? "Matikan Visualizer" : "Aktifkan Visualizer"}
                </span>
              </button>

              {track && track.sourceType !== "local" && (
                <button
                  type="button"
                  disabled={isDownloadingOffline || isOfflineSaved}
                  onClick={() => {
                    onSaveOffline(track);
                    setShowDotsMenu(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-60"
                >
                  {isDownloadingOffline ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#1DB954]" />
                  ) : isOfflineSaved ? (
                    <Check className="h-4 w-4 text-[#1DB954]" />
                  ) : (
                    <ArrowDownToLine className="h-4 w-4 text-neutral-300" />
                  )}
                  <span>{isOfflineSaved ? "Tersimpan Offline" : "Simpan ke Offline"}</span>
                </button>
              )}
            </div>
          </>
        )}
      </header>

      {/* Main Content Container (Mobile-friendly max-w-md mx-auto, cleanly spaced vertically) */}
      <div className="mx-auto flex w-full max-w-md flex-col px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-2">
        {/* Center Stage: Album Cover (or EQ / Queue subview) */}
        <div className="flex flex-col items-center justify-center py-2">
          {activePanel === "eq" ? (
            <div className="aura-scroll h-[340px] sm:h-[380px] w-full overflow-y-auto rounded-2xl border border-white/10 bg-[#121212]/90 p-4">
              <EqualizerPanel
                eqPreset={settings.eqPreset}
                eqBands={settings.eqBands}
                bassBoost={settings.bassBoost}
                onSelectPreset={onSelectPreset}
                onChangeBand={onChangeBand}
                onToggleBassBoost={onToggleBassBoost}
                isYouTube={isUsingIframe}
              />
            </div>
          ) : activePanel === "queue" ? (
            <div className="h-[340px] sm:h-[380px] w-full rounded-2xl border border-white/10 bg-[#121212]/90 p-4 flex flex-col min-h-0">
              <QueuePanel
                queue={queue}
                queueIndex={queueIndex}
                onSelectIndex={onSelectQueueTrack}
                onRemoveIndex={onRemoveQueueIndex}
                onClearQueue={onClearQueue}
              />
            </div>
          ) : (
            <div className="flex w-full flex-col items-center">
              <div className="relative h-56 w-56 sm:h-72 sm:w-72 mx-auto shrink-0 overflow-hidden rounded-2xl bg-[#181818] shadow-2xl">
                <img
                  src={cover}
                  alt={track ? track.title : "AURA SOUND"}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                  }}
                  className="h-full w-full object-cover"
                />
                {isLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                    <Loader2 className="h-8 w-8 animate-spin text-[#1DB954]" />
                  </div>
                )}
              </div>

              {/* Real-Time Web Audio Analyser Visualizer (Bars / Waveform + Bass, Mid, Highs) */}
              {settings.visualizerEnabled && (
                <div className="mt-4 w-full max-w-sm mx-auto shrink-0 rounded-xl bg-black/35 border border-white/[0.08] px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-neutral-300">
                      Audio Spectrum
                    </span>
                    <div className="flex items-center gap-1 rounded-lg bg-[#121212] p-0.5">
                      <button
                        type="button"
                        onClick={() => setVizVariant("bars")}
                        className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors ${
                          vizVariant === "bars"
                            ? "bg-[#282828] text-[#1ED760]"
                            : "text-neutral-400 hover:text-white"
                        }`}
                      >
                        Bars
                      </button>
                      <button
                        type="button"
                        onClick={() => setVizVariant("waveform")}
                        className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-colors ${
                          vizVariant === "waveform"
                            ? "bg-[#282828] text-[#1ED760]"
                            : "text-neutral-400 hover:text-white"
                        }`}
                      >
                        Waveform
                      </button>
                    </div>
                  </div>
                  <AudioVisualizer
                    analyserRef={analyserRef}
                    isPlaying={isPlaying}
                    enabled={settings.visualizerEnabled}
                    isYouTube={isUsingIframe}
                    variant={vizVariant}
                    showBandMeters
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Lower Transport Controls (Explicit mt-6 clear separation from cover art) */}
        <div className="mt-6 shrink-0 space-y-5">
          {/* Song Title & Artist + Cross (Hide/Skip) & Green Check (Favorite) */}
          <div className="mx-auto flex w-full max-w-sm items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-xl font-extrabold text-white">
                {track ? track.title : "Siap Memutar"}
              </h2>
              <p className="mt-0.5 truncate text-sm font-medium text-neutral-300">
                {track ? track.artist : "AURA SOUND"}
              </p>
              {track && audioMode === "synth-fallback" && (
                <p className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-400/25 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" />
                  <span className="truncate">
                    Mode Audio Cadangan Aktif
                    {audioStatusReason ? ` · ${audioStatusReason}` : ""}
                  </span>
                </p>
              )}
              {track && audioMode !== "synth-fallback" && audioStatusReason && (
                <p className="mt-1 truncate text-[11px] font-medium text-[#1ED760]">
                  {audioStatusReason}
                </p>
              )}
            </div>

            {track && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onHideAndSkip(track.id)}
                  title="Tidak Tertarik (Sembunyikan & Lewati)"
                  aria-label="Tidak Tertarik dan lewati lagu"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10 hover:text-rose-300 transition"
                >
                  <X className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(track)}
                  aria-label={isFavorite ? "Hapus dari favorit" : "Sukai lagu"}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10 transition"
                >
                  {isFavorite ? (
                    <CheckCircle2 className="h-7 w-7 fill-[#1DB954] text-[#121212]" />
                  ) : (
                    <Plus className="h-6 w-6" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Smooth Progress Bar + Running Time & Full Duration */}
          <div className="mx-auto w-full max-w-sm space-y-1.5">
            <input
              type="range"
              min={0}
              max={maxDur > 0 ? maxDur : 100}
              step={0.5}
              value={Math.min(currentTime, maxDur || 100)}
              disabled={!track}
              aria-label="Seek progress"
              onChange={(e) => onSeek(Number(e.target.value))}
              className="aura-range w-full disabled:opacity-40"
            />
            <div className="font-mono-tabular flex items-center justify-between text-xs text-neutral-300">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(maxDur)}</span>
            </div>
          </div>

          {/* Symmetrical Main Controls (Clean borderless flexbox row) */}
          <div className="mx-auto flex w-full max-w-sm items-center justify-between">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Acak antrean"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                settings.shuffle ? "text-[#1DB954]" : "text-neutral-300 hover:text-white"
              }`}
            >
              <Shuffle className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Lagu sebelumnya"
              className="flex h-11 w-11 items-center justify-center rounded-full text-white active:scale-95 transition-transform"
            >
              <SkipBack className="h-7 w-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Jeda" : "Putar"}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#121212] shadow-xl transition-transform hover:scale-105 active:scale-95"
            >
              {isPlaying ? (
                <Pause className="h-7 w-7 fill-current" />
              ) : (
                <Play className="ml-0.5 h-7 w-7 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Lagu berikutnya"
              className="flex h-11 w-11 items-center justify-center rounded-full text-white active:scale-95 transition-transform"
            >
              <SkipForward className="h-7 w-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={`Mode ulang: ${settings.repeatMode}`}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                settings.repeatMode !== "off"
                  ? "text-[#1DB954]"
                  : "text-neutral-300 hover:text-white"
              }`}
            >
              {settings.repeatMode === "one" ? (
                <Repeat1 className="h-5 w-5" />
              ) : (
                <Repeat className="h-5 w-5" />
              )}
            </button>
          </div>

          {/* Bottom Utility Row (Constrained within max-w-sm mx-auto so Queue never touches right edge) */}
          <div className="relative mx-auto flex w-full max-w-sm items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActivePanel(activePanel === "eq" ? "stage" : "eq")}
                aria-label="Equalizer & Output"
                className={`flex h-9 items-center gap-1.5 rounded-full px-2 text-xs font-semibold transition-colors ${
                  activePanel === "eq" ? "text-[#1ED760]" : "text-neutral-300 hover:text-white"
                }`}
              >
                <Sliders className="h-4.5 w-4.5" />
                <span className="hidden sm:inline">EQ</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSleepMenu((v) => !v)}
                aria-label="Sleep Timer"
                className={`flex h-9 items-center gap-1 rounded-full px-2 text-xs font-semibold transition-colors ${
                  sleepRemaining !== null ? "text-[#1ED760]" : "text-neutral-300 hover:text-white"
                }`}
              >
                <Moon className="h-4 w-4" />
                {sleepRemaining !== null && (
                  <span className="font-mono-tabular">{formatTime(sleepRemaining)}</span>
                )}
              </button>
            </div>

            {showSleepMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowSleepMenu(false)} />
                <div className="absolute left-0 bottom-11 z-50 w-44 rounded-xl border border-white/10 bg-[#282828] p-1.5 shadow-2xl">
                  <p className="px-3 py-1.5 text-xs font-bold text-white">Sleep Timer</p>
                  {[15, 30, 45, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        onSetSleepTimer(mins);
                        setShowSleepMenu(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs text-neutral-200 hover:bg-white/10"
                    >
                      <span>{mins} menit</span>
                      <span className="font-mono-tabular text-neutral-400">{mins}:00</span>
                    </button>
                  ))}
                  {sleepRemaining !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        onSetSleepTimer(null);
                        setShowSleepMenu(false);
                      }}
                      className="mt-1 w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                    >
                      Matikan Timer
                    </button>
                  )}
                </div>
              </>
            )}

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={scrollToInlineLyrics}
                aria-label="Lirik Lagu"
                className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-neutral-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                <FileText className="h-4 w-4 text-[#1ED760]" />
                <span>Lirik</span>
              </button>

              <button
                type="button"
                onClick={() => void handleShare()}
                aria-label="Bagikan lagu"
                className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-300 hover:text-white"
              >
                <Share2 className="h-4.5 w-4.5" />
              </button>

              <button
                type="button"
                onClick={() => setActivePanel(activePanel === "queue" ? "stage" : "queue")}
                aria-label="Antrean lagu"
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                  activePanel === "queue"
                    ? "text-[#1ED760]"
                    : "text-neutral-300 hover:text-white"
                }`}
              >
                <ListOrdered className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Inline Synced Lyrics Directly Below the Song & Controls */}
        {activePanel === "stage" && (
          <section
            id="aura-inline-lyrics"
            ref={inlineLyricsRef}
            aria-label="Lirik lagu"
            className="mt-6 w-full scroll-mt-4"
          >
            <div className="mb-2.5 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#1ED760]" />
                <h3 className="text-sm font-extrabold tracking-tight text-white">
                  Lirik Lagu
                </h3>
              </div>
              <span className="text-[11px] font-medium text-neutral-400">
                Ketuk baris untuk lompat
              </span>
            </div>

            <div className="flex h-[400px] sm:h-[440px] w-full min-h-0 flex-col rounded-2xl border border-white/10 bg-[#181818]/95 p-4 shadow-xl">
              <LyricsPanel
                track={track}
                subscribeTime={subscribeTime}
                duration={maxDur}
                isPlaying={isPlaying}
                onSeek={onSeek}
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
