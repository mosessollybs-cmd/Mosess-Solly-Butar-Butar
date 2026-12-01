import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  FileText,
  Loader2,
  RefreshCw,
} from "lucide-react";
import type { Track } from "../types/music";
import { getLyrics, saveLyrics } from "../services/db";
import {
  buildLyricDisplayItems,
  formatLyricBadgeTime,
  parseLyrics,
} from "../services/lrcParser";

interface LyricsPanelProps {
  track: Track | null;
  subscribeTime: (cb: (time: number, dur: number) => void) => () => void;
  duration: number;
  isPlaying: boolean;
  onSeek?: (seconds: number) => void;
  immersive?: boolean;
  textSize?: "normal" | "large";
}

export function cleanLyricTitle(t: string): string {
  return t
    .replace(
      /\s*[\(\[]\s*(?:official(?:\s*music)?(?:\s*video|\s*audio|\s*lyric(?:s)?)?|lyric(?:s)?(?:\s*video)?|audio|video|hd|hq|4k|explicit|clean|album\s*version|radio\s*edit|remaster(?:ed)?(?:\s*\d{4})?|(?:feat|ft)\.?\s*[^)\]]*)[\)\]]/gi,
      " "
    )
    .replace(/\s+(?:feat|ft)\.?\s+[^-–]+$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 120);
}

export function cleanLyricArtist(a: string): string {
  return a
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/\s*(?:official|vevo)$/i, "")
    .replace(/\s*\([^)]*\)/g, "")
    .split(/\s*(?:,|&|feat\.?|ft\.?)\s*/i)[0]
    .trim()
    .slice(0, 100);
}

interface LrcSearchRow {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export async function fetchLyricsWithVercelFallback(
  targetTrack: Track,
  signal?: AbortSignal,
  liveDurationSec?: number
): Promise<string | null> {
  if (!navigator.onLine || !targetTrack.title) return null;

  const effectiveDuration =
    liveDurationSec && liveDurationSec >= 30
      ? Math.round(liveDurationSec)
      : targetTrack.duration >= 30
      ? Math.round(targetTrack.duration)
      : 0;

  // 1. Try local/Express backend route first when available (already enforces strict ±3s matching)
  try {
    const params = new URLSearchParams({
      title: targetTrack.title,
      artist: targetTrack.artist || "",
    });
    if (effectiveDuration > 0) {
      params.set("duration", String(effectiveDuration));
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

  // 2. Direct client-side LRCLIB API with strict Title + Original Artist + ±3s duration match
  const rawTitle = targetTrack.title;
  const rawArtist = targetTrack.artist || "";
  const cleanTitle = cleanLyricTitle(rawTitle) || rawTitle.trim();
  const cleanArtist = cleanLyricArtist(rawArtist);

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !["the", "and", "feat", "with"].includes(w));

  const isStrictLyricMatch = (item: LrcSearchRow): boolean => {
    if (!item.syncedLyrics && !item.plainLyrics) return false;
    const candTitle = cleanLyricTitle(item.trackName || "");
    const candArtist = item.artistName || "";

    const nTargetTitle = norm(cleanTitle);
    const nCandTitle = norm(candTitle);
    if (!nTargetTitle || !nCandTitle) return false;

    const titleMatches =
      nTargetTitle === nCandTitle ||
      (nCandTitle.length >= 4 && nTargetTitle.includes(nCandTitle)) ||
      (nTargetTitle.length >= 4 && nCandTitle.includes(nTargetTitle));
    if (!titleMatches) {
      const tokT = tokenize(cleanTitle);
      const tokC = new Set(tokenize(candTitle));
      const overlap = tokT.filter((x) => tokC.has(x)).length;
      if (tokT.length === 0 || overlap / Math.max(tokT.length, tokC.size) < 0.75) {
        return false;
      }
    }

    // Reject live/remix/acoustic/instrumental/karaoke/sped-up/slowed unless target title asks for it
    const lowTarget = rawTitle.toLowerCase();
    const lowCand = (item.trackName || "").toLowerCase();
    for (const mod of [
      "live",
      "remix",
      "acoustic",
      "instrumental",
      "karaoke",
      "sped up",
      "slowed",
    ]) {
      if (lowCand.includes(mod) && !lowTarget.includes(mod)) return false;
    }

    if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
      const nTargetArtist = norm(cleanArtist);
      const nCandArtist = norm(candArtist);
      const nRawArtist = norm(rawArtist);
      const artistOk =
        nCandArtist.includes(nTargetArtist) ||
        nTargetArtist.includes(nCandArtist) ||
        (nRawArtist.length >= 3 &&
          (nCandArtist.includes(nRawArtist) || nRawArtist.includes(nCandArtist))) ||
        tokenize(rawArtist).some((tok) => tokenize(candArtist).includes(tok));
      if (!artistOk) return false;
    }

    // Strict ±3 second tolerance when both durations are known
    if (effectiveDuration >= 30 && typeof item.duration === "number" && item.duration > 0) {
      if (Math.abs(item.duration - effectiveDuration) > 3) return false;
    }

    return true;
  };

  if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
    try {
      const getParams = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (effectiveDuration >= 30 && effectiveDuration < 1200) {
        getParams.set("duration", String(effectiveDuration));
      }
      const directGet = await fetch(`https://lrclib.net/api/get?${getParams.toString()}`, {
        signal,
      });
      if (directGet.ok) {
        const item = (await directGet.json()) as LrcSearchRow;
        if (isStrictLyricMatch(item)) {
          return item.syncedLyrics || item.plainLyrics || null;
        }
      }
    } catch {
      if (signal?.aborted) return null;
    }
  }

  try {
    const searchParams = new URLSearchParams({ track_name: cleanTitle });
    if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
      searchParams.set("artist_name", cleanArtist);
    }
    const searchResp = await fetch(
      `https://lrclib.net/api/search?${searchParams.toString()}`,
      { signal }
    );
    if (!searchResp.ok) return null;
    const rows = (await searchResp.json()) as LrcSearchRow[];
    const strictSynced = rows.find((r) => Boolean(r.syncedLyrics) && isStrictLyricMatch(r));
    const strictPlain = rows.find((r) => Boolean(r.plainLyrics) && isStrictLyricMatch(r));
    const best = strictSynced || strictPlain;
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
  textSize = "normal",
}) => {
  const [activeLineIdx, setActiveLineIdx] = useState(-1);
  const [liveDuration, setLiveDuration] = useState(duration);
  const [lyrics, setLyrics] = useState("");
  const [isFetchingOnline, setIsFetchingOnline] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);
  const currentTimeRef = useRef(0);
  const activeLineIdxRef = useRef(-1);
  const liveDurationRef = useRef(duration);
  liveDurationRef.current = liveDuration;

  useEffect(() => {
    setLiveDuration(duration);
  }, [duration]);

  useEffect(() => {
    if (!track) {
      setLyrics("");
      setActiveLineIdx(-1);
      activeLineIdxRef.current = -1;
      lastTrackIdRef.current = null;
      return;
    }

    lastTrackIdRef.current = track.id;
    setAutoFollow(true);
    setActiveLineIdx(-1);
    activeLineIdxRef.current = -1;

    let mounted = true;
    const controller = new AbortController();

    const lyricCacheKey = `v2_${track.id}`;

    void getLyrics(lyricCacheKey).then(async (stored) => {
      if (!mounted) return;
      const initial = stored || track.lyrics || "";
      if (initial) {
        setLyrics(initial);
        return;
      }

      setLyrics("");
      if (navigator.onLine) {
        setIsFetchingOnline(true);
        const fetched = await fetchLyricsWithVercelFallback(
          track,
          controller.signal,
          liveDurationRef.current
        );
        if (mounted && lastTrackIdRef.current === track.id) {
          setIsFetchingOnline(false);
          if (fetched) {
            setLyrics(fetched);
            void saveLyrics(lyricCacheKey, fetched);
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
  const trackDurationRef = useRef(track?.duration || 0);
  trackDurationRef.current = track?.duration || 0;

  const computeActiveIdx = (t: number, d: number): number => {
    const p = parsedRef.current;
    const items = displayItemsRef.current;
    if (p.isSynced && items.length > 0) {
      const target = t + 0.02;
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
    if (!p.isSynced && p.plainLines.length > 0) {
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
  }, [parsed, displayItems]);

  const activeDisplayIndex = parsed.isSynced ? activeLineIdx : -1;
  const estimatedPlainIndex = !parsed.isSynced ? activeLineIdx : -1;
  const effectiveActiveIndex = activeLineIdx;

  useEffect(() => {
    if (!autoFollow || effectiveActiveIndex < 0) return;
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
  }, [effectiveActiveIndex, autoFollow]);

  const handleRefreshOnline = async () => {
    if (!track || isFetchingOnline || !navigator.onLine) return;
    setIsFetchingOnline(true);
    const fetched = await fetchLyricsWithVercelFallback(
      track,
      undefined,
      liveDurationRef.current
    );
    setIsFetchingOnline(false);
    if (fetched) {
      setLyrics(fetched);
      await saveLyrics(`v2_${track.id}`, fetched);
    }
  };

  if (!track) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <FileText className="h-8 w-8 text-neutral-600" />
        <p className="mt-3 text-sm font-semibold text-neutral-300">Belum ada lagu diputar</p>
        <p className="mt-1 text-xs text-neutral-500">
          Pilih lagu untuk melihat lirik sinkron otomatis.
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
        filter: "blur(1.4px)",
        transform: "translate3d(0, 0, 0) scale(0.99)",
      };
    }
    return {
      opacity: immersive ? 0.2 : 0.25,
      filter: immersive ? "blur(2.2px)" : "blur(1.8px)",
      transform: "translate3d(0, 0, 0) scale(0.985)",
    };
  };

  const isLargeText = textSize === "large";

  return (
    <div className="flex h-full min-h-0 flex-col space-y-2">
      {/* Ultra-Clean Read-Only Header (No Live Sync Pill, No Edit Button) */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <h3
            className={`truncate font-bold ${
              immersive
                ? "text-xs uppercase tracking-[0.14em] text-white/75"
                : "text-sm text-white"
            }`}
          >
            {immersive ? "Lirik" : track.title}
          </h3>
          {!immersive && <p className="truncate text-xs text-[#A1A1AA]">{track.artist}</p>}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
              className="inline-flex items-center gap-1 rounded-full bg-[#FF6B35] px-2.5 py-1 text-[10px] font-bold text-white"
            >
              <Crosshair className="h-3 w-3" />
              <span>Ikuti</span>
            </button>
          )}

          {navigator.onLine && (
            <button
              type="button"
              disabled={isFetchingOnline}
              onClick={() => void handleRefreshOnline()}
              title="Muat ulang lirik sinkron"
              aria-label="Muat ulang lirik sinkron"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/80 hover:bg-white/15 hover:text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetchingOnline ? "animate-spin text-[#FF6B35]" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {isFetchingOnline ? (
        <div
          className={`flex flex-1 flex-col items-center justify-center rounded-2xl py-12 text-center ${
            immersive ? "bg-white/[0.04]" : "bg-[#18181C]"
          }`}
        >
          <Loader2 className="h-6 w-6 animate-spin text-[#FF6B35]" />
          <p className="mt-3 text-xs font-medium text-neutral-300">
            Mencari lirik sinkron untuk {track.title}...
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
              : "rounded-xl bg-[#18181C]/90 px-4 py-8 space-y-3"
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
                  className="sonus-lyric-line flex w-full items-center justify-start gap-2.5 rounded-lg px-2 py-2.5 origin-left hover:!opacity-90 hover:!blur-none"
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
                className={`sonus-lyric-line group flex w-full items-start justify-between gap-3 rounded-xl px-2 py-1.5 text-left origin-left hover:!opacity-95 hover:!blur-none ${
                  isActive ? "text-white" : "text-white/80 hover:text-white"
                }`}
              >
                <span
                  className={`tracking-tight transition-colors duration-300 ${
                    immersive
                      ? isActive
                        ? isLargeText
                          ? "text-2xl sm:text-3xl lg:text-[32px] leading-[1.24] font-extrabold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.22)]"
                          : "text-xl sm:text-2xl lg:text-[28px] leading-[1.26] font-extrabold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.22)]"
                        : isLargeText
                        ? "text-xl sm:text-2xl lg:text-[26px] leading-[1.3] font-bold"
                        : "text-lg sm:text-xl lg:text-[23px] leading-[1.32] font-bold"
                      : isActive
                      ? isLargeText
                        ? "text-xl sm:text-2xl leading-snug font-extrabold text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.22)]"
                        : "text-lg sm:text-xl leading-snug font-extrabold text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.22)]"
                      : isLargeText
                      ? "text-lg sm:text-xl leading-snug font-bold"
                      : "text-base sm:text-[17px] leading-snug font-bold"
                  }`}
                >
                  {item.text}
                </span>
                {!immersive && (
                  <span
                    className={`tabular-nums mt-1 text-[10px] shrink-0 transition-opacity ${
                      isActive
                        ? "text-[#FF6B35] opacity-100"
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
              : "rounded-xl bg-[#18181C]/90 px-4 py-6 space-y-2.5"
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
                className={`sonus-lyric-line rounded-xl px-2 py-1 origin-left hover:!opacity-95 hover:!blur-none ${
                  immersive
                    ? isActive
                      ? isLargeText
                        ? "text-2xl sm:text-3xl lg:text-[30px] leading-[1.26] font-extrabold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.2)]"
                        : "text-xl sm:text-2xl lg:text-[26px] leading-[1.3] font-extrabold text-white drop-shadow-[0_2px_18px_rgba(255,255,255,0.2)]"
                      : isLargeText
                      ? "text-xl sm:text-2xl lg:text-[25px] leading-[1.32] font-bold text-white/80"
                      : "text-lg sm:text-xl lg:text-[22px] leading-[1.35] font-bold text-white/80"
                    : isActive
                    ? isLargeText
                      ? "text-xl font-extrabold text-white"
                      : "text-lg font-extrabold text-white"
                    : isLargeText
                    ? "text-lg font-bold text-white/80"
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
          className={`flex flex-1 flex-col items-center justify-center rounded-2xl border border-white/10 p-6 text-center space-y-3 ${
            immersive ? "bg-white/[0.04]" : "bg-[#18181C]"
          }`}
        >
          <div>
            <p className="text-sm font-semibold text-neutral-200">
              Lirik belum tersedia untuk lagu ini.
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Lirik sinkron otomatis akan muncul saat tersedia dari katalog LRCLIB.
            </p>
          </div>
          {navigator.onLine && (
            <button
              type="button"
              onClick={() => void handleRefreshOnline()}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Muat Ulang Lirik</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
