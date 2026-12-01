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
import {
  DEFAULT_AMBIENT_PALETTE,
  extractAmbientPalette,
  extractDominantColor,
  type AmbientPalette,
} from "../services/colorExtractor";
import {
  fetchSmartRadioTracks,
  fetchYouTubeAlternatives,
  resolveFullTrackStream,
} from "../services/musicApi";

export const EQ_PRESETS: Record<Exclude<EQPresetName, "Custom">, EQBands> = {
  Flat: [0, 0, 0, 0, 0],
  "Deep Bass": [7.5, 4.5, -0.5, 0.5, 1.5],
  "Bass & Treble": [6.5, 2.5, -1.5, 3.0, 6.0],
  "R&B / Hip-Hop": [6.0, 3.5, 0.5, 2.0, 3.5],
  "Electronic / House": [5.5, 3.0, -1.0, 3.5, 5.0],
  "Vocal Clear": [-2.0, 1.0, 4.5, 5.0, 2.0],
};

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export type AudioPlaybackMode = "stream" | "local" | "youtube";

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  unMute: () => void;
  isMuted?: () => boolean;
  getIframe?: () => HTMLIFrameElement;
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
            onError?: (e: { data?: number; target?: YTPlayerInstance }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED?: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

type ActiveEngine = "cors-audio" | "fallback-audio" | "youtube-iframe";

export interface PlayTrackOptions {
  smartRadio?: boolean;
}

interface SingletonAudioGraph {
  corsAudio: HTMLAudioElement;
  fallbackAudio: HTMLAudioElement;
  audioCtx: AudioContext | null;
  sourceNode: MediaElementAudioSourceNode | null;
  subBassFilter: BiquadFilterNode | null;
  bassFilter: BiquadFilterNode | null;
  eqFilters: BiquadFilterNode[];
  vocalFilter: BiquadFilterNode | null;
  trebleFilter: BiquadFilterNode | null;
  compressor: DynamicsCompressorNode | null;
  analyser: AnalyserNode | null;
  gainNode: GainNode | null;
  currentObjectUrl: string | null;
}

let singletonGraph: SingletonAudioGraph | null = null;

function getSingletonGraph(): SingletonAudioGraph {
  if (!singletonGraph) {
    const corsAudio = new Audio();
    corsAudio.preload = "auto";
    corsAudio.crossOrigin = "anonymous";
    corsAudio.setAttribute("playsinline", "true");
    corsAudio.setAttribute("webkit-playsinline", "true");
    corsAudio.setAttribute("x-webkit-airplay", "allow");
    corsAudio.setAttribute("aria-hidden", "true");
    corsAudio.style.display = "none";

    const fallbackAudio = new Audio();
    fallbackAudio.preload = "auto";
    fallbackAudio.setAttribute("playsinline", "true");
    fallbackAudio.setAttribute("webkit-playsinline", "true");
    fallbackAudio.setAttribute("x-webkit-airplay", "allow");
    fallbackAudio.setAttribute("aria-hidden", "true");
    fallbackAudio.style.display = "none";

    if (typeof document !== "undefined" && document.body) {
      document.body.appendChild(corsAudio);
      document.body.appendChild(fallbackAudio);
    }

    singletonGraph = {
      corsAudio,
      fallbackAudio,
      audioCtx: null,
      sourceNode: null,
      subBassFilter: null,
      bassFilter: null,
      eqFilters: [],
      vocalFilter: null,
      trebleFilter: null,
      compressor: null,
      analyser: null,
      gainNode: null,
      currentObjectUrl: null,
    };
  }
  return singletonGraph;
}

function setAudioParamSmooth(
  param: AudioParam,
  value: number,
  ctx: AudioContext | null
) {
  if (ctx && typeof param.setTargetAtTime === "function") {
    param.setTargetAtTime(value, ctx.currentTime, 0.014);
  } else {
    param.value = value;
  }
}

function syncGraphParameters(graph: SingletonAudioGraph, next: AudioSettings) {
  const ctx = graph.audioCtx;

  graph.eqFilters.forEach((filter, idx) => {
    setAudioParamSmooth(filter.gain, next.eqBands[idx] ?? 0, ctx);
  });

  if (graph.subBassFilter) {
    const subGain = ((next.subBassPunch ?? 0) / 100) * 10.5;
    setAudioParamSmooth(graph.subBassFilter.gain, subGain, ctx);
  }

  if (graph.bassFilter) {
    const amountPct = next.bassBoostAmount ?? (next.bassBoost ? 65 : 0);
    const bassGain = next.bassBoost
      ? (Math.max(25, amountPct) / 100) * 10
      : (amountPct / 100) * 10;
    setAudioParamSmooth(graph.bassFilter.gain, bassGain, ctx);
  }

  if (graph.vocalFilter) {
    const vocalGain = ((next.vocalBoost ?? 0) / 100) * 7.5;
    setAudioParamSmooth(graph.vocalFilter.gain, vocalGain, ctx);
  }

  if (graph.trebleFilter) {
    const trebleGain = ((next.trebleClarity ?? 0) / 100) * 8.5;
    setAudioParamSmooth(graph.trebleFilter.gain, trebleGain, ctx);
  }

  if (graph.compressor) {
    if (next.autoNormalize) {
      setAudioParamSmooth(graph.compressor.threshold, -22, ctx);
      setAudioParamSmooth(graph.compressor.knee, 18, ctx);
      setAudioParamSmooth(graph.compressor.ratio, 4.2, ctx);
      setAudioParamSmooth(graph.compressor.attack, 0.004, ctx);
      setAudioParamSmooth(graph.compressor.release, 0.25, ctx);
    } else {
      setAudioParamSmooth(graph.compressor.threshold, 0, ctx);
      setAudioParamSmooth(graph.compressor.ratio, 1, ctx);
    }
  }

  if (graph.gainNode) {
    setAudioParamSmooth(graph.gainNode.gain, next.volume, ctx);
  }

  graph.corsAudio.volume = graph.sourceNode ? 1 : next.volume;
  graph.fallbackAudio.volume = next.volume;
}

function ensureSingletonAudioGraph(currentSettings: AudioSettings): SingletonAudioGraph {
  const graph = getSingletonGraph();

  if (!graph.audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    graph.audioCtx = ctx;

    const source = ctx.createMediaElementSource(graph.corsAudio);
    graph.sourceNode = source;

    const subBass = ctx.createBiquadFilter();
    subBass.type = "peaking";
    subBass.frequency.value = 55;
    subBass.Q.value = 1.15;
    graph.subBassFilter = subBass;

    const bassBoost = ctx.createBiquadFilter();
    bassBoost.type = "lowshelf";
    bassBoost.frequency.value = 95;
    graph.bassFilter = bassBoost;

    const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = freq;
      if (idx === 0) filter.type = "lowshelf";
      else if (idx === EQ_FREQUENCIES.length - 1) filter.type = "highshelf";
      else {
        filter.type = "peaking";
        filter.Q.value = 1.1;
      }
      filter.gain.value = currentSettings.eqBands[idx] || 0;
      return filter;
    });
    graph.eqFilters = filters;

    const vocal = ctx.createBiquadFilter();
    vocal.type = "peaking";
    vocal.frequency.value = 2400;
    vocal.Q.value = 0.95;
    graph.vocalFilter = vocal;

    const treble = ctx.createBiquadFilter();
    treble.type = "highshelf";
    treble.frequency.value = 8500;
    graph.trebleFilter = treble;

    const compressor = ctx.createDynamicsCompressor();
    graph.compressor = compressor;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.78;
    graph.analyser = analyser;

    const gain = ctx.createGain();
    gain.gain.value = currentSettings.volume;
    graph.gainNode = gain;

    source.connect(subBass);
    subBass.connect(bassBoost);
    let prev: AudioNode = bassBoost;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(vocal);
    vocal.connect(treble);
    treble.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);

    graph.corsAudio.volume = 1;
  }

  if (graph.audioCtx.state === "suspended") {
    void graph.audioCtx.resume().catch(() => {});
  }

  syncGraphParameters(graph, currentSettings);
  return graph;
}

export function useAuraPlayer(
  profileId?: string,
  onTrackStarted?: (track: Track) => void
) {
  const [settings, setSettings] = useState<AudioSettings>(DEFAULT_SETTINGS);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [playHistory, setPlayHistory] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [audioMode, setAudioMode] = useState<AudioPlaybackMode>("stream");
  const [audioStatusReason, setAudioStatusReason] = useState<string | null>(null);
  const [ambientColor, setAmbientColor] = useState<string>("#1E3A2F");
  const [ambientPalette, setAmbientPalette] = useState<AmbientPalette>(DEFAULT_AMBIENT_PALETTE);
  const [sleepRemaining, setSleepRemaining] = useState<number | null>(null);
  const [sleepTotalMinutes, setSleepTotalMinutes] = useState<number | null>(null);
  const [sleepAtTrackEnd, setSleepAtTrackEndState] = useState(false);
  const [campurMode, setCampurMode] = useState(false);
  const [isUsingIframe, setIsUsingIframe] = useState(false);

  const crossfadeIntervalRef = useRef<number | null>(null);

  const sleepAtTrackEndRef = useRef(false);
  sleepAtTrackEndRef.current = sleepAtTrackEnd;
  const campurModeRef = useRef(false);
  campurModeRef.current = campurMode;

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

  const graphRef = useRef<SingletonAudioGraph>(getSingletonGraph());
  const analyserRef = useRef<AnalyserNode | null>(graphRef.current.analyser);

  const activeEngineRef = useRef<ActiveEngine>("cors-audio");
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;
  const isLoadingTrackRef = useRef(false);
  isLoadingTrackRef.current = isLoadingTrack;

  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const streamWatchdogRef = useRef<number | null>(null);
  const radioAbortRef = useRef<AbortController | null>(null);
  const radioFetchingRef = useRef(false);
  const smartRadioSeedRef = useRef<Track | null>(null);
  const playbackSessionRef = useRef<number>(0);

  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const ytForceRecreateRef = useRef<boolean>(false);
  const pendingYtIdRef = useRef<string | null>(null);
  const currentYtIdRef = useRef<string | null>(null);
  const failedYtIdsRef = useRef<string[]>([]);
  const ytFallbackQueueRef = useRef<string[]>([]);
  const ytFallbackInFlightRef = useRef<boolean>(false);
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

  const clearStreamWatchdog = useCallback(() => {
    if (streamWatchdogRef.current !== null) {
      clearTimeout(streamWatchdogRef.current);
      streamWatchdogRef.current = null;
    }
  }, []);

  useEffect(() => {
    void getAudioSettings(profileId).then((loaded) => {
      setSettings(loaded);
      syncGraphParameters(graphRef.current, loaded);
    });
  }, [profileId]);

  const persistSettings = useCallback((next: AudioSettings) => {
    setSettings(next);
    void saveAudioSettings(next, profileIdRef.current);
  }, []);

  const ensureAudioGraph = useCallback(() => {
    const graph = ensureSingletonAudioGraph(settingsRef.current);
    graphRef.current = graph;
    analyserRef.current = graph.analyser;
    return graph;
  }, []);

  const syncDSPToSettings = useCallback((next: AudioSettings) => {
    syncGraphParameters(graphRef.current, next);
  }, []);

  useEffect(() => {
    syncDSPToSettings(settings);
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(settings.volume * 100));
      } catch {
        // ignore
      }
    }
  }, [settings, syncDSPToSettings]);

  useEffect(() => {
    if (!currentTrack) {
      setAmbientColor("#1E3A2F");
      setAmbientPalette(DEFAULT_AMBIENT_PALETTE);
      return;
    }
    let cancelled = false;
    if (currentTrack.dominantColor) {
      setAmbientColor(currentTrack.dominantColor);
    } else if (currentTrack.coverUrl) {
      void extractDominantColor(currentTrack.coverUrl).then((hex) => {
        if (!cancelled) setAmbientColor(hex);
      });
    } else {
      setAmbientColor("#1E3A2F");
    }

    void extractAmbientPalette(
      currentTrack.coverUrl || "",
      `${currentTrack.title}_${currentTrack.artist}`
    ).then((pal) => {
      if (!cancelled) setAmbientPalette(pal);
    });

    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  const stopOtherEngines = useCallback((except: ActiveEngine) => {
    const graph = graphRef.current;
    if (except !== "cors-audio") {
      graph.corsAudio.pause();
      if (graph.currentObjectUrl) {
        graph.corsAudio.removeAttribute("src");
        graph.corsAudio.load();
        URL.revokeObjectURL(graph.currentObjectUrl);
        graph.currentObjectUrl = null;
      }
    }
    if (except !== "fallback-audio") {
      graph.fallbackAudio.pause();
    }
    if (except !== "youtube-iframe" && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // ignore
      }
    }
  }, []);

  const reportStreamUnavailable = useCallback(
    (session: number, reason: string) => {
      if (session !== playbackSessionRef.current) return;
      clearStreamWatchdog();
      setIsLoadingTrack(false);
      setIsPlaying(false);
      setAudioStatusReason(null);
      setPlaybackError(reason);
    },
    [clearStreamWatchdog]
  );

  const handleYouTubeErrorOrStallRef = useRef<(session: number, errorCode?: number) => void>(() => {});

  const applyIframeAllowAttributes = useCallback((playerInstance?: YTPlayerInstance | null) => {
    try {
      const iframe =
        playerInstance?.getIframe?.() || ytContainerRef.current?.querySelector("iframe");
      if (iframe) {
        iframe.setAttribute("allow", "autoplay; encrypted-media; fullscreen");
      }
    } catch {
      // ignore DOM iframe errors
    }
  }, []);

  const ensureYouTubePlayer = useCallback(
    (videoIdToPlay: string, session: number) => {
      clearStreamWatchdog();
      currentYtIdRef.current = videoIdToPlay;
      pendingYtIdRef.current = videoIdToPlay;
      activeEngineRef.current = "youtube-iframe";
      setIsUsingIframe(true);
      setAudioMode("youtube");
      setAudioStatusReason(null);

      streamWatchdogRef.current = window.setTimeout(() => {
        if (
          session === playbackSessionRef.current &&
          activeEngineRef.current === "youtube-iframe" &&
          currentTimeRef.current < 0.25
        ) {
          handleYouTubeErrorOrStallRef.current(session);
        }
      }, 7000);

      const createPlayer = () => {
        if (!ytContainerRef.current || !window.YT?.Player) return;

        if (ytPlayerRef.current && ytForceRecreateRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {
            // ignore destroy failure
          }
          ytPlayerRef.current = null;
          ytReadyRef.current = false;
          ytForceRecreateRef.current = false;
        }

        if (ytPlayerRef.current) {
          if (ytReadyRef.current && pendingYtIdRef.current) {
            const vidToLoad = pendingYtIdRef.current;
            pendingYtIdRef.current = null;
            try {
              applyIframeAllowAttributes(ytPlayerRef.current);
              ytPlayerRef.current.unMute();
              ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
              ytPlayerRef.current.loadVideoById(vidToLoad);
              ytPlayerRef.current.playVideo();
            } catch {
              handleYouTubeErrorOrStallRef.current(session);
            }
          }
          return;
        }

        const hostEl = ytContainerRef.current;
        hostEl.innerHTML = "";
        const mountEl = document.createElement("div");
        mountEl.className = "h-[200px] w-[200px]";
        hostEl.appendChild(mountEl);

        const created = new window.YT.Player(mountEl, {
          height: "200",
          width: "200",
          videoId: videoIdToPlay,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: typeof window !== "undefined" ? window.location.origin : "",
          },
          events: {
            onReady: (event) => {
              ytReadyRef.current = true;
              ytForceRecreateRef.current = false;
              applyIframeAllowAttributes(event.target);
              const targetId = pendingYtIdRef.current;
              pendingYtIdRef.current = null;
              try {
                event.target.unMute();
                event.target.setVolume(Math.round(settingsRef.current.volume * 100));
                if (targetId && targetId !== videoIdToPlay) {
                  event.target.loadVideoById(targetId);
                  event.target.playVideo();
                } else if (currentYtIdRef.current) {
                  event.target.playVideo();
                }
              } catch {
                // ignore transient ready error
              }
              setIsLoadingTrack(false);
            },
            onStateChange: (event) => {
              if (activeEngineRef.current !== "youtube-iframe") return;
              const state = event.data;
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;
              if (state === YTState.PLAYING) {
                clearStreamWatchdog();
                ytFallbackInFlightRef.current = false;
                setIsPlaying(true);
                setIsLoadingTrack(false);
                setPlaybackError(null);
                setAudioMode("youtube");
                setAudioStatusReason(null);
                const workingVid = currentYtIdRef.current;
                const activeIdx = queueIndexRef.current;
                if (
                  workingVid &&
                  activeIdx >= 0 &&
                  queueRef.current[activeIdx] &&
                  queueRef.current[activeIdx].youtubeId !== workingVid
                ) {
                  setQueue((prev) =>
                    prev.map((item, idx) =>
                      idx === activeIdx
                        ? { ...item, youtubeId: workingVid, sourceType: "youtube" }
                        : item
                    )
                  );
                }
                try {
                  if (event.target.isMuted?.()) {
                    event.target.unMute();
                  }
                  event.target.setVolume(Math.round(settingsRef.current.volume * 100));
                } catch {
                  // ignore
                }
                const dur = event.target.getDuration();
                if (dur > 0) {
                  durationRef.current = dur;
                  setDuration(dur);
                  notifyTimeSubscribers(event.target.getCurrentTime() || 0, dur);
                }
              } else if (state === YTState.PAUSED) {
                if (currentTimeRef.current > 0.3 && !ytFallbackInFlightRef.current) {
                  setIsPlaying(false);
                }
              } else if (state === YTState.BUFFERING) {
                setIsLoadingTrack(true);
              } else if (state === (YTState.CUED ?? 5)) {
                if (isPlayingRef.current || isLoadingTrackRef.current) {
                  try {
                    event.target.unMute();
                    event.target.setVolume(Math.round(settingsRef.current.volume * 100));
                    event.target.playVideo();
                  } catch {
                    // ignore
                  }
                }
              } else if (state === YTState.ENDED) {
                window.dispatchEvent(new CustomEvent("aura-track-ended"));
              }
            },
            onError: (event) => {
              if (activeEngineRef.current !== "youtube-iframe" || !currentYtIdRef.current) return;
              if (!ytReadyRef.current) {
                ytForceRecreateRef.current = true;
              }
              handleYouTubeErrorOrStallRef.current(
                playbackSessionRef.current,
                typeof event?.data === "number" ? event.data : undefined
              );
            },
          },
        });
        ytPlayerRef.current = created;
        applyIframeAllowAttributes(created);
      };

      if (window.YT?.Player) {
        createPlayer();
        return;
      }

      const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.onerror = () => {
          if (session === playbackSessionRef.current) {
            reportStreamUnavailable(session, "Gagal memuat YouTube IFrame Player API.");
          }
        };
        document.head.appendChild(tag);
      }

      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        createPlayer();
      };
    },
    [applyIframeAllowAttributes, clearStreamWatchdog, notifyTimeSubscribers, reportStreamUnavailable]
  );

  handleYouTubeErrorOrStallRef.current = (session: number) => {
    if (session !== playbackSessionRef.current || ytFallbackInFlightRef.current) return;
    clearStreamWatchdog();
    const failedId = currentYtIdRef.current;
    if (failedId && !failedYtIdsRef.current.includes(failedId)) {
      failedYtIdsRef.current.push(failedId);
    }

    const track = currentTrackRef.current;
    if (!track || failedYtIdsRef.current.length >= 10 || !navigator.onLine) {
      reportStreamUnavailable(
        session,
        !navigator.onLine
          ? "Perangkat sedang offline — putar lagu lokal dari Koleksi Kamu."
          : "Sumber audio gagal merespons — silakan pilih lagu lain."
      );
      return;
    }

    setIsLoadingTrack(true);
    setPlaybackError(null);

    // Consume cached embeddable Topic / Official Audio alternatives first for zero-latency switch
    while (ytFallbackQueueRef.current.length > 0) {
      const nextCachedId = ytFallbackQueueRef.current.shift();
      if (nextCachedId && !failedYtIdsRef.current.includes(nextCachedId)) {
        ensureYouTubePlayer(nextCachedId, session);
        return;
      }
    }

    ytFallbackInFlightRef.current = true;
    void fetchYouTubeAlternatives(track.title, track.artist, failedYtIdsRef.current)
      .then((alternatives) => {
        ytFallbackInFlightRef.current = false;
        if (session !== playbackSessionRef.current) return;
        const validIds = alternatives
          .map((alt) => alt.youtubeId)
          .filter((id): id is string => Boolean(id && !failedYtIdsRef.current.includes(id)));

        if (validIds.length > 0) {
          const [firstAlt, ...restAlts] = validIds;
          ytFallbackQueueRef.current = restAlts;
          ensureYouTubePlayer(firstAlt, session);
        } else {
          reportStreamUnavailable(
            session,
            "Tidak dapat memuat audio resmi untuk lagu ini saat ini."
          );
        }
      })
      .catch(() => {
        ytFallbackInFlightRef.current = false;
        if (session === playbackSessionRef.current) {
          reportStreamUnavailable(session, "Gagal beralih ke sumber audio resmi lain.");
        }
      });
  };

  /**
   * Plays a direct user-entered non-YouTube audio stream URL (.mp3/.m4a/.aac) via HTML5 <audio>.
   */
  const tryPlayHtmlAudioCandidate = useCallback(
    async (streamUrl: string, session: number): Promise<boolean> => {
      if (session !== playbackSessionRef.current) return false;
      const graph = ensureAudioGraph();
      const corsAudio = graph.corsAudio;

      if (graph.currentObjectUrl) {
        URL.revokeObjectURL(graph.currentObjectUrl);
        graph.currentObjectUrl = null;
      }

      activeEngineRef.current = "cors-audio";
      setIsUsingIframe(false);
      setAudioMode("stream");
      setAudioStatusReason(null);
      stopOtherEngines("cors-audio");

      corsAudio.pause();
      corsAudio.src = streamUrl;
      corsAudio.load();
      corsAudio.currentTime = 0;

      try {
        await corsAudio.play();
        if (session !== playbackSessionRef.current) return false;
        if (Number.isFinite(corsAudio.duration) && corsAudio.duration > 0) {
          durationRef.current = corsAudio.duration;
          setDuration(corsAudio.duration);
        }
        return true;
      } catch {
        if (session !== playbackSessionRef.current) return false;
      }

      // Retry via non-CORS HTML5 <audio> when remote host omits Access-Control-Allow-Origin
      activeEngineRef.current = "fallback-audio";
      stopOtherEngines("fallback-audio");
      const fb = graph.fallbackAudio;
      fb.volume = settingsRef.current.volume;
      fb.pause();
      fb.src = streamUrl;
      fb.load();
      fb.currentTime = 0;

      try {
        await fb.play();
        if (session !== playbackSessionRef.current) return false;
        if (Number.isFinite(fb.duration) && fb.duration > 0) {
          durationRef.current = fb.duration;
          setDuration(fb.duration);
        }
        return true;
      } catch {
        return false;
      }
    },
    [ensureAudioGraph, stopOtherEngines]
  );

  const startStreamAudioSync = useCallback(
    async (streamUrl: string, session: number, abortSignal?: AbortSignal) => {
      clearStreamWatchdog();
      ensureAudioGraph();

      streamWatchdogRef.current = window.setTimeout(() => {
        if (session !== playbackSessionRef.current) return;
        const graph = graphRef.current;
        const activeEl =
          activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;
        if (
          activeEngineRef.current !== "youtube-iframe" &&
          currentTimeRef.current < 0.2 &&
          activeEl.paused
        ) {
          reportStreamUnavailable(session, "Stream tidak merespons — silakan pilih lagu lain.");
        }
      }, 9000);

      if (session !== playbackSessionRef.current || abortSignal?.aborted) return;
      const ok = await tryPlayHtmlAudioCandidate(streamUrl, session);
      if (ok && session === playbackSessionRef.current) {
        clearStreamWatchdog();
        setIsPlaying(true);
        setIsLoadingTrack(false);
        setPlaybackError(null);
        setAudioMode("stream");
        setAudioStatusReason(null);
        return;
      }

      if (session === playbackSessionRef.current && !abortSignal?.aborted) {
        reportStreamUnavailable(session, "URL stream audio gagal diputar.");
      }
    },
    [clearStreamWatchdog, ensureAudioGraph, reportStreamUnavailable, tryPlayHtmlAudioCandidate]
  );

  const refillSmartRadioIfNeeded = useCallback(
    async (seed: Track, currentList: Track[], playImmediatelyIfAtEnd = false) => {
      if (!navigator.onLine || radioFetchingRef.current) return;
      radioFetchingRef.current = true;

      if (radioAbortRef.current) {
        radioAbortRef.current.abort();
      }
      const ctrl = new AbortController();
      radioAbortRef.current = ctrl;

      try {
        const excludeIds = new Set(currentList.map((t) => t.id));
        const excludeTitles = currentList.map((t) => t.title);
        const radioTracks = await fetchSmartRadioTracks(
          seed,
          excludeIds,
          excludeTitles,
          ctrl.signal,
          campurModeRef.current
        );
        if (ctrl.signal.aborted || radioTracks.length === 0) return;

        if (smartRadioSeedRef.current?.id !== seed.id && !playImmediatelyIfAtEnd) return;

        const baseList = queueRef.current;
        const existingSet = new Set(baseList.map((t) => t.id));
        const freshOnly = radioTracks.filter((t) => !existingSet.has(t.id));
        if (freshOnly.length === 0) return;

        const nextIndexToPlay = baseList.length;
        const merged = [...baseList, ...freshOnly];
        setQueue(merged);
        queueRef.current = merged;

        if (playImmediatelyIfAtEnd) {
          void loadAndPlayIndex(nextIndexToPlay, merged);
        }
      } catch {
        // ignore aborted radio refill
      } finally {
        radioFetchingRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const loadAndPlayIndex = useCallback(
    async (idx: number, activeQueue?: Track[]) => {
      const list = activeQueue ?? queueRef.current;
      const track = list[idx];
      if (!track) return;

      clearStreamWatchdog();
      if (crossfadeIntervalRef.current !== null) {
        clearInterval(crossfadeIntervalRef.current);
        crossfadeIntervalRef.current = null;
      }
      failedYtIdsRef.current = [];
      ytFallbackQueueRef.current = [];
      ytFallbackInFlightRef.current = false;
      const session = ++playbackSessionRef.current;
      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
      }
      const abortCtrl = new AbortController();
      activeFetchAbortRef.current = abortCtrl;

      const prevTrack = currentTrackRef.current;
      if (prevTrack && prevTrack.id !== track.id) {
        setPlayHistory((prev) => [prevTrack, ...prev.filter((t) => t.id !== prevTrack.id)].slice(0, 30));
      }

      const initialDur = track.duration && track.duration >= 30 ? track.duration : 210;
      durationRef.current = initialDur;
      notifyTimeSubscribers(0, initialDur);
      setDuration(initialDur);
      setQueueIndex(idx);
      setIsPlaying(true);
      setIsLoadingTrack(true);
      setPlaybackError(null);
      setAudioStatusReason(null);
      onTrackStartedRef.current?.(track);

      // Synchronously unlock Web Audio context during user click gesture
      ensureAudioGraph();

      // Smooth fade-in ramp when Crossfade (> 0s) is active
      const cfSec = settingsRef.current.crossfadeSeconds || 0;
      if (cfSec > 0) {
        const rampMs = Math.min(cfSec, 6) * 1000;
        const targetVol = settingsRef.current.volume;
        const graph = graphRef.current;
        if (graph.gainNode && graph.audioCtx) {
          const ctx = graph.audioCtx;
          graph.gainNode.gain.cancelScheduledValues(ctx.currentTime);
          graph.gainNode.gain.setValueAtTime(0.02, ctx.currentTime);
          graph.gainNode.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + rampMs / 1000);
        }
        const startTs = performance.now();
        crossfadeIntervalRef.current = window.setInterval(() => {
          const elapsed = performance.now() - startTs;
          const progress = Math.min(1, elapsed / rampMs);
          const vol = targetVol * (0.1 + 0.9 * progress);
          graph.fallbackAudio.volume = vol;
          if (ytPlayerRef.current && ytReadyRef.current) {
            try {
              ytPlayerRef.current.setVolume(Math.round(vol * 100));
            } catch {
              // ignore
            }
          }
          if (progress >= 1 && crossfadeIntervalRef.current !== null) {
            clearInterval(crossfadeIntervalRef.current);
            crossfadeIntervalRef.current = null;
          }
        }, 80);
      }

      // 1. Local Offline Audio (IndexedDB Blob + Singleton Web Audio 5-Band EQ & Analyser)
      if (track.sourceType === "local") {
        const graph = ensureAudioGraph();
        activeEngineRef.current = "cors-audio";
        setIsUsingIframe(false);
        setAudioMode("local");
        stopOtherEngines("cors-audio");

        try {
          const blob = await getLocalTrackBlob(track.id);
          if (session !== playbackSessionRef.current) return;
          if (!blob) {
            reportStreamUnavailable(session, "File lokal tidak ditemukan di perangkat.");
            return;
          }

          if (graph.currentObjectUrl) {
            URL.revokeObjectURL(graph.currentObjectUrl);
            graph.currentObjectUrl = null;
          }
          const objectUrl = URL.createObjectURL(blob);
          graph.currentObjectUrl = objectUrl;

          ensureAudioGraph();
          graph.corsAudio.src = objectUrl;
          graph.corsAudio.currentTime = 0;

          await graph.corsAudio.play();
          if (session !== playbackSessionRef.current) return;
          setIsPlaying(true);
          setIsLoadingTrack(false);
          setAudioMode("local");
          setAudioStatusReason(null);
        } catch {
          if (session !== playbackSessionRef.current) return;
          reportStreamUnavailable(session, "Format audio lokal tidak didukung browser.");
        }
        return;
      }

      // 2. Explicit user-pasted direct audio URL (.mp3/.m4a/.aac)
      if (
        track.sourceType === "stream" &&
        track.streamUrl &&
        !/audio-ssl\.itunes\.apple\.com|audius|piped|invidious/i.test(track.streamUrl)
      ) {
        void startStreamAudioSync(track.streamUrl, session, abortCtrl.signal);
        return;
      }

      // 3. Offline guard for online catalog tracks
      if (!navigator.onLine) {
        reportStreamUnavailable(
          session,
          "Perangkat sedang offline — putar lagu lokal dari Koleksi Kamu."
        );
        return;
      }

      // 4. Primary Online Engine: Official Hidden YouTube IFrame Player API
      // Invoke synchronously when verified youtubeId already exists (preserves mobile user-gesture autoplay!)
      if (track.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(track.youtubeId)) {
        stopOtherEngines("youtube-iframe");
        ensureYouTubePlayer(track.youtubeId, session);
        return;
      }

      // 5. Otherwise resolve verified Official Topic/Audio youtubeId via Express server first
      try {
        const resolved = await Promise.race<Track | null>([
          resolveFullTrackStream(track, abortCtrl.signal),
          new Promise<null>((resolve) => {
            window.setTimeout(() => resolve(null), 9500);
          }),
        ]);
        if (session !== playbackSessionRef.current || abortCtrl.signal.aborted) return;

        const vid = resolved?.youtubeId;
        if (vid && /^[a-zA-Z0-9_-]{11}$/.test(vid)) {
          const nextList = [...list];
          nextList[idx] = { ...track, ...resolved, youtubeId: vid, sourceType: "youtube" };
          setQueue(nextList);
          queueRef.current = nextList;
          stopOtherEngines("youtube-iframe");
          ensureYouTubePlayer(vid, session);
          return;
        }
      } catch {
        if (abortCtrl.signal.aborted || session !== playbackSessionRef.current) return;
      }

      reportStreamUnavailable(session, "Sumber audio resmi tidak merespons — silakan coba lagu lain.");
    },
    [
      clearStreamWatchdog,
      ensureAudioGraph,
      ensureYouTubePlayer,
      notifyTimeSubscribers,
      reportStreamUnavailable,
      startStreamAudioSync,
      stopOtherEngines,
    ]
  );

  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[], options?: PlayTrackOptions) => {
      ensureAudioGraph();

      if (options?.smartRadio) {
        smartRadioSeedRef.current = track;
        const radioStartQueue = [track];
        setQueue(radioStartQueue);
        queueRef.current = radioStartQueue;
        void loadAndPlayIndex(0, radioStartQueue);
        void refillSmartRadioIfNeeded(track, radioStartQueue, false);
        return;
      }

      smartRadioSeedRef.current = null;
      if (radioAbortRef.current) {
        radioAbortRef.current.abort();
      }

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
        const updated = [...queueRef.current];
        updated[existingIdx] = { ...updated[existingIdx], ...track };
        setQueue(updated);
        queueRef.current = updated;
        await loadAndPlayIndex(existingIdx, updated);
      } else {
        const nextQueue = [...queueRef.current, track];
        setQueue(nextQueue);
        queueRef.current = nextQueue;
        await loadAndPlayIndex(nextQueue.length - 1, nextQueue);
      }
    },
    [ensureAudioGraph, loadAndPlayIndex, refillSmartRadioIfNeeded]
  );

  const advanceTrack = useCallback(
    (fromAutoEnded: boolean) => {
      if (fromAutoEnded && sleepAtTrackEndRef.current) {
        setSleepAtTrackEndState(false);
        sleepAtTrackEndRef.current = false;
        setIsPlaying(false);
        return;
      }

      const list = queueRef.current;
      if (list.length === 0) return;

      const repeat = settingsRef.current.repeatMode;
      const shuffle = settingsRef.current.shuffle;
      const idx = queueIndexRef.current;

      if (fromAutoEnded && repeat === "one" && idx >= 0) {
        void loadAndPlayIndex(idx, list);
        return;
      }

      if ((shuffle || campurModeRef.current) && list.length > 1) {
        let randomIdx = idx;
        while (randomIdx === idx) {
          randomIdx = Math.floor(Math.random() * list.length);
        }
        void loadAndPlayIndex(randomIdx, list);
        if (campurModeRef.current) {
          void refillSmartRadioIfNeeded(list[randomIdx], list, false);
        }
        return;
      }

      const nextIdx = idx + 1;
      if (nextIdx < list.length) {
        void loadAndPlayIndex(nextIdx, list);
        if ((smartRadioSeedRef.current || campurModeRef.current) && nextIdx >= list.length - 2) {
          void refillSmartRadioIfNeeded(list[nextIdx], list, false);
        }
      } else if (smartRadioSeedRef.current || campurModeRef.current) {
        const lastTrack = list[list.length - 1] || smartRadioSeedRef.current || currentTrackRef.current;
        if (lastTrack) {
          void refillSmartRadioIfNeeded(lastTrack, list, true);
        } else {
          setIsPlaying(false);
        }
      } else if (repeat === "all" || !fromAutoEnded) {
        void loadAndPlayIndex(0, list);
      } else {
        setIsPlaying(false);
      }
    },
    [loadAndPlayIndex, refillSmartRadioIfNeeded]
  );

  const nextTrack = useCallback(() => {
    advanceTrack(false);
  }, [advanceTrack]);

  const prevTrack = useCallback(() => {
    const list = queueRef.current;
    if (list.length === 0) return;

    if (currentTimeRef.current > 3) {
      if (activeEngineRef.current === "youtube-iframe" && ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.seekTo(0, true);
        } catch {
          // ignore
        }
      } else {
        const graph = graphRef.current;
        const activeAudio =
          activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;
        try {
          activeAudio.currentTime = 0;
        } catch {
          // ignore
        }
      }
      notifyTimeSubscribers(0);
      return;
    }

    const idx = queueIndexRef.current;
    const prevIdx = idx - 1 >= 0 ? idx - 1 : list.length - 1;
    void loadAndPlayIndex(prevIdx, list);
  }, [loadAndPlayIndex, notifyTimeSubscribers]);

  const resumePlayback = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) {
      if (queueRef.current.length > 0) {
        await loadAndPlayIndex(0, queueRef.current);
      }
      return;
    }

    const graph = ensureAudioGraph();

    if (activeEngineRef.current === "youtube-iframe") {
      if (!ytPlayerRef.current || !ytReadyRef.current) {
        await loadAndPlayIndex(Math.max(0, queueIndexRef.current), queueRef.current);
        return;
      }
      ytPlayerRef.current.unMute();
      ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
      ytPlayerRef.current.playVideo();
      setIsPlaying(true);
      return;
    }

    const activeAudio =
      activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;

    if (!activeAudio.src) {
      await loadAndPlayIndex(Math.max(0, queueIndexRef.current), queueRef.current);
      return;
    }

    if (activeEngineRef.current === "cors-audio") {
      ensureAudioGraph();
    } else {
      activeAudio.volume = settingsRef.current.volume;
    }
    setIsPlaying(true);
    try {
      await activeAudio.play();
      setPlaybackError(null);
    } catch {
      reportStreamUnavailable(
        playbackSessionRef.current,
        "Stream gagal diputar. Pilih lagu lain."
      );
    }
  }, [ensureAudioGraph, loadAndPlayIndex, reportStreamUnavailable]);

  const pausePlayback = useCallback(() => {
    if (activeEngineRef.current === "youtube-iframe") {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }
      setIsPlaying(false);
      return;
    }

    const graph = graphRef.current;
    const activeAudio =
      activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;
    activeAudio.pause();
    setIsPlaying(false);
  }, []);

  const togglePlayPause = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) {
      if (queueRef.current.length > 0) {
        await loadAndPlayIndex(0, queueRef.current);
      }
      return;
    }

    if (activeEngineRef.current === "youtube-iframe") {
      if (isPlayingRef.current) {
        pausePlayback();
      } else {
        await resumePlayback();
      }
      return;
    }

    const graph = graphRef.current;
    const activeAudio =
      activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;

    if (!activeAudio.src || activeAudio.paused) {
      await resumePlayback();
    } else {
      pausePlayback();
    }
  }, [loadAndPlayIndex, pausePlayback, resumePlayback]);

  const syncMediaSessionPosition = useCallback((pos: number, dur: number) => {
    if (!("mediaSession" in navigator) || typeof navigator.mediaSession.setPositionState !== "function") {
      return;
    }
    if (!Number.isFinite(dur) || dur <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: dur,
        playbackRate: 1,
        position: Math.max(0, Math.min(pos, dur)),
      });
    } catch {
      // ignore transient position errors
    }
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      const track = currentTrackRef.current;
      if (!track) return;

      if (activeEngineRef.current === "youtube-iframe") {
        const maxD = durationRef.current || track.duration || seconds;
        const clamped = Math.max(0, Math.min(seconds, maxD > 0 ? maxD : seconds));
        notifyTimeSubscribers(clamped);
        syncMediaSessionPosition(clamped, maxD);
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(clamped, true);
        }
        return;
      }

      const graph = graphRef.current;
      const activeAudio =
        activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;

      const audioDur =
        Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
          ? activeAudio.duration
          : durationRef.current || track.duration || seconds;
      const clamped = Math.max(0, Math.min(seconds, audioDur > 0 ? audioDur : seconds));
      notifyTimeSubscribers(clamped, audioDur);
      syncMediaSessionPosition(clamped, audioDur);

      try {
        activeAudio.currentTime = clamped;
      } catch {
        // ignore if media not yet seekable
      }
    },
    [notifyTimeSubscribers, syncMediaSessionPosition]
  );

  // Unified HTML5 <audio> event bindings for singleton elements
  useEffect(() => {
    const graph = graphRef.current;
    const bindListeners = (audio: HTMLAudioElement, engineName: ActiveEngine) => {
      const onTimeUpdate = () => {
        if (activeEngineRef.current !== engineName) return;
        const t = audio.currentTime || 0;
        if (t > 0.15) clearStreamWatchdog();
        const d =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : durationRef.current;
        notifyTimeSubscribers(t, d);
      };

      const onLoadedMeta = () => {
        if (activeEngineRef.current !== engineName) return;
        clearStreamWatchdog();
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          durationRef.current = audio.duration;
          setDuration(audio.duration);
          notifyTimeSubscribers(audio.currentTime || 0, audio.duration);
        }
      };

      const onEnded = () => {
        if (activeEngineRef.current !== engineName) return;
        advanceTrack(true);
      };

      const onPlaying = () => {
        if (activeEngineRef.current !== engineName) return;
        clearStreamWatchdog();
        setIsPlaying(true);
        setIsLoadingTrack(false);
        setPlaybackError(null);
      };

      const onPause = () => {
        if (activeEngineRef.current !== engineName) return;
        // Respect explicit user/system pauses, ignoring transient loading pauses
        if (!isLoadingTrackRef.current) {
          setIsPlaying(false);
        }
      };

      const onError = () => {
        if (activeEngineRef.current !== engineName) return;
        // While tryPlayHtmlAudioCandidate / startStreamAudioSync is loading, let async failover handle it
        if (isLoadingTrackRef.current) return;

        if (engineName === "cors-audio" && audio.src && !audio.src.startsWith("blob:")) {
          activeEngineRef.current = "fallback-audio";
          const fb = graph.fallbackAudio;
          fb.volume = settingsRef.current.volume;
          fb.src = audio.src;
          fb.load();
          fb.currentTime = 0;
          void (async () => {
            try {
              await fb.play();
              clearStreamWatchdog();
              setIsPlaying(true);
              setIsLoadingTrack(false);
              setPlaybackError(null);
            } catch {
              reportStreamUnavailable(
                playbackSessionRef.current,
                "Stream gagal dimuat atau diblokir sumber."
              );
            }
          })();
          return;
        }
        reportStreamUnavailable(
          playbackSessionRef.current,
          "Gagal memuat stream audio lagu ini."
        );
      };

      audio.addEventListener("timeupdate", onTimeUpdate);
      audio.addEventListener("loadedmetadata", onLoadedMeta);
      audio.addEventListener("durationchange", onLoadedMeta);
      audio.addEventListener("ended", onEnded);
      audio.addEventListener("playing", onPlaying);
      audio.addEventListener("pause", onPause);
      audio.addEventListener("error", onError);

      return () => {
        audio.removeEventListener("timeupdate", onTimeUpdate);
        audio.removeEventListener("loadedmetadata", onLoadedMeta);
        audio.removeEventListener("durationchange", onLoadedMeta);
        audio.removeEventListener("ended", onEnded);
        audio.removeEventListener("playing", onPlaying);
        audio.removeEventListener("pause", onPause);
        audio.removeEventListener("error", onError);
      };
    };

    const unbindCors = bindListeners(graph.corsAudio, "cors-audio");
    const unbindFallback = bindListeners(graph.fallbackAudio, "fallback-audio");
    const onYtEnded = () => advanceTrack(true);
    window.addEventListener("aura-track-ended", onYtEnded);

    return () => {
      unbindCors();
      unbindFallback();
      window.removeEventListener("aura-track-ended", onYtEnded);
    };
  }, [advanceTrack, clearStreamWatchdog, notifyTimeSubscribers, reportStreamUnavailable]);

  // Smooth 180ms progress & timer loop across active HTML5 audio & YouTube engines
  useEffect(() => {
    if (!isPlaying) return;

    const timer = setInterval(() => {
      if (activeEngineRef.current === "youtube-iframe") {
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
        return;
      }

      const graph = graphRef.current;
      const activeAudio =
        activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;
      if (!activeAudio.paused) {
        const d =
          Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
            ? activeAudio.duration
            : durationRef.current;
        if (d > 0 && Math.abs(d - durationRef.current) > 0.25) {
          durationRef.current = d;
          setDuration(d);
        }
        notifyTimeSubscribers(activeAudio.currentTime || 0, d);
      }
    }, 180);

    return () => clearInterval(timer);
  }, [isPlaying, notifyTimeSubscribers]);

  // Preload official YouTube IFrame API early & keep root <audio> elements anchored in document.body
  useEffect(() => {
    const graph = graphRef.current;
    if (document.body) {
      if (!graph.corsAudio.isConnected) document.body.appendChild(graph.corsAudio);
      if (!graph.fallbackAudio.isConnected) document.body.appendChild(graph.fallbackAudio);
    }

    if (
      typeof document !== "undefined" &&
      !window.YT?.Player &&
      !document.querySelector('script[src*="youtube.com/iframe_api"]')
    ) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      document.head.appendChild(tag);
    }

    const onVisibilityChange = () => {
      if (isPlayingRef.current && graph.audioCtx && graph.audioCtx.state === "suspended") {
        void graph.audioCtx.resume().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  // HTML5 Media Session API (Lock Screen + Notification + TWS Headset Controls)
  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentTrack) return;

    const rawArt = currentTrack.coverUrl || "/pwa-512x512.png";
    let resolvedArt = rawArt;
    if (!/^https?:|^data:|^blob:/i.test(rawArt)) {
      try {
        resolvedArt = new URL(rawArt, window.location.origin).href;
      } catch {
        resolvedArt = rawArt;
      }
    }
    const fallbackPwaIcon = new URL("/pwa-512x512.png", window.location.origin).href;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || "Sonus",
        artwork: [
          { src: resolvedArt, sizes: "96x96" },
          { src: resolvedArt, sizes: "192x192" },
          { src: resolvedArt, sizes: "256x256" },
          { src: resolvedArt, sizes: "512x512" },
          { src: fallbackPwaIcon, sizes: "512x512", type: "image/png" },
        ],
      });
    } catch {
      // ignore unsupported artwork
    }

    try {
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // ignore unsupported playbackState
    }

    const safeHandler = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // ignore unsupported action
      }
    };

    safeHandler("play", () => {
      void resumePlayback();
    });
    safeHandler("pause", () => {
      pausePlayback();
    });
    safeHandler("stop", () => {
      pausePlayback();
      seekTo(0);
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
      const cap = durationRef.current > 0 ? durationRef.current : currentTimeRef.current + 10;
      seekTo(Math.min(cap, currentTimeRef.current + (details.seekOffset || 10)));
    });
  }, [currentTrack, isPlaying, resumePlayback, pausePlayback, prevTrack, nextTrack, seekTo]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentTrack || !duration || duration <= 0) return;
    const updatePosition = () => {
      syncMediaSessionPosition(currentTimeRef.current, duration);
    };
    updatePosition();
    const timer = isPlaying ? setInterval(updatePosition, 1000) : null;
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [currentTrack, duration, isPlaying, syncMediaSessionPosition]);

  useEffect(() => {
    if (sleepRemaining === null) return;
    const graph = graphRef.current;
    if (sleepRemaining <= 0) {
      if (isPlaying) {
        pausePlayback();
      }
      if (graph.gainNode) {
        graph.gainNode.gain.value = settingsRef.current.volume;
      }
      graph.fallbackAudio.volume = settingsRef.current.volume;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
        } catch {
          // ignore
        }
      }
      setSleepRemaining(null);
      setSleepTotalMinutes(null);
      return;
    }

    if (sleepRemaining <= 3) {
      const fadedVol = settingsRef.current.volume * (sleepRemaining / 4);
      if (graph.gainNode) {
        graph.gainNode.gain.value = fadedVol;
      }
      graph.fallbackAudio.volume = fadedVol;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(fadedVol * 100));
        } catch {
          // ignore
        }
      }
    }

    const id = setTimeout(() => {
      setSleepRemaining((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(id);
  }, [sleepRemaining, isPlaying, pausePlayback]);

  const setSleepTimer = useCallback((minutes: number | null) => {
    const graph = graphRef.current;
    setSleepAtTrackEndState(false);
    sleepAtTrackEndRef.current = false;
    if (minutes === null) {
      setSleepRemaining(null);
      setSleepTotalMinutes(null);
      if (graph.gainNode) {
        graph.gainNode.gain.value = settingsRef.current.volume;
      }
      graph.fallbackAudio.volume = settingsRef.current.volume;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
        } catch {
          // ignore
        }
      }
      return;
    }
    setSleepTotalMinutes(minutes);
    setSleepRemaining(minutes * 60);
  }, []);

  const setSleepAtTrackEnd = useCallback((enabled: boolean) => {
    const graph = graphRef.current;
    if (enabled) {
      setSleepRemaining(null);
      setSleepTotalMinutes(null);
      if (graph.gainNode) {
        graph.gainNode.gain.value = settingsRef.current.volume;
      }
      graph.fallbackAudio.volume = settingsRef.current.volume;
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
        } catch {
          // ignore
        }
      }
    }
    sleepAtTrackEndRef.current = enabled;
    setSleepAtTrackEndState(enabled);
  }, []);

  const toggleCampurMode = useCallback(() => {
    const next = !campurModeRef.current;
    campurModeRef.current = next;
    setCampurMode(next);
    if (next && currentTrackRef.current) {
      smartRadioSeedRef.current = currentTrackRef.current;
      void refillSmartRadioIfNeeded(currentTrackRef.current, queueRef.current, false);
    }
  }, [refillSmartRadioIfNeeded]);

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

  const reorderQueue = useCallback((fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setQueue((prev) => {
      if (
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= prev.length ||
        toIdx >= prev.length
      ) {
        return prev;
      }
      const curPlayingId = prev[queueIndexRef.current]?.id;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      if (curPlayingId) {
        const newActiveIdx = copy.findIndex((t) => t.id === curPlayingId);
        if (newActiveIdx >= 0) {
          queueIndexRef.current = newActiveIdx;
          setQueueIndex(newActiveIdx);
        }
      }
      queueRef.current = copy;
      return copy;
    });
  }, []);

  const clearUpcomingQueue = useCallback(() => {
    setQueue((prev) => {
      const idx = queueIndexRef.current;
      if (idx < 0 || idx >= prev.length) return [];
      const sliced = prev.slice(0, idx + 1);
      queueRef.current = sliced;
      return sliced;
    });
  }, []);

  const clearPlayHistory = useCallback(() => {
    setPlayHistory([]);
  }, []);

  const setQueueTracks = useCallback(
    (tracks: Track[], autoplay = false) => {
      smartRadioSeedRef.current = null;
      setQueue(tracks);
      queueRef.current = tracks;
      if (tracks.length > 0) {
        if (autoplay) {
          void loadAndPlayIndex(0, tracks);
        } else {
          setQueueIndex((prev) => (prev < 0 ? 0 : Math.min(prev, tracks.length - 1)));
        }
      } else {
        setQueueIndex(-1);
      }
    },
    [loadAndPlayIndex]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      const next = { ...settingsRef.current, volume: clamped };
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
        bassBoost:
          preset === "Deep Bass" || preset === "Bass & Treble"
            ? true
            : preset === "Flat"
            ? false
            : settingsRef.current.bassBoost,
        bassBoostAmount:
          preset === "Deep Bass"
            ? 75
            : preset === "Bass & Treble"
            ? 55
            : preset === "Flat"
            ? 0
            : settingsRef.current.bassBoostAmount,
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
    const nextEnabled = !settingsRef.current.bassBoost;
    const next: AudioSettings = {
      ...settingsRef.current,
      bassBoost: nextEnabled,
      bassBoostAmount: nextEnabled
        ? Math.max(60, settingsRef.current.bassBoostAmount || 65)
        : 0,
    };
    syncDSPToSettings(next);
    persistSettings(next);
  }, [ensureAudioGraph, persistSettings, syncDSPToSettings]);

  const updateSettings = useCallback(
    (patch: Partial<AudioSettings>) => {
      ensureAudioGraph();
      const next: AudioSettings = {
        ...settingsRef.current,
        ...patch,
      };
      if (typeof patch.bassBoostAmount === "number") {
        next.bassBoost = patch.bassBoostAmount > 0;
      }
      syncDSPToSettings(next);
      persistSettings(next);
    },
    [ensureAudioGraph, persistSettings, syncDSPToSettings]
  );

  const resetDSPSettings = useCallback(() => {
    ensureAudioGraph();
    const next: AudioSettings = {
      ...settingsRef.current,
      eqPreset: "Flat",
      eqBands: [0, 0, 0, 0, 0],
      bassBoost: false,
      bassBoostAmount: 0,
      subBassPunch: 0,
      trebleClarity: 0,
      vocalBoost: 0,
      autoNormalize: false,
      crossfadeSeconds: 0,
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
    playHistory,
    isPlaying,
    isUsingIframe,
    audioMode,
    audioStatusReason,
    duration,
    isLoadingTrack,
    playbackError,
    ambientColor,
    ambientPalette,
    settings,
    sleepRemaining,
    sleepTotalMinutes,
    sleepAtTrackEnd,
    campurMode,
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
    reorderQueue,
    clearUpcomingQueue,
    clearPlayHistory,
    setQueueTracks,
    setVolume,
    toggleShuffle,
    cycleRepeatMode,
    toggleCampurMode,
    setEQPreset,
    setEQBand,
    toggleBassBoost,
    updateSettings,
    resetDSPSettings,
    toggleVisualizer,
    setSleepTimer,
    setSleepAtTrackEnd,
  };
}
