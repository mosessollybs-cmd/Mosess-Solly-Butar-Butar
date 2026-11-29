import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AudioSettings,
  EQBands,
  EQPresetName,
  RepeatMode,
  Track,
} from "../types/music";
import {
  DEFAULT_SETTINGS,
  getAudioSettings,
  getLocalTrackBlob,
  saveAudioSettings,
} from "../services/db";
import { extractDominantColor } from "../services/colorExtractor";

export const EQ_PRESETS: Record<Exclude<EQPresetName, "Custom">, EQBands> = {
  Flat: [0, 0, 0, 0, 0],
  "Bass Boost": [6.5, 4.0, 0, 1.0, 2.0],
  "Vocal Clear": [-2.0, 1.0, 4.5, 5.0, 2.0],
  "Night Calm": [-3.0, -1.0, 1.5, -1.5, -4.0],
};

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function useAuraPlayer(
  profileId?: string,
  onTrackStarted?: (track: Track) => void
) {
  const [settings, setSettings] = useState<AudioSettings>(DEFAULT_SETTINGS);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [ambientColor, setAmbientColor] = useState<string>("#1E3A2F");
  const [sleepRemaining, setSleepRemaining] = useState<number | null>(null);
  const [sleepTotalMinutes, setSleepTotalMinutes] = useState<number | null>(null);
  const [isUsingIframe, setIsUsingIframe] = useState(false);

  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const timeSubscribersRef = useRef<Set<(time: number, dur: number) => void>>(new Set());

  const notifyTimeSubscribers = useCallback((time: number, dur?: number) => {
    currentTimeRef.current = time;
    if (typeof dur === "number" && Number.isFinite(dur) && dur > 0) {
      durationRef.current = dur;
    }
    const activeDur = durationRef.current;
    timeSubscribersRef.current.forEach((cb) => cb(time, activeDur));
  }, []);

  const subscribeTime = useCallback((cb: (time: number, dur: number) => void) => {
    timeSubscribersRef.current.add(cb);
    cb(currentTimeRef.current, durationRef.current);
    return () => {
      timeSubscribersRef.current.delete(cb);
    };
  }, []);

  const getPlaybackTime = useCallback(() => currentTimeRef.current, []);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const currentObjectUrlRef = useRef<string | null>(null);
  const webAudioBrokenForCurrentTrackRef = useRef<boolean>(false);

  const activeEngineRef = useRef<"audio" | "youtube-iframe">("audio");
  const triedVideoIdsRef = useRef<Map<string, Set<string>>>(new Map());
  const resolvedCacheRef = useRef<
    Map<string, { youtubeId: string; streamUrl?: string; duration?: number }>
  >(new Map());
  const prefetchingKeysRef = useRef<Set<string>>(new Set());
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const playbackSessionRef = useRef<number>(0);

  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const pendingYtIdRef = useRef<string | null>(null);
  const silentFallbackHandlerRef = useRef<() => void>(() => {});
  const onTrackStartedRef = useRef(onTrackStarted);
  onTrackStartedRef.current = onTrackStarted;

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const profileIdRef = useRef(profileId);
  profileIdRef.current = profileId;

  const currentTrack = queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;

  useEffect(() => {
    void getAudioSettings(profileId).then((loaded) => {
      setSettings(loaded);
    });
  }, [profileId]);

  const persistSettings = useCallback((next: AudioSettings) => {
    setSettings(next);
    void saveAudioSettings(next, profileIdRef.current);
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audio.crossOrigin = "anonymous";
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (currentObjectUrlRef.current) {
        URL.revokeObjectURL(currentObjectUrlRef.current);
        currentObjectUrlRef.current = null;
      }
    };
  }, []);

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaElementSource(audio);
      sourceNodeRef.current = source;

      const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.frequency.value = freq;
        if (idx === 0) filter.type = "lowshelf";
        else if (idx === EQ_FREQUENCIES.length - 1) filter.type = "highshelf";
        else {
          filter.type = "peaking";
          filter.Q.value = 1.1;
        }
        filter.gain.value = settingsRef.current.eqBands[idx] || 0;
        return filter;
      });
      eqFiltersRef.current = filters;

      const bassBoost = ctx.createBiquadFilter();
      bassBoost.type = "lowshelf";
      bassBoost.frequency.value = 85;
      bassBoost.gain.value = settingsRef.current.bassBoost ? 7.5 : 0;
      bassFilterRef.current = bassBoost;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.75;
      analyserRef.current = analyser;

      const gain = ctx.createGain();
      gain.gain.value = settingsRef.current.volume;
      gainNodeRef.current = gain;

      let prev: AudioNode = source;
      for (const f of filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(bassBoost);
      bassBoost.connect(analyser);
      analyser.connect(gain);
      gain.connect(ctx.destination);
    }

    if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const syncDSPToSettings = useCallback((next: AudioSettings) => {
    const ctx = audioCtxRef.current;
    const now = ctx ? ctx.currentTime : 0;
    eqFiltersRef.current.forEach((filter, idx) => {
      const target = next.eqBands[idx] ?? 0;
      if (ctx && typeof filter.gain.setTargetAtTime === "function") {
        filter.gain.setTargetAtTime(target, now, 0.012);
      } else {
        filter.gain.value = target;
      }
    });
    if (bassFilterRef.current) {
      const bassGain = next.bassBoost ? 7.5 : 0;
      if (ctx && typeof bassFilterRef.current.gain.setTargetAtTime === "function") {
        bassFilterRef.current.gain.setTargetAtTime(bassGain, now, 0.012);
      } else {
        bassFilterRef.current.gain.value = bassGain;
      }
    }
    if (gainNodeRef.current) {
      if (ctx && typeof gainNodeRef.current.gain.setTargetAtTime === "function") {
        gainNodeRef.current.gain.setTargetAtTime(next.volume, now, 0.012);
      } else {
        gainNodeRef.current.gain.value = next.volume;
      }
    }
  }, []);

  useEffect(() => {
    syncDSPToSettings(settings);
    if (audioRef.current) {
      // Audio element stays at full gain because Web Audio GainNode controls output volume
      audioRef.current.volume = sourceNodeRef.current ? 1 : settings.volume;
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(settings.volume * 100));
      } catch {
        // ignore if player not ready
      }
    }
  }, [settings, syncDSPToSettings]);

  useEffect(() => {
    if (!currentTrack) {
      setAmbientColor("#1E3A2F");
      return;
    }
    if (currentTrack.dominantColor) {
      setAmbientColor(currentTrack.dominantColor);
      return;
    }
    if (currentTrack.coverUrl) {
      void extractDominantColor(currentTrack.coverUrl).then((hex) => {
        setAmbientColor(hex);
      });
    } else {
      setAmbientColor("#1E3A2F");
    }
  }, [currentTrack]);

  const ensureYouTubePlayer = useCallback((videoIdToPlay: string) => {
    pendingYtIdRef.current = videoIdToPlay;
    activeEngineRef.current = "youtube-iframe";
    setIsUsingIframe(true);

    const createPlayer = () => {
      if (!ytContainerRef.current || !window.YT?.Player) return;
      if (ytPlayerRef.current) {
        if (ytReadyRef.current && pendingYtIdRef.current) {
          ytPlayerRef.current.loadVideoById(pendingYtIdRef.current);
          ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
          pendingYtIdRef.current = null;
        }
        return;
      }

      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        height: "180",
        width: "320",
        videoId: videoIdToPlay,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: (event) => {
            ytReadyRef.current = true;
            event.target.setVolume(Math.round(settingsRef.current.volume * 100));
            if (pendingYtIdRef.current) {
              event.target.loadVideoById(pendingYtIdRef.current);
              pendingYtIdRef.current = null;
            }
            setIsLoadingTrack(false);
          },
          onStateChange: (event) => {
            if (activeEngineRef.current !== "youtube-iframe") return;
            const state = event.data;
            const YTState = window.YT?.PlayerState;
            if (!YTState) return;
            if (state === YTState.PLAYING) {
              setIsPlaying(true);
              setIsLoadingTrack(false);
              setPlaybackError(null);
              const dur = event.target.getDuration();
              if (dur > 0) {
                durationRef.current = dur;
                setDuration(dur);
                notifyTimeSubscribers(event.target.getCurrentTime() || 0, dur);
              }
            } else if (state === YTState.PAUSED) {
              setIsPlaying(false);
            } else if (state === YTState.BUFFERING) {
              setIsLoadingTrack(true);
            } else if (state === YTState.ENDED) {
              window.dispatchEvent(new CustomEvent("aura-track-ended"));
            }
          },
          onError: () => {
            if (activeEngineRef.current !== "youtube-iframe") return;
            // Silently trigger smart alternative video search for the same title & artist
            silentFallbackHandlerRef.current();
          },
        },
      });
    };

    if (window.YT?.Player) {
      createPlayer();
      return;
    }

    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existingScript) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      createPlayer();
    };
  }, []);

  const prefetchTrack = useCallback(async (track: Track | undefined) => {
    if (!track || track.sourceType !== "youtube" || !navigator.onLine) return;
    const cacheKey = track.id;
    if (resolvedCacheRef.current.has(cacheKey) || prefetchingKeysRef.current.has(cacheKey)) {
      return;
    }
    prefetchingKeysRef.current.add(cacheKey);
    try {
      const url = track.youtubeId
        ? `/api/online/resolve-track?videoId=${encodeURIComponent(track.youtubeId)}`
        : `/api/online/resolve-track?q=${encodeURIComponent(
            track.searchQuery || `${track.title} ${track.artist}`
          )}`;
      const resp = await fetch(url);
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        found?: boolean;
        youtubeId?: string;
        hasAudioStream?: boolean;
        streamUrl?: string;
        duration?: number;
      };
      if (data.found && data.youtubeId) {
        resolvedCacheRef.current.set(cacheKey, {
          youtubeId: data.youtubeId,
          streamUrl: data.hasAudioStream ? data.streamUrl : undefined,
          duration: data.duration || track.duration,
        });
      }
    } catch {
      // silent prefetch miss
    } finally {
      prefetchingKeysRef.current.delete(cacheKey);
    }
  }, []);

  const loadAndPlayIndex = useCallback(
    async (idx: number, activeQueue?: Track[]) => {
      const list = activeQueue ?? queueRef.current;
      let track = list[idx];
      if (!track) return;

      // Unlock Web Audio synchronously inside user gesture
      ensureAudioGraph();

      const session = ++playbackSessionRef.current;
      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
      }
      const abortCtrl = new AbortController();
      activeFetchAbortRef.current = abortCtrl;

      setPlaybackError(null);
      setIsLoadingTrack(true);
      durationRef.current = track.duration || 0;
      notifyTimeSubscribers(0, track.duration || 0);
      setDuration(track.duration || 0);
      setQueueIndex(idx);
      onTrackStartedRef.current?.(track);

      // Immediately stop previous audio/iframe for crisp 0ms transition
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        if (currentObjectUrlRef.current) {
          audio.removeAttribute("src");
          audio.load();
          URL.revokeObjectURL(currentObjectUrlRef.current);
          currentObjectUrlRef.current = null;
        }
      }
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }

      // Immediately background-prefetch upcoming songs so Next/Auto-Advance has 0ms delay
      void prefetchTrack(list[idx + 1]);
      void prefetchTrack(list[idx + 2]);

      let resolvedStreamUrl = track.streamUrl || "";
      let useYouTubeIframe = false;

      if (track.sourceType === "youtube") {
        if (!navigator.onLine) {
          setIsLoadingTrack(false);
          setIsPlaying(false);
          setPlaybackError("Lagu online membutuhkan koneksi internet.");
          return;
        }

        const cachedResolution = resolvedCacheRef.current.get(track.id);
        if (cachedResolution) {
          track = {
            ...track,
            youtubeId: cachedResolution.youtubeId,
            externalId: cachedResolution.youtubeId,
            duration: track.duration || cachedResolution.duration || 0,
          };
          if (cachedResolution.streamUrl) {
            resolvedStreamUrl = cachedResolution.streamUrl;
          } else {
            useYouTubeIframe = true;
          }
        } else if (!resolvedStreamUrl) {
          // Single-hop fast resolver (search Official Audio + check stream in 1 request)
          try {
            const url = track.youtubeId
              ? `/api/online/resolve-track?videoId=${encodeURIComponent(track.youtubeId)}`
              : `/api/online/resolve-track?q=${encodeURIComponent(
                  track.searchQuery || `${track.title} ${track.artist}`
                )}`;
            const resp = await fetch(url, { signal: abortCtrl.signal });
            if (session !== playbackSessionRef.current) return;
            if (resp.ok) {
              const data = (await resp.json()) as {
                found?: boolean;
                youtubeId?: string;
                track?: Track;
                hasAudioStream?: boolean;
                streamUrl?: string;
                duration?: number;
              };
              if (data.found && data.youtubeId) {
                track = {
                  ...track,
                  youtubeId: data.youtubeId,
                  externalId: data.youtubeId,
                  duration: track.duration || data.duration || data.track?.duration || 0,
                  coverUrl: track.coverUrl || data.track?.coverUrl || "",
                  format: data.track?.format || track.format,
                };
                resolvedCacheRef.current.set(track.id, {
                  youtubeId: data.youtubeId,
                  streamUrl: data.hasAudioStream ? data.streamUrl : undefined,
                  duration: track.duration,
                });
                const updatedList = [...list];
                updatedList[idx] = track;
                setQueue(updatedList);
                queueRef.current = updatedList;
                if (track.duration > 0) setDuration(track.duration);

                if (data.hasAudioStream && data.streamUrl) {
                  resolvedStreamUrl = data.streamUrl;
                } else {
                  useYouTubeIframe = true;
                }
              }
            }
          } catch {
            if (abortCtrl.signal.aborted || session !== playbackSessionRef.current) return;
            if (track.youtubeId) useYouTubeIframe = true;
          }
        }

        if (track.youtubeId) {
          const songKey = `${track.title.toLowerCase()}__${track.artist.toLowerCase()}`;
          const triedSet = triedVideoIdsRef.current.get(songKey) ?? new Set<string>();
          triedSet.add(track.youtubeId);
          triedVideoIdsRef.current.set(songKey, triedSet);
        }
      }

      if (session !== playbackSessionRef.current) return;

      if (useYouTubeIframe && track.youtubeId) {
        ensureYouTubePlayer(track.youtubeId);
        return;
      }

      if (!audio) return;

      activeEngineRef.current = "audio";
      setIsUsingIframe(false);

      try {
        if (currentObjectUrlRef.current) {
          URL.revokeObjectURL(currentObjectUrlRef.current);
          currentObjectUrlRef.current = null;
        }

        let src = "";
        if (track.sourceType === "local") {
          const blob = await getLocalTrackBlob(track.id);
          if (session !== playbackSessionRef.current) return;
          if (!blob) {
            setPlaybackError("File audio tidak ditemukan di penyimpanan lokal.");
            setIsLoadingTrack(false);
            return;
          }
          src = URL.createObjectURL(blob);
          currentObjectUrlRef.current = src;
          audio.crossOrigin = "anonymous";
          webAudioBrokenForCurrentTrackRef.current = false;
        } else if (resolvedStreamUrl) {
          src = resolvedStreamUrl;
          audio.crossOrigin = "anonymous";
          webAudioBrokenForCurrentTrackRef.current = false;
        } else if (track.sourceType === "youtube") {
          silentFallbackHandlerRef.current();
          return;
        } else {
          setPlaybackError("Sumber audio tidak tersedia.");
          setIsLoadingTrack(false);
          return;
        }

        ensureAudioGraph();
        if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
          await audioCtxRef.current.resume().catch(() => {});
        }
        syncDSPToSettings(settingsRef.current);
        audio.src = src;
        audio.load();
        await audio.play();
        if (session !== playbackSessionRef.current) return;
        setIsPlaying(true);
        setIsLoadingTrack(false);
      } catch {
        if (session !== playbackSessionRef.current) return;
        if (track.sourceType === "youtube" && track.youtubeId) {
          ensureYouTubePlayer(track.youtubeId);
          return;
        }
        setIsLoadingTrack(false);
        setIsPlaying(false);
        if (queueRef.current.length > 1) {
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent("aura-track-ended"));
          }, 350);
        } else {
          setPlaybackError("Gagal memutar audio. Periksa file atau koneksi internet.");
        }
      }
    },
    [ensureAudioGraph, ensureYouTubePlayer, notifyTimeSubscribers, prefetchTrack, syncDSPToSettings]
  );

  // Silent Smart Fallback: automatically look for alternative Topic/Official Audio videoId of the same title & artist
  useEffect(() => {
    silentFallbackHandlerRef.current = () => {
      const idx = queueIndexRef.current;
      const track = queueRef.current[idx];
      if (!track || track.sourceType !== "youtube") {
        setIsLoadingTrack(false);
        setIsPlaying(false);
        return;
      }

      const songKey = `${track.title.toLowerCase()}__${track.artist.toLowerCase()}`;
      const triedSet = triedVideoIdsRef.current.get(songKey) ?? new Set<string>();
      if (track.youtubeId) triedSet.add(track.youtubeId);
      triedVideoIdsRef.current.set(songKey, triedSet);

      if (triedSet.size >= 4 || !navigator.onLine) {
        setIsLoadingTrack(false);
        setIsPlaying(false);
        if (queueRef.current.length > 1) {
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent("aura-track-ended"));
          }, 300);
        }
        return;
      }

      setIsLoadingTrack(true);
      setPlaybackError(null);
      const excludeParam = Array.from(triedSet).join(",");
      void fetch(
        `/api/online/youtube-fallback?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(
          track.artist
        )}&exclude=${encodeURIComponent(excludeParam)}`
      )
        .then(async (r) => {
          if (!r.ok) return { alternatives: [] };
          return (await r.json()) as { alternatives?: Track[] };
        })
        .then((data) => {
          const nextCandidate = (data.alternatives || []).find(
            (c) => c.youtubeId && !triedSet.has(c.youtubeId)
          );
          if (nextCandidate?.youtubeId) {
            triedSet.add(nextCandidate.youtubeId);
            const updatedTrack: Track = {
              ...track,
              youtubeId: nextCandidate.youtubeId,
              externalId: nextCandidate.youtubeId,
              format: nextCandidate.format || track.format,
            };
            const nextQueue = [...queueRef.current];
            nextQueue[idx] = updatedTrack;
            setQueue(nextQueue);
            queueRef.current = nextQueue;
            void loadAndPlayIndex(idx, nextQueue);
          } else if (queueRef.current.length > 1) {
            setIsLoadingTrack(false);
            window.dispatchEvent(new CustomEvent("aura-track-ended"));
          } else {
            setIsLoadingTrack(false);
            setIsPlaying(false);
          }
        })
        .catch(() => {
          setIsLoadingTrack(false);
          setIsPlaying(false);
          if (queueRef.current.length > 1) {
            window.dispatchEvent(new CustomEvent("aura-track-ended"));
          }
        });
    };
  }, [loadAndPlayIndex]);

  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[]) => {
      if (newQueue && newQueue.length > 0) {
        const idx = newQueue.findIndex((t) => t.id === track.id);
        const finalQueue = idx >= 0 ? newQueue : [track, ...newQueue];
        const finalIdx = idx >= 0 ? idx : 0;
        setQueue(finalQueue);
        queueRef.current = finalQueue;
        await loadAndPlayIndex(finalIdx, finalQueue);
        return;
      }

      const existingIdx = queueRef.current.findIndex((t) => t.id === track.id);
      if (existingIdx >= 0) {
        await loadAndPlayIndex(existingIdx, queueRef.current);
      } else {
        const nextQueue = [...queueRef.current, track];
        setQueue(nextQueue);
        queueRef.current = nextQueue;
        await loadAndPlayIndex(nextQueue.length - 1, nextQueue);
      }
    },
    [loadAndPlayIndex]
  );

  const nextTrack = useCallback(() => {
    const list = queueRef.current;
    if (list.length === 0) return;

    const repeat = settingsRef.current.repeatMode;
    const shuffle = settingsRef.current.shuffle;
    const idx = queueIndexRef.current;

    if (repeat === "one" && idx >= 0) {
      void loadAndPlayIndex(idx, list);
      return;
    }

    if (shuffle && list.length > 1) {
      let randomIdx = idx;
      while (randomIdx === idx) {
        randomIdx = Math.floor(Math.random() * list.length);
      }
      void loadAndPlayIndex(randomIdx, list);
      return;
    }

    const nextIdx = idx + 1;
    if (nextIdx < list.length) {
      void loadAndPlayIndex(nextIdx, list);
    } else if (repeat === "all") {
      void loadAndPlayIndex(0, list);
    } else {
      setIsPlaying(false);
    }
  }, [loadAndPlayIndex]);

  const prevTrack = useCallback(() => {
    const list = queueRef.current;
    if (list.length === 0) return;

    if (activeEngineRef.current === "youtube-iframe" && ytPlayerRef.current && ytReadyRef.current) {
      if (ytPlayerRef.current.getCurrentTime() > 3) {
        ytPlayerRef.current.seekTo(0, true);
        notifyTimeSubscribers(0);
        return;
      }
    } else if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      notifyTimeSubscribers(0);
      return;
    }

    const idx = queueIndexRef.current;
    const prevIdx = idx - 1 >= 0 ? idx - 1 : list.length - 1;
    void loadAndPlayIndex(prevIdx, list);
  }, [loadAndPlayIndex, notifyTimeSubscribers]);

  const togglePlayPause = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) {
      if (queueRef.current.length > 0) {
        await loadAndPlayIndex(0, queueRef.current);
      }
      return;
    }

    if (activeEngineRef.current === "youtube-iframe") {
      if (!ytPlayerRef.current || !ytReadyRef.current) return;
      if (isPlaying) {
        ytPlayerRef.current.pauseVideo();
        setIsPlaying(false);
      } else {
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.src) {
      await loadAndPlayIndex(Math.max(0, queueIndexRef.current), queueRef.current);
      return;
    }
    if (audio.paused) {
      ensureAudioGraph();
      if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume().catch(() => {});
      }
      await audio.play().catch(() => {});
      setIsPlaying(true);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [ensureAudioGraph, isPlaying, loadAndPlayIndex]);

  const seekTo = useCallback(
    (seconds: number) => {
      const track = currentTrackRef.current;
      if (!track) return;
      const clamped = Math.max(0, seconds);
      notifyTimeSubscribers(clamped);

      if (activeEngineRef.current === "youtube-iframe") {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(clamped, true);
        }
        return;
      }

      if (audioRef.current) {
        audioRef.current.currentTime = clamped;
      }
    },
    [notifyTimeSubscribers]
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      if (activeEngineRef.current === "audio") {
        const t = audio.currentTime || 0;
        const d = Number.isFinite(audio.duration) ? audio.duration : durationRef.current;
        notifyTimeSubscribers(t, d);
      }
    };
    const onLoadedMeta = () => {
      if (activeEngineRef.current === "audio" && Number.isFinite(audio.duration)) {
        durationRef.current = audio.duration;
        setDuration(audio.duration);
        notifyTimeSubscribers(audio.currentTime || 0, audio.duration);
      }
    };
    const onEnded = () => {
      if (activeEngineRef.current === "audio") {
        nextTrack();
      }
    };
    const onPlay = () => {
      if (activeEngineRef.current === "audio") {
        setIsPlaying(true);
      }
    };
    const onPause = () => {
      if (activeEngineRef.current === "audio") {
        setIsPlaying(false);
      }
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMeta);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);

    const onYtEnded = () => nextTrack();
    window.addEventListener("aura-track-ended", onYtEnded);

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMeta);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      window.removeEventListener("aura-track-ended", onYtEnded);
    };
  }, [nextTrack, notifyTimeSubscribers]);

  // Poll YouTube IFrame progress cleanly only when iframe engine is active
  useEffect(() => {
    if (!isPlaying || !isUsingIframe) return;
    const timer = setInterval(() => {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          if (Number.isFinite(d) && d > 0 && Math.abs(d - durationRef.current) > 0.5) {
            durationRef.current = d;
            setDuration(d);
          }
          if (Number.isFinite(t)) {
            notifyTimeSubscribers(t, d);
          }
        } catch {
          // ignore
        }
      }
    }, 350);
    return () => clearInterval(timer);
  }, [isPlaying, isUsingIframe, notifyTimeSubscribers]);

  // HTML5 Media Session API (Lock Screen + Notification + TWS Headset Controls)
  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentTrack) return;

    const artSrc = currentTrack.coverUrl || "/pwa-512x512.png";
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || "AURA SOUND",
        artwork: [
          { src: artSrc, sizes: "192x192", type: "image/jpeg" },
          { src: artSrc, sizes: "512x512", type: "image/jpeg" },
        ],
      });
    } catch {
      // ignore unsupported artwork format
    }

    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";

    const safeHandler = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // some browsers omit specific actions
      }
    };

    safeHandler("play", () => {
      void togglePlayPause();
    });
    safeHandler("pause", () => {
      void togglePlayPause();
    });
    safeHandler("previoustrack", () => prevTrack());
    safeHandler("nexttrack", () => nextTrack());
    safeHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        seekTo(details.seekTime);
      }
    });
    safeHandler("seekbackward", (details) => {
      seekTo(Math.max(0, currentTimeRef.current - (details.seekOffset || 10)));
    });
    safeHandler("seekforward", (details) => {
      seekTo(Math.min(durationRef.current || 0, currentTimeRef.current + (details.seekOffset || 10)));
    });
  }, [currentTrack, isPlaying, togglePlayPause, prevTrack, nextTrack, seekTo]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentTrack || !duration || duration <= 0) return;
    const updatePosition = () => {
      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: 1,
          position: Math.min(currentTimeRef.current, duration),
        });
      } catch {
        // ignore transient invalid position
      }
    };
    updatePosition();
    const timer = isPlaying ? setInterval(updatePosition, 2000) : null;
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [currentTrack, duration, isPlaying]);

  useEffect(() => {
    if (sleepRemaining === null) return;
    if (sleepRemaining <= 0) {
      if (isPlaying) {
        void togglePlayPause();
      }
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = settingsRef.current.volume;
      }
      setSleepRemaining(null);
      setSleepTotalMinutes(null);
      return;
    }

    if (sleepRemaining <= 3 && gainNodeRef.current) {
      gainNodeRef.current.gain.value = settingsRef.current.volume * (sleepRemaining / 4);
    }

    const id = setTimeout(() => {
      setSleepRemaining((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(id);
  }, [sleepRemaining, isPlaying, togglePlayPause]);

  const setSleepTimer = useCallback((minutes: number | null) => {
    if (minutes === null) {
      setSleepRemaining(null);
      setSleepTotalMinutes(null);
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = settingsRef.current.volume;
      }
      return;
    }
    setSleepTotalMinutes(minutes);
    setSleepRemaining(minutes * 60);
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      return [...prev, track];
    });
  }, []);

  const playNextInQueue = useCallback((track: Track) => {
    setQueue((prev) => {
      const filtered = prev.filter((t) => t.id !== track.id);
      const insertAt = queueIndexRef.current >= 0 ? queueIndexRef.current + 1 : 0;
      const copy = [...filtered];
      copy.splice(insertAt, 0, track);
      return copy;
    });
  }, []);

  const removeFromQueue = useCallback((idxToRemove: number) => {
    setQueue((prev) => {
      const copy = prev.filter((_, i) => i !== idxToRemove);
      if (idxToRemove < queueIndexRef.current) {
        setQueueIndex((i) => Math.max(0, i - 1));
      } else if (idxToRemove === queueIndexRef.current) {
        setQueueIndex((i) => (copy.length === 0 ? -1 : Math.min(i, copy.length - 1)));
      }
      return copy;
    });
  }, []);

  const setQueueTracks = useCallback(
    (tracks: Track[], autoplay = false) => {
      setQueue(tracks);
      queueRef.current = tracks;
      if (tracks.length > 0) {
        if (autoplay) {
          void loadAndPlayIndex(0, tracks);
        } else {
          setQueueIndex((prev) => (prev < 0 ? 0 : Math.min(prev, tracks.length - 1)));
          // Warm up first 2 tracks silently for zero-delay first play
          void prefetchTrack(tracks[0]);
          void prefetchTrack(tracks[1]);
        }
      } else {
        setQueueIndex(-1);
      }
    },
    [loadAndPlayIndex, prefetchTrack]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const next = { ...settingsRef.current, volume: Math.max(0, Math.min(1, vol)) };
      syncDSPToSettings(next);
      persistSettings(next);
    },
    [persistSettings, syncDSPToSettings]
  );

  const toggleShuffle = useCallback(() => {
    persistSettings({ ...settingsRef.current, shuffle: !settingsRef.current.shuffle });
  }, [persistSettings]);

  const cycleRepeatMode = useCallback(() => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const next = order[(order.indexOf(settingsRef.current.repeatMode) + 1) % order.length];
    persistSettings({ ...settingsRef.current, repeatMode: next });
  }, [persistSettings]);

  const setEQPreset = useCallback(
    (preset: Exclude<EQPresetName, "Custom">) => {
      ensureAudioGraph();
      const next: AudioSettings = {
        ...settingsRef.current,
        eqPreset: preset,
        eqBands: [...EQ_PRESETS[preset]] as EQBands,
        bassBoost: preset === "Bass Boost" ? true : settingsRef.current.bassBoost && preset !== "Flat",
      };
      syncDSPToSettings(next);
      persistSettings(next);
    },
    [ensureAudioGraph, persistSettings, syncDSPToSettings]
  );

  const setEQBand = useCallback(
    (bandIdx: number, dbValue: number) => {
      ensureAudioGraph();
      const nextBands = [...settingsRef.current.eqBands] as EQBands;
      nextBands[bandIdx] = dbValue;
      const next: AudioSettings = {
        ...settingsRef.current,
        eqPreset: "Custom",
        eqBands: nextBands,
      };
      syncDSPToSettings(next);
      persistSettings(next);
    },
    [ensureAudioGraph, persistSettings, syncDSPToSettings]
  );

  const toggleBassBoost = useCallback(() => {
    ensureAudioGraph();
    const next: AudioSettings = {
      ...settingsRef.current,
      bassBoost: !settingsRef.current.bassBoost,
    };
    syncDSPToSettings(next);
    persistSettings(next);
  }, [ensureAudioGraph, persistSettings, syncDSPToSettings]);

  const toggleVisualizer = useCallback(() => {
    persistSettings({
      ...settingsRef.current,
      visualizerEnabled: !settingsRef.current.visualizerEnabled,
    });
  }, [persistSettings]);

  return {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    isUsingIframe,
    duration,
    isLoadingTrack,
    playbackError,
    ambientColor,
    settings,
    sleepRemaining,
    sleepTotalMinutes,
    analyserRef,
    ytContainerRef,
    subscribeTime,
    getPlaybackTime,
    playTrack,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    addToQueue,
    playNextInQueue,
    removeFromQueue,
    setQueueTracks,
    setVolume,
    toggleShuffle,
    cycleRepeatMode,
    setEQPreset,
    setEQBand,
    toggleBassBoost,
    toggleVisualizer,
    setSleepTimer,
  };
}
