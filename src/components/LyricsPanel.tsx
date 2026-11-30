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
  buildLyricDisplayItems,
  formatLrcTimestamp,
  formatLyricBadgeTime,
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
  immersive?: boolean;
}

export async function fetchLyricsWithVercelFallback(
  targetTrack: Track,
  signal?: AbortSignal
): Promise<string | null> {
  if (!navigator.onLine || !targetTrack.title) return null;

  // 1. Try local/Express backend route first when available
  try {
    const params = new URLSearchParams({
      title: targetTrack.title,
      artist: targetTrack.artist || "",
    });
    if (targetTrack.duration > 0) {
      params.set("duration", String(Math.round(targetTrack.duration)));
    }
    const resp = await fetch(`/api/online/lyrics?${params.toString()}`, { signal });
    if (resp.ok) {
      const data = (await resp.json()) as {
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      };
      const found = data.syncedLyrics || data.plainLyrics || null;
      if (found) return found;
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // 2. Direct client-side LRCLIB API (Access-Control-Allow-Origin: *, works cleanly on static Vercel)
  const cleanTitle = targetTrack.title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  const cleanArtist = (targetTrack.artist || "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .trim();

  try {
    const getParams = new URLSearchParams({
      track_name: cleanTitle || targetTrack.title,
      artist_name: cleanArtist,
    });
    if (targetTrack.duration >= 60) {
      getParams.set("duration", String(Math.round(targetTrack.duration)));
    }
    const directGet = await fetch(`https://lrclib.net/api/get?${getParams.toString()}`, {
      signal,
    });
    if (directGet.ok) {
      const item = (await directGet.json()) as {
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      };
      if (item.syncedLyrics || item.plainLyrics) {
        return item.syncedLyrics || item.plainLyrics || null;
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  try {
    const q = `${cleanTitle} ${cleanArtist}`.trim();
    const searchResp = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
      { signal }
    );
    if (!searchResp.ok) return null;
    const rows = (await searchResp.json()) as Array<{
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }>;
    const best =
      rows.find((r) => Boolean(r.syncedLyrics)) || rows.find((r) => Boolean(r.plainLyrics));
    return best?.syncedLyrics || best?.plainLyrics || null;
  } catch {
    return null;
  }
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  subscribeTime,
  duration,
  isPlaying,
  onSeek,
  immersive = false,
}) => {
  const [tapTime, setTapTime] = useState(0);
  const [activeLineIdx, setActiveLineIdx] = useState(-1);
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
  const currentTimeRef = useRef(0);
  const activeLineIdxRef = useRef(-1);
  const liveDurationRef = useRef(duration);
  liveDurationRef.current = liveDuration;
  const isTapSyncingRef = useRef(false);
  isTapSyncingRef.current = isTapSyncing;

  useEffect(() => {
    setLiveDuration(duration);
  }, [duration]);

  useEffect(() => {
    if (!track) {
      setLyrics("");
      setIsEditing(false);
      setIsTapSyncing(false);
      setActiveLineIdx(-1);
      activeLineIdxRef.current = -1;
      lastTrackIdRef.current = null;
      return;
    }

    lastTrackIdRef.current = track.id;
    setIsEditing(false);
    setIsTapSyncing(false);
    setAutoFollow(true);
    setActiveLineIdx(-1);
    activeLineIdxRef.current = -1;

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
        const fetched = await fetchLyricsWithVercelFallback(track, controller.signal);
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

  const displayItems = useMemo(() => {
    if (!parsed.isSynced) return [];
    return buildLyricDisplayItems(
      parsed.lines,
      liveDuration > 0 ? liveDuration : track?.duration || 0
    );
  }, [parsed, liveDuration, track?.duration]);

  const parsedRef = useRef(parsed);
  parsedRef.current = parsed;
  const displayItemsRef = useRef(displayItems);
  displayItemsRef.current = displayItems;
  const estimatePlainSyncRef = useRef(estimatePlainSync);
  estimatePlainSyncRef.current = estimatePlainSync;
  const trackDurationRef = useRef(track?.duration || 0);
  trackDurationRef.current = track?.duration || 0;

  const computeActiveIdx = (t: number, d: number): number => {
    const p = parsedRef.current;
    const items = displayItemsRef.current;
    if (p.isSynced && items.length > 0) {
      const target = t + 0.18;
      let active = -1;
      for (let i = 0; i < items.length; i++) {
        if (items[i].time <= target) {
          active = i;
        } else {
          break;
        }
      }
      return active;
    }
    if (!p.isSynced && estimatePlainSyncRef.current && p.plainLines.length > 0) {
      const totalDur = d > 0 ? d : liveDurationRef.current > 0 ? liveDurationRef.current : trackDurationRef.current;
      if (totalDur <= 0 || t <= 0) return -1;
      const ratio = Math.min(0.999, Math.max(0, t / totalDur));
      return Math.floor(ratio * p.plainLines.length);
    }
    return -1;
  };

  useEffect(() => {
    return subscribeTime((t, d) => {
      currentTimeRef.current = t;
      if (d > 0 && Math.abs(d - liveDurationRef.current) > 0.5) {
        liveDurationRef.current = d;
        setLiveDuration(d);
      }
      if (isTapSyncingRef.current) {
        setTapTime(t);
      }
      const nextIdx = computeActiveIdx(t, d);
      if (nextIdx !== activeLineIdxRef.current) {
        activeLineIdxRef.current = nextIdx;
        setActiveLineIdx(nextIdx);
      }
    });
  }, [subscribeTime]);

  useEffect(() => {
    const nextIdx = computeActiveIdx(currentTimeRef.current, liveDurationRef.current);
    if (nextIdx !== activeLineIdxRef.current) {
      activeLineIdxRef.current = nextIdx;
      setActiveLineIdx(nextIdx);
    }
  }, [parsed, displayItems, estimatePlainSync]);

  const activeDisplayIndex = parsed.isSynced ? activeLineIdx : -1;
  const estimatedPlainIndex = !parsed.isSynced ? activeLineIdx : -1;
  const effectiveActiveIndex = activeLineIdx;

  useEffect(() => {
    if (!autoFollow || isEditing || isTapSyncing || effectiveActiveIndex < 0) return;
    const frameId = requestAnimationFrame(() => {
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
    });
    return () => cancelAnimationFrame(frameId);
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
    const fetched = await fetchLyricsWithVercelFallback(track);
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
    const stampedTime = Math.max(0, currentTimeRef.current);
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

  const getLineVisualStyle = (idx: number, activeIdx: number): React.CSSProperties => {
    if (activeIdx < 0) {
      return {
        opacity: immersive ? 0.78 : 0.85,
        filter: "blur(0px)",
        transform: "translate3d(0, 0, 0) scale(1)",
      };
    }
    const dist = Math.abs(idx - activeIdx);
    if (dist === 0) {
      return {
        opacity: 1,
        filter: "blur(0px)",
        transform: immersive
          ? "translate3d(0, 0, 0) scale(1.02)"
          : "translate3d(0, 0, 0) scale(1.03)",
      };
    }
    if (dist === 1) {
      return {
        opacity: immersive ? 0.52 : 0.48,
        filter: immersive ? "blur(0.6px)" : "blur(0.8px)",
        transform: "translate3d(0, 0, 0) scale(1)",
      };
    }
    if (dist === 2) {
      return {
        opacity: immersive ? 0.32 : 0.34,
        filter: immersive ? "blur(1.4px)" : "blur(1.4px)",
        transform: "translate3d(0, 0, 0) scale(0.99)",
      };
    }
    return {
      opacity: immersive ? 0.2 : 0.25,
      filter: immersive ? "blur(2.2px)" : "blur(1.8px)",
      transform: "translate3d(0, 0, 0) scale(0.985)",
    };
  };

  return (
    <div className="flex h-full min-h-0 flex-col space-y-2.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3
              className={`truncate font-bold text-white ${
                immersive ? "text-xs uppercase tracking-[0.14em] text-white/75" : "text-sm"
              }`}
            >
              {immersive ? "Lirik" : track.title}
            </h3>
            {parsed.isSynced && !isEditing && !isTapSyncing && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1ED760] shrink-0">
                <Sparkles className="h-3 w-3" />
                Live Sync
              </span>
            )}
          </div>
          {!immersive && <p className="truncate text-xs text-neutral-400">{track.artist}</p>}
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
                Posisi: {formatLrcTimestamp(tapTime)} · Baris {Math.min(tapCursor + 1, tapStampedLines.length)}/{tapStampedLines.length}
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
            Tandai Baris Ini ({formatLyricBadgeTime(tapTime)})
          </button>
        </div>
      ) : isFetchingOnline ? (
        <div
          className={`flex flex-1 flex-col items-center justify-center rounded-xl py-12 text-center ${
            immersive ? "bg-white/[0.04]" : "bg-[#181818]"
          }`}
        >
          <Loader2 className="h-6 w-6 animate-spin text-[#1DB954]" />
          <p className="mt-3 text-xs font-medium text-neutral-300">
            Mencari lirik sinkron (LRC) untuk {track.title}...
          </p>
        </div>
      ) : parsed.isSynced ? (
        /* Apple Music Style Live Synced Lyrics */
        <div
          ref={containerRef}
          onWheel={() => setAutoFollow(false)}
          onTouchStart={() => setAutoFollow(false)}
          style={
            immersive
              ? {
                  WebkitMaskImage:
                    "linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)",
                  maskImage:
                    "linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)",
                }
              : undefined
          }
          className={`aura-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden ${
            immersive
              ? "rounded-2xl bg-transparent px-1 sm:px-4 py-20 lg:py-28 space-y-4 sm:space-y-5"
              : "rounded-xl bg-[#181818]/90 px-4 py-8 space-y-3"
          }`}
        >
          {displayItems.map((item, idx) => {
            const isActive = idx === activeDisplayIndex;
            const visualStyle = getLineVisualStyle(idx, activeDisplayIndex);

            if (item.kind === "instrumental") {
              return (
                <button
                  key={`inst_${idx}_${item.time}`}
                  ref={isActive ? activeLineRef : undefined}
                  type="button"
                  style={visualStyle}
                  onClick={() => {
                    setAutoFollow(true);
                    onSeek?.(item.time);
                  }}
                  aria-label="Jeda instrumental"
                  className="spitifi-lyric-line flex w-full items-center justify-start gap-2.5 rounded-lg px-2 py-2.5 origin-left hover:!opacity-90 hover:!blur-none"
                >
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.09] px-3.5 py-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full transition-colors ${
                        isActive && isPlaying ? "aura-dot-1 bg-white" : "bg-white/60"
                      }`}
                    />
                    <span
                      className={`h-2.5 w-2.5 rounded-full transition-colors ${
                        isActive && isPlaying ? "aura-dot-2 bg-white" : "bg-white/60"
                      }`}
                    />
                    <span
                      className={`h-2.5 w-2.5 rounded-full transition-colors ${
                        isActive && isPlaying ? "aura-dot-3 bg-white" : "bg-white/60"
                      }`}
                    />
                  </span>
                </button>
              );
            }

            return (
              <button
                key={`sync_${idx}_${item.time}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                style={visualStyle}
                onClick={() => {
                  setAutoFollow(true);
                  onSeek?.(item.time);
                }}
                className={`spitifi-lyric-line group flex w-full items-start justify-between gap-3 rounded-xl px-2 py-1.5 text-left origin-left hover:!opacity-95 hover:!blur-none ${
                  isActive ? "text-white" : "text-white/80 hover:text-white"
                }`}
              >
                <span
                  className={`tracking-tight transition-colors duration-300 ${
                    immersive
                      ? isActive
                        ? "text-xl sm:text-2xl lg:text-[28px] leading-[1.26] font-extrabold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.22)]"
                        : "text-lg sm:text-xl lg:text-[23px] leading-[1.32] font-bold"
                      : isActive
                      ? "text-lg sm:text-xl leading-snug font-extrabold text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.22)]"
                      : "text-base sm:text-[17px] leading-snug font-bold"
                  }`}
                >
                  {item.text}
                </span>
                {!immersive && (
                  <span
                    className={`font-mono-tabular mt-1 text-[10px] shrink-0 transition-opacity ${
                      isActive
                        ? "text-[#1ED760] opacity-100"
                        : "text-neutral-500 opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    {formatLyricBadgeTime(item.time)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : parsed.plainLines.length > 0 ? (
        <div
          ref={containerRef}
          onWheel={() => setAutoFollow(false)}
          onTouchStart={() => setAutoFollow(false)}
          style={
            immersive
              ? {
                  WebkitMaskImage:
                    "linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)",
                  maskImage:
                    "linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)",
                }
              : undefined
          }
          className={`aura-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden ${
            immersive
              ? "rounded-2xl bg-transparent px-1 sm:px-4 py-16 lg:py-24 space-y-3.5"
              : "rounded-xl bg-[#181818]/90 px-4 py-6 space-y-2.5"
          }`}
        >
          {parsed.plainLines.map((line, idx) => {
            const isActive = idx === estimatedPlainIndex;
            const visualStyle = getLineVisualStyle(idx, estimatedPlainIndex);
            return (
              <div
                key={`plain_${idx}`}
                ref={isActive ? (activeLineRef as unknown as React.RefObject<HTMLDivElement>) : undefined}
                style={visualStyle}
                className={`spitifi-lyric-line rounded-xl px-2 py-1 origin-left hover:!opacity-95 hover:!blur-none ${
                  immersive
                    ? isActive
                      ? "text-xl sm:text-2xl lg:text-[26px] leading-[1.3] font-extrabold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.2)]"
                      : "text-lg sm:text-xl lg:text-[22px] leading-[1.35] font-bold text-white/80"
                    : isActive
                    ? "text-lg font-extrabold text-white"
                    : "text-base font-bold text-white/80"
                }`}
              >
                {line}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={`rounded-xl border border-dashed border-white/15 p-6 text-center space-y-3 ${
            immersive ? "bg-white/[0.04]" : "bg-[#181818]"
          }`}
        >
          <div>
            <p className="text-sm font-semibold text-neutral-200">
              Lirik belum tersedia untuk lagu ini.
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              Tempel lirik LRC atau teks biasa untuk menyimpannya secara offline di perangkatmu.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            {navigator.onLine && (
              <button
                type="button"
                onClick={() => void handleRefreshOnline()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition"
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

      {isPlaying && parsed.isSynced && activeDisplayIndex >= 0 && !isEditing && !isTapSyncing && (
        <div className="flex shrink-0 items-center justify-between text-[10px] text-neutral-400 px-1">
          <span>Apple Music Live Sync</span>
          <span className="font-mono-tabular">
            {activeDisplayIndex + 1} / {displayItems.length}
          </span>
        </div>
      )}
    </div>
  );
};
