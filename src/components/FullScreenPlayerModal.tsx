import React, { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  Disc3,
  FileText,
  ListMusic,
  ListOrdered,
  Loader2,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  AudioSettings,
  EQPresetName,
  Playlist,
  Track,
} from "../types/music";
import { EqualizerPanel } from "./EqualizerPanel";
import { LyricsPanel } from "./LyricsPanel";
import { QueuePanel } from "./QueuePanel";
import { formatTime } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import type { AudioPlaybackMode } from "../hooks/useAuraPlayer";
import type { AmbientPalette } from "../services/colorExtractor";
import { AmbientLyricsBackdrop } from "./AmbientLyricsBackdrop";
import { ArtistLinks } from "./ArtistLinks";

export type FullPlayerPanelTab = "stage" | "lyrics" | "eq" | "queue";

interface FullScreenPlayerModalProps {
  open: boolean;
  initialTab?: FullPlayerPanelTab;
  onClose: () => void;
  track: Track | null;
  queue: Track[];
  queueIndex: number;
  playlists: Playlist[];
  ambientColor: string;
  ambientPalette: AmbientPalette;
  isPlaying: boolean;
  isLoading: boolean;
  isUsingIframe: boolean;
  audioMode?: AudioPlaybackMode;
  audioStatusReason?: string | null;
  duration: number;
  volume: number;
  settings: AudioSettings;
  sleepRemaining: number | null;
  sleepAtTrackEnd: boolean;
  campurMode: boolean;
  isFavorite: boolean;
  isOfflineSaved: boolean;
  isDownloadingOffline: boolean;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleCampurMode: () => void;
  onSetSleepTimer: (mins: number | null) => void;
  onSetSleepAtTrackEnd: (enabled: boolean) => void;
  onToggleFavorite: (track: Track) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onHideAndSkip: (trackId: string) => void;
  onSaveOffline: (track: Track) => void;
  onSelectArtist?: (artistName: string) => void;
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
  playlists,
  ambientColor,
  ambientPalette,
  isPlaying,
  isLoading,
  isUsingIframe,
  duration,
  volume,
  settings,
  sleepRemaining,
  sleepAtTrackEnd,
  campurMode,
  isFavorite,
  isOfflineSaved,
  isDownloadingOffline,
  subscribeTime,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onToggleCampurMode,
  onSetSleepTimer,
  onSetSleepAtTrackEnd,
  onToggleFavorite,
  onAddTrackToPlaylist,
  onHideAndSkip,
  onSaveOffline,
  onSelectArtist,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  onSelectQueueTrack,
  onRemoveQueueIndex,
  onClearQueue,
  onNotify,
}) => {
  // Mobile view state: "cover" (full-bleed Apple Music cover), "lyrics", "queue", or "eq"
  const [mobileMode, setMobileMode] = useState<"cover" | "lyrics" | "eq" | "queue">(
    initialTab === "lyrics"
      ? "lyrics"
      : initialTab === "eq"
      ? "eq"
      : initialTab === "queue"
      ? "queue"
      : "cover"
  );
  // Desktop right-side split-view panel: defaults to large synced lyrics
  const [desktopPanel, setDesktopPanel] = useState<"lyrics" | "eq" | "queue">(
    initialTab === "eq" || initialTab === "queue" ? initialTab : "lyrics"
  );
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [optionsSubmenu, setOptionsSubmenu] = useState<"main" | "sleep" | "playlist">("main");
  const [currentTime, setCurrentTime] = useState(0);
  const [liveDur, setLiveDur] = useState(duration);

  useEffect(() => {
    if (open) {
      setMobileMode(
        initialTab === "lyrics"
          ? "lyrics"
          : initialTab === "eq"
          ? "eq"
          : initialTab === "queue"
          ? "queue"
          : "cover"
      );
      setDesktopPanel(
        initialTab === "eq" || initialTab === "queue" ? initialTab : "lyrics"
      );
      setOptionsMenuOpen(false);
      setOptionsSubmenu("main");
    }
  }, [open, initialTab]);

  useEffect(() => {
    setLiveDur(duration);
  }, [duration]);

  useEffect(() => {
    if (!open) return;
    return subscribeTime((t, d) => {
      setCurrentTime(t);
      if (d > 0) setLiveDur(d);
    });
  }, [open, subscribeTime]);

  if (!open) return null;

  const maxDur = liveDur > 0 ? liveDur : track?.duration || 0;
  const remainingSec = Math.max(0, maxDur - currentTime);
  const cover = track?.coverUrl || DEFAULT_COVER_IMAGE;
  const sourceHeader = track
    ? track.sourceType === "local"
      ? "Pustaka Offline"
      : track.album || "Official Studio Audio"
    : "Spitifi";
  const hasActiveSleep = sleepRemaining !== null || sleepAtTrackEnd;

  const openOptionsMenu = () => {
    setOptionsSubmenu("main");
    setOptionsMenuOpen((prev) => !prev);
  };

  const handleShare = async () => {
    if (!track) return;
    const shareText = `Mendengarkan "${track.title}" oleh ${track.artist} di Spitifi`;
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

  const renderOptionsDropdown = () => {
    if (!optionsMenuOpen) return null;
    return (
      <>
        <div
          className="fixed inset-0 z-40"
          onClick={() => setOptionsMenuOpen(false)}
        />
        <div className="spitifi-fade-in fixed right-4 sm:right-6 top-16 lg:static lg:absolute lg:right-0 lg:top-12 z-50 w-64 rounded-2xl border border-white/15 bg-[#1C1C1E]/95 p-1.5 shadow-2xl backdrop-blur-xl">
          {optionsSubmenu === "sleep" ? (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setOptionsSubmenu("main")}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-white/80 hover:bg-white/10"
              >
                <ChevronDown className="h-3.5 w-3.5 rotate-90" />
                <span>Sleep Timer</span>
              </button>
              <div className="my-1 border-t border-white/10" />
              {[15, 30, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    onSetSleepTimer(mins);
                    setOptionsMenuOpen(false);
                    onNotify(`Sleep timer diatur ke ${mins} menit.`);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium text-neutral-100 hover:bg-white/10"
                >
                  <span>{mins} menit</span>
                  <span className="font-mono-tabular text-neutral-400">{mins}:00</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  onSetSleepAtTrackEnd(true);
                  setOptionsMenuOpen(false);
                  onNotify("Musik akan berhenti setelah lagu ini selesai.");
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs hover:bg-white/10 ${
                  sleepAtTrackEnd ? "font-bold text-[#FA243C]" : "font-medium text-neutral-100"
                }`}
              >
                <span>Akhir Lagu</span>
                {sleepAtTrackEnd && <Check className="h-3.5 w-3.5 text-[#FA243C]" />}
              </button>
              {hasActiveSleep && (
                <button
                  type="button"
                  onClick={() => {
                    onSetSleepTimer(null);
                    onSetSleepAtTrackEnd(false);
                    setOptionsMenuOpen(false);
                    onNotify("Sleep timer dimatikan.");
                  }}
                  className="mt-1 w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#FF453A] hover:bg-[#FA243C]/15"
                >
                  Matikan Timer
                </button>
              )}
            </div>
          ) : optionsSubmenu === "playlist" && track ? (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setOptionsSubmenu("main")}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-white/80 hover:bg-white/10"
              >
                <ChevronDown className="h-3.5 w-3.5 rotate-90" />
                <span>Tambah ke Playlist</span>
              </button>
              <div className="my-1 border-t border-white/10" />
              {playlists.length === 0 ? (
                <p className="px-3 py-2.5 text-xs text-neutral-400">
                  Belum ada playlist di Koleksi Kamu.
                </p>
              ) : (
                <div className="aura-scroll max-h-52 overflow-y-auto space-y-0.5">
                  {playlists.map((pl) => {
                    const alreadyIn = pl.trackIds.includes(track.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        disabled={alreadyIn}
                        onClick={() => {
                          onAddTrackToPlaylist(pl.id, track.id);
                          setOptionsMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-55"
                      >
                        <span className="truncate">{pl.name}</span>
                        {alreadyIn && (
                          <Check className="h-3.5 w-3.5 text-[#FA243C] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setOptionsSubmenu("sleep")}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <span className="flex items-center gap-2.5">
                  <Moon className="h-4 w-4 text-[#FA243C]" />
                  <span>Sleep Timer</span>
                </span>
                <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                  {sleepRemaining !== null
                    ? formatTime(sleepRemaining)
                    : sleepAtTrackEnd
                    ? "Akhir Lagu"
                    : ""}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>

              {track && (
                <button
                  type="button"
                  onClick={() => setOptionsSubmenu("playlist")}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
                >
                  <span className="flex items-center gap-2.5">
                    <ListMusic className="h-4 w-4 text-[#FA243C]" />
                    <span>Tambah ke Playlist</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-neutral-400" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onToggleCampurMode();
                  setOptionsMenuOpen(false);
                  onNotify(
                    !campurMode
                      ? "Mode Campur-Campur aktif: acak cerdas lintas genre."
                      : "Mode Campur-Campur dimatikan."
                  );
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles className="h-4 w-4 text-[#FA243C]" />
                  <span>Campur-Campur</span>
                </span>
                <span
                  className={`text-[10px] font-bold ${
                    campurMode ? "text-[#FA243C]" : "text-neutral-400"
                  }`}
                >
                  {campurMode ? "ON" : "OFF"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMode((m) => (m === "eq" ? "cover" : "eq"));
                  setDesktopPanel((p) => (p === "eq" ? "lyrics" : "eq"));
                  setOptionsMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <Sliders className="h-4 w-4 text-[#FA243C]" />
                <span>5-Band Equalizer</span>
              </button>

              {track && track.sourceType !== "local" && (
                <button
                  type="button"
                  disabled={isDownloadingOffline || isOfflineSaved}
                  onClick={() => {
                    onSaveOffline(track);
                    setOptionsMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-60"
                >
                  {isDownloadingOffline ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#FA243C]" />
                  ) : isOfflineSaved ? (
                    <Check className="h-4 w-4 text-[#FA243C]" />
                  ) : (
                    <ArrowDownToLine className="h-4 w-4 text-neutral-300" />
                  )}
                  <span>{isOfflineSaved ? "Tersimpan Offline" : "Simpan ke Offline"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  void handleShare();
                  setOptionsMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10"
              >
                <Share2 className="h-4 w-4 text-neutral-300" />
                <span>Bagikan Lagu</span>
              </button>

              {track && (
                <button
                  type="button"
                  onClick={() => {
                    onHideAndSkip(track.id);
                    setOptionsMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[#FF453A] hover:bg-[#FA243C]/15"
                >
                  <X className="h-4 w-4" />
                  <span>Tidak Tertarik &amp; Lewati</span>
                </button>
              )}
            </div>
          )}
        </div>
      </>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sedang Diputar"
      className="spitifi-fade-in fixed inset-0 z-50 flex flex-col overflow-hidden bg-black text-white"
    >
      {/* Dynamic Ambient Blurred Cover + Animated Apple Music Lyrics Color Aura Backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={cover}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full scale-125 object-cover object-center opacity-35 blur-3xl transition-opacity duration-700"
        />
        <div
          style={{
            background: `linear-gradient(160deg, ${
              ambientColor || "#3A121C"
            }b5 0%, rgba(12, 12, 14, 0.85) 54%, rgba(0, 0, 0, 0.96) 100%)`,
          }}
          className="absolute inset-0 backdrop-blur-2xl"
        />
        <AmbientLyricsBackdrop
          palette={ambientPalette}
          intensity={mobileMode === "lyrics" || desktopPanel === "lyrics" ? "full" : "subtle"}
        />
      </div>

      {/* ===================================================================== */}
      {/* MOBILE / PORTRAIT APPLE MUSIC VIEW (< lg)                             */}
      {/* ===================================================================== */}
      <div className="relative z-10 h-full w-full overflow-hidden lg:hidden">
        {/* ---------------- MOBILE MODE 1: CENTERED 1:1 COVER VIEW ---------------- */}
        <div
          aria-hidden={mobileMode !== "cover"}
          className={`spitifi-stage-layer absolute inset-0 flex flex-col justify-between overflow-y-auto overflow-x-hidden px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] ${
            mobileMode === "cover"
              ? "opacity-100 scale-100 translate-y-0 pointer-events-auto z-20"
              : "opacity-0 scale-[0.94] -translate-y-4 pointer-events-none z-10"
          }`}
        >
            {/* Top Navigation Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 pb-2">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pemutar layar penuh"
                className="flex h-10 w-10 items-center justify-center rounded-full text-white/90 hover:bg-white/10 active:scale-95 spitifi-smooth-transition shrink-0"
              >
                <ChevronDown className="h-6 w-6" />
              </button>
              <div className="min-w-0 flex-1 px-2 text-center">
                <p className="truncate text-[11px] font-bold uppercase tracking-[0.14em] text-white/80">
                  {sourceHeader}
                </p>
              </div>
              <div className="w-10 shrink-0" />
            </div>

            {/* Centered Proportional 1:1 HD Cover Art with Smooth Bottom Ambient Blend */}
            <div className="flex shrink-0 items-center justify-center py-1">
              <div
                style={{
                  WebkitMaskImage:
                    "linear-gradient(to bottom, black 74%, rgba(0,0,0,0.88) 90%, transparent 100%)",
                  maskImage:
                    "linear-gradient(to bottom, black 74%, rgba(0,0,0,0.88) 90%, transparent 100%)",
                }}
                className="relative mx-auto aspect-square w-[min(86vw,38vh)] max-w-[340px] overflow-hidden rounded-2xl bg-[#1C1C1E] shadow-[0_22px_50px_rgba(0,0,0,0.6)] ring-1 ring-white/10"
              >
                <img
                  src={cover}
                  alt={track ? track.title : "Spitifi"}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                  }}
                  className="h-full w-full object-cover object-center spitifi-smooth-transition"
                />
                {isLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <Loader2 className="h-8 w-8 animate-spin text-[#FA243C]" />
                  </div>
                )}
              </div>
            </div>

            {/* Mobile Lower Controls Container (Compact, Symmetrical, One-Hand Reachable) */}
            <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col justify-end gap-3 pt-2">
              {/* Title & Artist + Star (★) & Options (•••) */}
              <div className="relative flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg sm:text-xl font-extrabold tracking-tight text-white">
                    {track ? track.title : "Siap Memutar"}
                  </h2>
                  <div className="mt-0.5 truncate text-sm font-medium text-white/75">
                    {track ? (
                      <ArtistLinks
                        artist={track.artist}
                        onSelectArtist={
                          onSelectArtist
                            ? (name) => {
                                onClose();
                                onSelectArtist(name);
                              }
                            : undefined
                        }
                      />
                    ) : (
                      "Spitifi"
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {track && (
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(track)}
                      aria-label={isFavorite ? "Hapus dari favorit" : "Tambahkan ke favorit"}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white hover:bg-white/15 active:scale-95 spitifi-smooth-transition"
                    >
                      <Star
                        className={`h-5 w-5 transition-colors ${
                          isFavorite ? "fill-[#FA243C] text-[#FA243C]" : "text-white/85"
                        }`}
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={openOptionsMenu}
                    aria-label="Menu opsi pemutar"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white hover:bg-white/15 active:scale-95 spitifi-smooth-transition"
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                </div>
                {renderOptionsDropdown()}
              </div>

              {/* Scrubber Duration & Remaining (-mm:ss) */}
              <div className="space-y-1">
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
                <div className="font-mono-tabular flex items-center justify-between text-xs text-white/70">
                  <span>{formatTime(currentTime)}</span>
                  <span>-{formatTime(remainingSec)}</span>
                </div>
              </div>

              {/* Main Transport Controls */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Acak antrean"
                  className={`flex h-11 w-11 items-center justify-center rounded-full spitifi-smooth-transition ${
                    settings.shuffle ? "text-[#FA243C]" : "text-white/65 hover:text-white"
                  }`}
                >
                  <Shuffle className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Lagu sebelumnya"
                  className="flex h-12 w-12 items-center justify-center rounded-full text-white active:scale-95 spitifi-smooth-transition"
                >
                  <SkipBack className="h-7 w-7 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? "Jeda" : "Putar"}
                  className="flex h-15 w-15 items-center justify-center rounded-full bg-white text-black shadow-2xl active:scale-95 spitifi-smooth-transition"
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
                  className="flex h-12 w-12 items-center justify-center rounded-full text-white active:scale-95 spitifi-smooth-transition"
                >
                  <SkipForward className="h-7 w-7 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label={`Mode ulang: ${settings.repeatMode}`}
                  className={`flex h-11 w-11 items-center justify-center rounded-full spitifi-smooth-transition ${
                    settings.repeatMode !== "off"
                      ? "text-[#FA243C]"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  {settings.repeatMode === "one" ? (
                    <Repeat1 className="h-5 w-5" />
                  ) : (
                    <Repeat className="h-5 w-5" />
                  )}
                </button>
              </div>

              {/* Volume Slider */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
                  aria-label={volume === 0 ? "Nyalakan suara" : "Bisukan suara"}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:text-white shrink-0"
                >
                  {volume === 0 ? (
                    <VolumeX className="h-4.5 w-4.5" />
                  ) : (
                    <Volume2 className="h-4.5 w-4.5" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  aria-label="Volume audio"
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="aura-range flex-1"
                />
              </div>

              {/* Bottom Toggle Row: Lirik & Antrean */}
              <div className="flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileMode("lyrics")}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-white/[0.08] text-xs font-bold text-white hover:bg-white/15 active:scale-[0.98] spitifi-smooth-transition"
                >
                  <FileText className="h-4 w-4 text-[#FA243C]" />
                  <span>Lirik</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileMode("queue")}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-white/[0.08] text-xs font-bold text-white hover:bg-white/15 active:scale-[0.98] spitifi-smooth-transition"
                >
                  <ListOrdered className="h-4 w-4 text-[#FA243C]" />
                  <span>Antrean ({queue.length})</span>
                </button>
              </div>
            </div>
        </div>

        {/* -------- MOBILE MODE 2: COMPACT HEADER + FULL LYRICS / QUEUE / EQ -------- */}
        <div
          aria-hidden={mobileMode === "cover"}
          className={`spitifi-stage-layer absolute inset-0 flex flex-col px-4 sm:px-5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] ${
            mobileMode !== "cover"
              ? "opacity-100 scale-100 translate-y-0 pointer-events-auto z-20"
              : "opacity-0 scale-[1.03] translate-y-5 pointer-events-none z-10"
          }`}
        >
            {/* Compact Mobile Header: Small Rounded Thumbnail + Title & Artist + Star (★) & Menu (•••) */}
            <div className="relative flex shrink-0 items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pemutar layar penuh"
                className="flex h-11 w-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10 shrink-0"
              >
                <ChevronDown className="h-6 w-6" />
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileMode("cover")}
                  aria-label="Kembali ke tampilan sampul"
                  className="shrink-0 rounded-xl"
                >
                  <img
                    src={cover}
                    alt={track ? track.title : "Spitifi"}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                    }}
                    className="h-12 w-12 rounded-xl object-cover object-center shadow-lg ring-1 ring-white/15"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setMobileMode("cover")}
                    className="block w-full truncate text-left text-sm font-extrabold text-white hover:underline"
                  >
                    {track ? track.title : "Siap Memutar"}
                  </button>
                  <div className="truncate text-xs font-medium text-white/70">
                    {track ? (
                      <ArtistLinks
                        artist={track.artist}
                        onSelectArtist={
                          onSelectArtist
                            ? (name) => {
                                onClose();
                                onSelectArtist(name);
                              }
                            : undefined
                        }
                      />
                    ) : (
                      "Spitifi"
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {track && (
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track)}
                    aria-label={isFavorite ? "Hapus dari favorit" : "Tambahkan ke favorit"}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 spitifi-smooth-transition"
                  >
                    <Star
                      className={`h-5 w-5 transition-colors ${
                        isFavorite ? "fill-[#FA243C] text-[#FA243C]" : "text-white/85"
                      }`}
                    />
                  </button>
                )}

                <button
                  type="button"
                  onClick={openOptionsMenu}
                  aria-label="Menu opsi pemutar"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 spitifi-smooth-transition"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              </div>
              {renderOptionsDropdown()}
            </div>

            {/* Full-Height Animated Lyrics / Queue / EQ Stage */}
            <div className="flex-1 min-h-0 py-2 flex flex-col">
              {mobileMode === "eq" ? (
                <div className="aura-scroll flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-[#1C1C1E]/60 p-4 backdrop-blur-md">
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
              ) : mobileMode === "queue" ? (
                <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-white/10 bg-[#1C1C1E]/60 p-4 backdrop-blur-md">
                  <QueuePanel
                    queue={queue}
                    queueIndex={queueIndex}
                    onSelectIndex={onSelectQueueTrack}
                    onRemoveIndex={onRemoveQueueIndex}
                    onClearQueue={onClearQueue}
                    onSelectArtist={
                      onSelectArtist
                        ? (name) => {
                            onClose();
                            onSelectArtist(name);
                          }
                        : undefined
                    }
                  />
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col">
                  <LyricsPanel
                    track={track}
                    subscribeTime={subscribeTime}
                    duration={maxDur}
                    isPlaying={isPlaying}
                    onSeek={onSeek}
                    immersive
                  />
                </div>
              )}
            </div>

            {/* Compact Mobile Mini Scrubber + Controls + Mode Switcher */}
            <div className="shrink-0 space-y-2.5 pt-2 border-t border-white/[0.08]">
              <div className="space-y-1">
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
                <div className="font-mono-tabular flex items-center justify-between text-[11px] text-white/65">
                  <span>{formatTime(currentTime)}</span>
                  <span>-{formatTime(remainingSec)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMobileMode("cover")}
                  className="flex h-11 items-center gap-1.5 rounded-2xl bg-white/[0.08] px-3 text-xs font-bold text-white hover:bg-white/15 active:scale-95 spitifi-smooth-transition"
                >
                  <Disc3 className="h-4 w-4 text-[#FA243C]" />
                  <span>Sampul</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onPrev}
                    aria-label="Lagu sebelumnya"
                    className="flex h-11 w-11 items-center justify-center rounded-full text-white active:scale-95"
                  >
                    <SkipBack className="h-6 w-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? "Jeda" : "Putar"}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause className="h-6 w-6 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-6 w-6 fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Lagu berikutnya"
                    className="flex h-11 w-11 items-center justify-center rounded-full text-white active:scale-95"
                  >
                    <SkipForward className="h-6 w-6 fill-current" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setMobileMode(mobileMode === "queue" ? "lyrics" : "queue")
                  }
                  className={`flex h-11 items-center gap-1.5 rounded-2xl px-3 text-xs font-bold active:scale-95 spitifi-smooth-transition ${
                    mobileMode === "queue"
                      ? "bg-[#FA243C] text-white"
                      : "bg-white/[0.08] text-white hover:bg-white/15"
                  }`}
                >
                  <ListOrdered className="h-4 w-4" />
                  <span>Antrean</span>
                </button>
              </div>
            </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* DESKTOP / LANDSCAPE APPLE MUSIC 2-COLUMN SPLIT-VIEW (lg:)             */}
      {/* ===================================================================== */}
      <div className="relative z-10 hidden h-full w-full flex-col overflow-y-auto overflow-x-hidden lg:flex">
        {/* Desktop Top Bar */}
        <header className="relative mx-auto flex w-full max-w-6xl shrink-0 items-center justify-between gap-4 px-8 pt-5 pb-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemutar layar penuh"
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10 hover:text-white spitifi-smooth-transition shrink-0"
          >
            <ChevronDown className="h-6 w-6" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">
              SEDANG DIPUTAR
            </p>
            <p className="truncate text-xs font-bold text-white/95">{sourceHeader}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDesktopPanel("lyrics")}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold spitifi-smooth-transition ${
                desktopPanel === "lyrics"
                  ? "bg-white/15 text-white"
                  : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-[#FA243C]" />
              <span>Lirik</span>
            </button>
            <button
              type="button"
              onClick={() => setDesktopPanel(desktopPanel === "queue" ? "lyrics" : "queue")}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold spitifi-smooth-transition ${
                desktopPanel === "queue"
                  ? "bg-white/15 text-[#FA243C]"
                  : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              <span>Antrean</span>
            </button>
            <button
              type="button"
              onClick={() => setDesktopPanel(desktopPanel === "eq" ? "lyrics" : "eq")}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold spitifi-smooth-transition ${
                desktopPanel === "eq"
                  ? "bg-white/15 text-[#FA243C]"
                  : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>EQ</span>
            </button>
          </div>
        </header>

        {/* Desktop Split-View Grid: Left Controls + Right Large Lyrics */}
        <div className="mx-auto grid w-full max-w-6xl flex-1 min-h-0 grid-cols-12 items-center gap-12 xl:gap-16 px-8 py-4">
          {/* Left Column: Centered Rounded-2xl HD Artwork + Metadata + Star/Options + Scrubber + Full Controls + Volume */}
          <div className="col-span-5 flex flex-col items-center justify-center">
            <div className="relative mx-auto aspect-square w-full max-w-[380px] overflow-hidden rounded-2xl bg-[#1C1C1E] shadow-[0_28px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
              <img
                src={cover}
                alt={track ? track.title : "Spitifi"}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                }}
                className="h-full w-full object-cover object-center spitifi-smooth-transition"
              />
              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <Loader2 className="h-8 w-8 animate-spin text-[#FA243C]" />
                </div>
              )}
            </div>

            <div className="relative mx-auto mt-5 flex w-full max-w-[380px] items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-2xl font-extrabold tracking-tight text-white">
                  {track ? track.title : "Siap Memutar"}
                </h2>
                <div className="mt-0.5 truncate text-sm font-medium text-white/75">
                  {track ? (
                    <ArtistLinks
                      artist={track.artist}
                      onSelectArtist={
                        onSelectArtist
                          ? (name) => {
                              onClose();
                              onSelectArtist(name);
                            }
                          : undefined
                      }
                    />
                  ) : (
                    "Spitifi"
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {track && (
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track)}
                    aria-label={isFavorite ? "Hapus dari favorit" : "Tambahkan ke favorit"}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white hover:bg-white/15 active:scale-95 spitifi-smooth-transition"
                  >
                    <Star
                      className={`h-5 w-5 transition-colors ${
                        isFavorite ? "fill-[#FA243C] text-[#FA243C]" : "text-white/85"
                      }`}
                    />
                  </button>
                )}

                <button
                  type="button"
                  onClick={openOptionsMenu}
                  aria-label="Menu opsi pemutar"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white hover:bg-white/15 active:scale-95 spitifi-smooth-transition"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              </div>

              {renderOptionsDropdown()}
            </div>

            {/* Scrubber Bar */}
            <div className="mx-auto mt-3.5 w-full max-w-[380px] space-y-1">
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
              <div className="font-mono-tabular flex items-center justify-between text-xs text-white/70">
                <span>{formatTime(currentTime)}</span>
                <span>-{formatTime(remainingSec)}</span>
              </div>
            </div>

            {/* Full Transport Controls (Shuffle, Prev, Play/Pause, Next, Repeat) */}
            <div className="mx-auto mt-3 flex w-full max-w-[380px] items-center justify-between gap-2">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Acak antrean"
                className={`flex h-10 w-10 items-center justify-center rounded-full spitifi-smooth-transition ${
                  settings.shuffle ? "text-[#FA243C]" : "text-white/65 hover:text-white"
                }`}
              >
                <Shuffle className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                aria-label="Lagu sebelumnya"
                className="flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 spitifi-smooth-transition"
              >
                <SkipBack className="h-7 w-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "Jeda" : "Putar"}
                className="flex h-15 w-15 items-center justify-center rounded-full bg-white text-black shadow-2xl hover:scale-105 active:scale-95 spitifi-smooth-transition"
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
                className="flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10 active:scale-95 spitifi-smooth-transition"
              >
                <SkipForward className="h-7 w-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={`Mode ulang: ${settings.repeatMode}`}
                className={`flex h-10 w-10 items-center justify-center rounded-full spitifi-smooth-transition ${
                  settings.repeatMode !== "off"
                    ? "text-[#FA243C]"
                    : "text-white/65 hover:text-white"
                }`}
              >
                {settings.repeatMode === "one" ? (
                  <Repeat1 className="h-5 w-5" />
                ) : (
                  <Repeat className="h-5 w-5" />
                )}
              </button>
            </div>

            {/* Volume Slider + Subtle Active Badges (if Sleep Timer / Campur active) */}
            <div className="mx-auto mt-3 flex w-full max-w-[380px] items-center gap-3">
              <button
                type="button"
                onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
                aria-label={volume === 0 ? "Nyalakan suara" : "Bisukan suara"}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 hover:text-white shrink-0"
              >
                {volume === 0 ? (
                  <VolumeX className="h-4.5 w-4.5" />
                ) : (
                  <Volume2 className="h-4.5 w-4.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                aria-label="Volume audio"
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="aura-range flex-1"
              />
            </div>

            {(hasActiveSleep || campurMode) && (
              <div className="mx-auto mt-2.5 flex w-full max-w-[380px] items-center gap-4 text-[11px] font-semibold text-[#FA243C]">
                {hasActiveSleep && (
                  <span className="inline-flex items-center gap-1.5">
                    <Moon className="h-3.5 w-3.5" />
                    <span className="font-mono-tabular">
                      Timer: {sleepRemaining !== null ? formatTime(sleepRemaining) : "Akhir Lagu"}
                    </span>
                  </span>
                )}
                {campurMode && (
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Campur-Campur Aktif</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Large Apple Music Synced Lyrics (or Queue / EQ) */}
          <div className="col-span-7 flex h-[min(74vh,640px)] flex-col min-h-0">
            {desktopPanel === "eq" ? (
              <div className="aura-scroll flex-1 min-h-0 overflow-y-auto rounded-3xl border border-white/10 bg-[#1C1C1E]/60 p-6 backdrop-blur-md">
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
            ) : desktopPanel === "queue" ? (
              <div className="flex-1 min-h-0 flex flex-col rounded-3xl border border-white/10 bg-[#1C1C1E]/60 p-6 backdrop-blur-md">
                <QueuePanel
                  queue={queue}
                  queueIndex={queueIndex}
                  onSelectIndex={onSelectQueueTrack}
                  onRemoveIndex={onRemoveQueueIndex}
                  onClearQueue={onClearQueue}
                  onSelectArtist={
                    onSelectArtist
                      ? (name) => {
                          onClose();
                          onSelectArtist(name);
                        }
                      : undefined
                  }
                />
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col">
                <LyricsPanel
                  track={track}
                  subscribeTime={subscribeTime}
                  duration={maxDur}
                  isPlaying={isPlaying}
                  onSeek={onSeek}
                  immersive
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
