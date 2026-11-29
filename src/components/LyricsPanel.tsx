import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock,
  Crosshair,
  Edit3,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { Track } from "../types/music";
import { getLyrics, saveLyrics } from "../services/db";
import {
  formatLrcTimestamp,
  formatLyricBadgeTime,
  getActiveLyricIndex,
  parseLyrics,
  serializeSyncedLyrics,
  type SyncedLyricLine,
} from "../services/lrcParser";

interface LyricsPanelProps {
  track: Track | null;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  duration: number;
  isPlaying: boolean;
  onSeek?: (seconds: number) => void;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  subscribeTime,
  duration,
  isPlaying,
  onSeek,
}) => {
  const [currentTime, setCurrentTime] = useState(0);
  const [liveDuration, setLiveDuration] = useState(duration);
  const [lyrics, setLyrics] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [isTapSyncing, setIsTapSyncing] = useState(false);
  const [tapCursor, setTapCursor] = useState(0);
  const [tapStampedLines, setTapStampedLines] = useState<SyncedLyricLine[]>([]);
  const [isFetchingOnline, setIsFetchingOnline] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const [estimatePlainSync, setEstimatePlainSync] = useState(true);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    setLiveDuration(duration);
  }, [duration]);

  useEffect(() => {
    return subscribeTime((t, d) => {
      setCurrentTime(t);
      if (d > 0) setLiveDuration(d);
    });
  }, [subscribeTime]);

  const fetchOnlineLyrics = async (
    targetTrack: Track,
    signal?: AbortSignal
  ): Promise<string | null> => {
    if (!navigator.onLine || !targetTrack.title) return null;
    try {
      const params = new URLSearchParams({
        title: targetTrack.title,
        artist: targetTrack.artist || "",
      });
      if (targetTrack.duration > 0) {
        params.set("duration", String(Math.round(targetTrack.duration)));
      }
      const resp = await fetch(`/api/online/lyrics?${params.toString()}`, { signal });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      };
      return data.syncedLyrics || data.plainLyrics || null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!track) {
      setLyrics("");
      setIsEditing(false);
      setIsTapSyncing(false);
      lastTrackIdRef.current = null;
      return;
    }

    lastTrackIdRef.current = track.id;
    setIsEditing(false);
    setIsTapSyncing(false);
    setAutoFollow(true);

    let mounted = true;
    const controller = new AbortController();

    void getLyrics(track.id).then(async (stored) => {
      if (!mounted) return;
      const initial = stored || track.lyrics || "";
      if (initial) {
        setLyrics(initial);
        return;
      }

      setLyrics("");
      if (navigator.onLine) {
        setIsFetchingOnline(true);
        const fetched = await fetchOnlineLyrics(track, controller.signal);
        if (mounted && lastTrackIdRef.current === track.id) {
          setIsFetchingOnline(false);
          if (fetched) {
            setLyrics(fetched);
            void saveLyrics(track.id, fetched);
          }
        }
      }
    });

    return () => {
      mounted = false;
      controller.abort();
      setIsFetchingOnline(false);
    };
  }, [track]);

  const parsed = useMemo(() => parseLyrics(lyrics), [lyrics]);

  const activeSyncedIndex = useMemo(() => {
    if (!parsed.isSynced) return -1;
    return getActiveLyricIndex(parsed.lines, currentTime);
  }, [parsed, currentTime]);

  const estimatedPlainIndex = useMemo(() => {
    if (parsed.isSynced || !estimatePlainSync || parsed.plainLines.length === 0) return -1;
    const totalDur = liveDuration > 0 ? liveDuration : track?.duration || 0;
    if (totalDur <= 0 || currentTime <= 0) return -1;
    const ratio = Math.min(0.999, Math.max(0, currentTime / totalDur));
    return Math.floor(ratio * parsed.plainLines.length);
  }, [parsed, estimatePlainSync, liveDuration, track?.duration, currentTime]);

  const effectiveActiveIndex = parsed.isSynced ? activeSyncedIndex : estimatedPlainIndex;

  useEffect(() => {
    if (!autoFollow || isEditing || isTapSyncing || effectiveActiveIndex < 0) return;
    const container = containerRef.current;
    const el = activeLineRef.current;
    if (!container || !el) return;
    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const offsetWithin = elRect.top - containerRect.top + container.scrollTop;
    const targetTop = Math.max(
      0,
      offsetWithin - container.clientHeight / 2 + el.clientHeight / 2
    );
    container.scrollTo({ top: targetTop, behavior: "smooth" });
  }, [effectiveActiveIndex, autoFollow, isEditing, isTapSyncing]);

  const handleSave = async (nextText?: string) => {
    if (!track) return;
    const finalText = nextText ?? lyrics;
    await saveLyrics(track.id, finalText);
    setLyrics(finalText);
    setIsEditing(false);
    setIsTapSyncing(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleRefreshOnline = async () => {
    if (!track || isFetchingOnline || !navigator.onLine) return;
    setIsFetchingOnline(true);
    const fetched = await fetchOnlineLyrics(track);
    setIsFetchingOnline(false);
    if (fetched) {
      await handleSave(fetched);
    }
  };

  const startTapSync = () => {
    const sourceLines = parsed.isSynced
      ? parsed.lines.map((l) => l.text).filter(Boolean)
      : parsed.plainLines;
    if (sourceLines.length === 0) return;
    setTapStampedLines(sourceLines.map((text) => ({ time: -1, text })));
    setTapCursor(0);
    setIsEditing(false);
    setIsTapSyncing(true);
  };

  const stampCurrentTapLine = () => {
    if (!isTapSyncing || tapCursor >= tapStampedLines.length) return;
    const stampedTime = Math.max(0, currentTime);
    const updated = tapStampedLines.map((item, idx) =>
      idx === tapCursor ? { ...item, time: stampedTime } : item
    );
    setTapStampedLines(updated);
    const nextCursor = tapCursor + 1;
    if (nextCursor >= updated.length) {
      const lrcOutput = serializeSyncedLyrics(
        updated.map((l, i) => ({
          time: l.time >= 0 ? l.time : i * 3,
          text: l.text,
        }))
      );
      void handleSave(lrcOutput);
    } else {
      setTapCursor(nextCursor);
    }
  };

  const finishTapSyncEarly = () => {
    const valid = tapStampedLines.filter((l) => l.time >= 0);
    if (valid.length === 0) {
      setIsTapSyncing(false);
      return;
    }
    const lastStampedTime = valid[valid.length - 1].time;
    const completed = tapStampedLines.map((item, idx) => {
      if (item.time >= 0) return item;
      return { ...item, time: lastStampedTime + (idx - valid.length + 1) * 3 };
    });
    void handleSave(serializeSyncedLyrics(completed));
  };

  if (!track) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <FileText className="h-8 w-8 text-neutral-600" />
        <p className="mt-3 text-sm font-semibold text-neutral-300">Belum ada lagu diputar</p>
        <p className="mt-1 text-xs text-neutral-500">
          Pilih lagu untuk melihat lirik sinkron otomatis atau menyimpannya secara offline.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col space-y-3">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-bold text-white">{track.title}</h3>
            {parsed.isSynced && !isEditing && !isTapSyncing && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1ED760] shrink-0">
                <Sparkles className="h-3 w-3" />
                LRC Sync
              </span>
            )}
          </div>
          <p className="truncate text-xs text-neutral-400">{track.artist}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs text-[#1ED760]">
              <Check className="h-3.5 w-3.5" />
              Tersimpan
            </span>
          )}

          {!isEditing && !isTapSyncing && (
            <>
              {navigator.onLine && (
                <button
                  type="button"
                  disabled={isFetchingOnline}
                  onClick={() => void handleRefreshOnline()}
                  title="Cari ulang lirik LRC sinkron"
                  aria-label="Cari ulang lirik sinkron"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#242424] text-neutral-300 hover:bg-[#2F2F2F] hover:text-white transition disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isFetchingOnline ? "animate-spin" : ""}`} />
                </button>
              )}

              {parsed.plainLines.length > 0 && !parsed.isSynced && (
                <button
                  type="button"
                  onClick={startTapSync}
                  className="inline-flex items-center gap-1 rounded-full bg-[#242424] px-3 py-1.5 text-[11px] font-semibold text-[#1ED760] hover:bg-[#2F2F2F] transition"
                >
                  <Clock className="h-3 w-3" />
                  <span>Tap Sync</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsTapSyncing(false);
                  setIsEditing(true);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#242424] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2F2F2F] transition"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{lyrics ? "Edit" : "Tempel"}</span>
              </button>
            </>
          )}

          {isEditing && (
            <>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="rounded-full bg-[#242424] px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                className="rounded-full bg-[#1DB954] px-3.5 py-1.5 text-xs font-bold text-[#121212] hover:bg-[#1ED760] transition"
              >
                Simpan
              </button>
            </>
          )}
        </div>
      </div>

      {!isEditing && !isTapSyncing && lyrics && (
        <div className="flex shrink-0 items-center justify-between gap-2 text-[11px] text-neutral-400">
          <span>
            {parsed.isSynced
              ? "Ketuk baris lirik untuk melompat ke bagian lagu"
              : "Lirik teks · Klik Tap Sync untuk waktu presisi"}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {!parsed.isSynced && (
              <button
                type="button"
                onClick={() => setEstimatePlainSync((v) => !v)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                  estimatePlainSync
                    ? "bg-[#1DB954]/20 text-[#1ED760]"
                    : "bg-[#242424] text-neutral-400"
                }`}
              >
                {estimatePlainSync ? "Estimasi Aktif" : "Estimasi Mati"}
              </button>
            )}

            {!autoFollow && effectiveActiveIndex >= 0 && (
              <button
                type="button"
                onClick={() => {
                  setAutoFollow(true);
                  const container = containerRef.current;
                  const el = activeLineRef.current;
                  if (container && el) {
                    const containerRect = container.getBoundingClientRect();
                    const elRect = el.getBoundingClientRect();
                    const offsetWithin = elRect.top - containerRect.top + container.scrollTop;
                    const targetTop = Math.max(
                      0,
                      offsetWithin - container.clientHeight / 2 + el.clientHeight / 2
                    );
                    container.scrollTo({ top: targetTop, behavior: "smooth" });
                  }
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#1DB954] px-2.5 py-0.5 text-[10px] font-bold text-[#121212]"
              >
                <Crosshair className="h-3 w-3" />
                <span>Ikuti</span>
              </button>
            )}
          </div>
        </div>
      )}

      {isEditing ? (
        <div className="space-y-2">
          <p className="text-[11px] text-neutral-400">
            Mendukung format timestamp LRC (<span className="font-mono-tabular text-[#1ED760]">[00:15.20] Baris lirik</span>) atau teks biasa.
          </p>
          <textarea
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            placeholder="[00:12.40] Tempel lirik LRC atau teks biasa di sini..."
            rows={11}
            className="w-full rounded-xl border border-white/10 bg-[#121212] p-3.5 text-sm leading-relaxed text-white placeholder:text-neutral-500 focus:border-[#1DB954] focus:outline-none"
          />
        </div>
      ) : isTapSyncing ? (
        <div className="flex flex-1 min-h-0 flex-col rounded-xl bg-[#181818] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#1ED760]">Mode Rekam Waktu (Tap Sync)</p>
              <p className="font-mono-tabular text-[11px] text-neutral-400">
                Posisi: {formatLrcTimestamp(currentTime)} · Baris {Math.min(tapCursor + 1, tapStampedLines.length)}/{tapStampedLines.length}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsTapSyncing(false)}
                className="rounded-full bg-[#282828] px-3 py-1 text-[11px] text-neutral-300"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={finishTapSyncEarly}
                className="rounded-full bg-[#1DB954] px-3 py-1 text-[11px] font-bold text-[#121212]"
              >
                Selesai
              </button>
            </div>
          </div>

          <div className="aura-scroll flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-1">
            {tapStampedLines.map((line, idx) => {
              const isCurrentTarget = idx === tapCursor;
              const isStamped = line.time >= 0;
              return (
                <div
                  key={`tap_${idx}`}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs transition ${
                    isCurrentTarget
                      ? "bg-[#1DB954]/20 text-[#1ED760] font-bold"
                      : isStamped
                      ? "bg-[#242424] text-neutral-300"
                      : "text-neutral-500"
                  }`}
                >
                  <span className="truncate">{line.text}</span>
                  <span className="font-mono-tabular text-[10px] shrink-0">
                    {isStamped ? formatLyricBadgeTime(line.time) : "--:--"}
                  </span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={stampCurrentTapLine}
            className="w-full shrink-0 rounded-full bg-[#1DB954] py-2.5 text-xs font-bold text-[#121212] hover:bg-[#1ED760] active:scale-[0.98] transition"
          >
            Tandai Baris Ini ({formatLyricBadgeTime(currentTime)})
          </button>
        </div>
      ) : isFetchingOnline ? (
        <div className="flex flex-col items-center justify-center rounded-xl bg-[#181818] py-12 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#1DB954]" />
          <p className="mt-3 text-xs font-medium text-neutral-300">
            Mencari lirik sinkron (LRC) untuk {track.title}...
          </p>
        </div>
      ) : parsed.isSynced ? (
        <div
          ref={containerRef}
          onWheel={() => setAutoFollow(false)}
          onTouchStart={() => setAutoFollow(false)}
          className="aura-scroll flex-1 min-h-0 overflow-y-auto rounded-xl bg-[#181818]/90 p-3 space-y-1"
        >
          {parsed.lines.map((line, idx) => {
            const isActive = idx === activeSyncedIndex;
            const isPassed = activeSyncedIndex >= 0 && idx < activeSyncedIndex;
            const displayText = line.text || "··· Instrumental ···";
            return (
              <button
                key={`sync_${idx}_${line.time}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                onClick={() => {
                  setAutoFollow(true);
                  onSeek?.(line.time);
                }}
                className={`group flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 ${
                  isActive
                    ? "bg-[#282828] text-[#1ED760]"
                    : isPassed
                    ? "text-neutral-500 hover:bg-[#222222] hover:text-neutral-300"
                    : "text-neutral-300 hover:bg-[#222222] hover:text-white"
                }`}
              >
                <span
                  className={`leading-relaxed ${
                    isActive ? "text-[15px] font-bold" : "text-[13px] font-medium"
                  }`}
                >
                  {displayText}
                </span>
                <span
                  className={`font-mono-tabular mt-0.5 text-[10px] shrink-0 transition-opacity ${
                    isActive
                      ? "text-[#1ED760] opacity-100"
                      : "text-neutral-500 opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {formatLyricBadgeTime(line.time)}
                </span>
              </button>
            );
          })}
        </div>
      ) : parsed.plainLines.length > 0 ? (
        <div
          ref={containerRef}
          onWheel={() => setAutoFollow(false)}
          onTouchStart={() => setAutoFollow(false)}
          className="aura-scroll flex-1 min-h-0 overflow-y-auto rounded-xl bg-[#181818]/90 p-3 space-y-1.5"
        >
          {parsed.plainLines.map((line, idx) => {
            const isActive = idx === estimatedPlainIndex;
            const isPassed = estimatedPlainIndex >= 0 && idx < estimatedPlainIndex;
            return (
              <div
                key={`plain_${idx}`}
                ref={isActive ? (activeLineRef as unknown as React.RefObject<HTMLDivElement>) : undefined}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  isActive
                    ? "bg-[#282828] text-[#1ED760] font-bold text-[14px]"
                    : isPassed
                    ? "text-neutral-500 text-[13px]"
                    : "text-neutral-300 text-[13px]"
                }`}
              >
                {line}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#181818] p-6 text-center space-y-3">
          <div>
            <p className="text-sm font-semibold text-neutral-200">
              Lirik belum tersedia untuk lagu ini.
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Tempel lirik LRC atau teks biasa untuk menyimpannya secara offline di perangkatmu.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            {navigator.onLine && (
              <button
                type="button"
                onClick={() => void handleRefreshOnline()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#282828] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#333333] transition"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Cari Lirik</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1DB954] px-3.5 py-1.5 text-xs font-bold text-[#121212] hover:bg-[#1ED760] transition"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Tempel Lirik</span>
            </button>
          </div>
        </div>
      )}

      {isPlaying && parsed.isSynced && activeSyncedIndex >= 0 && !isEditing && !isTapSyncing && (
        <div className="flex shrink-0 items-center justify-between text-[10px] text-neutral-400 px-1">
          <span>Sinkronisasi aktif</span>
          <span className="font-mono-tabular">
            Baris {activeSyncedIndex + 1} / {parsed.lines.length}
          </span>
        </div>
      )}
    </div>
  );
};
