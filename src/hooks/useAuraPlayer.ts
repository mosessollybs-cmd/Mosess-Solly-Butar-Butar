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
import { fetchSmartRadioTracks, resolveFullTrackStream } from "../services/musicApi";
import { WebAudioFallbackSynth } from "../services/synthFallback";

export const EQ_PRESETS: Record<Exclude<EQPresetName, "Custom">, EQBands> = {
  Flat: [0, 0, 0, 0, 0],
  "Bass Boost": [6.5, 4.0, 0, 1.0, 2.0],
  "Vocal Clear": [-2.0, 1.0, 4.5, 5.0, 2.0],
  "Night Calm": [-3.0, -1.0, 1.5, -1.5, -4.0],
};

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export type AudioPlaybackMode = "stream" | "local" | "youtube" | "synth-fallback";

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

type ActiveEngine = "cors-audio" | "fallback-audio" | "youtube-iframe" | "synth-fallback";

export interface PlayTrackOptions {
  smartRadio?: boolean;
}

interface SingletonAudioGraph {
  corsAudio: HTMLAudioElement;
  fallbackAudio: HTMLAudioElement;
  audioCtx: AudioContext | null;
  sourceNode: MediaElementAudioSourceNode | null;
  eqFilters: BiquadFilterNode[];
  bassFilter: BiquadFilterNode | null;
  analyser: AnalyserNode | null;
  gainNode: GainNode | null;
  currentObjectUrl: string | null;
  synth: WebAudioFallbackSynth;
}

let singletonGraph: SingletonAudioGraph | null = null;

function getSingletonGraph(): SingletonAudioGraph {
  if (!singletonGraph) {
    const corsAudio = new Audio();
    corsAudio.preload = "auto";
    corsAudio.crossOrigin = "anonymous";

    const fallbackAudio = new Audio();
    fallbackAudio.preload = "auto";

    singletonGraph = {
      corsAudio,
      fallbackAudio,
      audioCtx: null,
      sourceNode: null,
      eqFilters: [],
      bassFilter: null,
      analyser: null,
      gainNode: null,
      currentObjectUrl: null,
      synth: new WebAudioFallbackSynth(),
    };
  }
  return singletonGraph;
}

function syncGraphParameters(graph: SingletonAudioGraph, next: AudioSettings) {
  const ctx = graph.audioCtx;
  const now = ctx ? ctx.currentTime : 0;

  graph.eqFilters.forEach((filter, idx) => {
    const target = next.eqBands[idx] ?? 0;
    if (ctx && typeof filter.gain.setTargetAtTime === "function") {
      filter.gain.setTargetAtTime(target, now, 0.012);
    } else {
      filter.gain.value = target;
    }
  });

  if (graph.bassFilter) {
    const bassGain = next.bassBoost ? 7.5 : 0;
    if (ctx && typeof graph.bassFilter.gain.setTargetAtTime === "function") {
      graph.bassFilter.gain.setTargetAtTime(bassGain, now, 0.012);
    } else {
      graph.bassFilter.gain.value = bassGain;
    }
  }

  if (graph.gainNode) {
    if (ctx && typeof graph.gainNode.gain.setTargetAtTime === "function") {
      graph.gainNode.gain.setTargetAtTime(next.volume, now, 0.012);
    } else {
      graph.gainNode.gain.value = next.volume;
    }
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

    const bassBoost = ctx.createBiquadFilter();
    bassBoost.type = "lowshelf";
    bassBoost.frequency.value = 85;
    bassBoost.gain.value = currentSettings.bassBoost ? 7.5 : 0;
    graph.bassFilter = bassBoost;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.78;
    graph.analyser = analyser;

    const gain = ctx.createGain();
    gain.gain.value = currentSettings.volume;
    graph.gainNode = gain;

    let prev: AudioNode = source;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(bassBoost);
    bassBoost.connect(analyser);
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
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [audioMode, setAudioMode] = useState<AudioPlaybackMode>("stream");
  const [audioStatusReason, setAudioStatusReason] = useState<string | null>(null);
  const [ambientColor, setAmbientColor] = useState<string>("#1E3A2F");
  const [sleepRemaining, setSleepRemaining] = useState<number | null>(null);
  const [sleepTotalMinutes, setSleepTotalMinutes] = useState<number | null>(null);
  const [isUsingIframe, setIsUsingIframe] = useState(false);

  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const lastSynthTickRef = useRef<number>(0);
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
  const pendingYtIdRef = useRef<string | null>(null);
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

  const stopOtherEngines = useCallback((except: ActiveEngine) => {
    const graph = graphRef.current;
    if (except !== "synth-fallback") {
      graph.synth.stop();
    }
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

  /**
   * Guaranteed Musical Fallback Engine via Web Audio API:
   * Activates automatically whenever an external stream times out (>3s), fails CORS,
   * rejects autoplay, or cannot be loaded — ensuring sound, EQ, visualizer, and timer never stall!
   */
  const activateSynthFallback = useCallback(
    (session: number, reason: string) => {
      if (session !== playbackSessionRef.current) return;
      clearStreamWatchdog();

      const graph = ensureAudioGraph();
      activeEngineRef.current = "synth-fallback";
      stopOtherEngines("synth-fallback");
      setIsUsingIframe(false);
      setIsLoadingTrack(false);
      setIsPlaying(true);
      setAudioMode("synth-fallback");
      setAudioStatusReason(reason);
      setPlaybackError(`Mode Audio Cadangan Aktif: ${reason}`);

      const trackDur = currentTrackRef.current?.duration;
      if (durationRef.current <= 0) {
        const safeDur = trackDur && trackDur >= 60 ? trackDur : 210;
        durationRef.current = safeDur;
        setDuration(safeDur);
      }

      lastSynthTickRef.current = performance.now();
      const entryNode = graph.eqFilters[0] || graph.analyser || graph.audioCtx?.destination;
      if (graph.audioCtx && entryNode) {
        graph.synth.start(graph.audioCtx, entryNode);
      }
    },
    [clearStreamWatchdog, ensureAudioGraph, stopOtherEngines]
  );

  const ensureYouTubePlayer = useCallback(
    (videoIdToPlay: string, session: number) => {
      clearStreamWatchdog();
      pendingYtIdRef.current = videoIdToPlay;
      activeEngineRef.current = "youtube-iframe";
      setIsUsingIframe(true);
      setAudioMode("youtube");
      setAudioStatusReason("Stream Full Track (YouTube Player)");

      // 3.5-second safety timeout so YouTube embed blocks/auto-pause never stall playback
      streamWatchdogRef.current = window.setTimeout(() => {
        if (
          session === playbackSessionRef.current &&
          activeEngineRef.current === "youtube-iframe" &&
          currentTimeRef.current < 0.25
        ) {
          activateSynthFallback(
            session,
            "Stream embed diblokir atau lambat merespons (>3 dtk)"
          );
        }
      }, 3500);

      const createPlayer = () => {
        if (!ytContainerRef.current || !window.YT?.Player) return;
        if (ytPlayerRef.current) {
          if (ytReadyRef.current && pendingYtIdRef.current) {
            try {
              ytPlayerRef.current.loadVideoById(pendingYtIdRef.current);
              ytPlayerRef.current.setVolume(Math.round(settingsRef.current.volume * 100));
            } catch {
              activateSynthFallback(session, "Pemutar YouTube tidak merespons");
            }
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
                clearStreamWatchdog();
                setIsPlaying(true);
                setIsLoadingTrack(false);
                setPlaybackError(null);
                setAudioMode("youtube");
                setAudioStatusReason(null);
                const dur = event.target.getDuration();
                if (dur > 0) {
                  durationRef.current = dur;
                  setDuration(dur);
                  notifyTimeSubscribers(event.target.getCurrentTime() || 0, dur);
                }
              } else if (state === YTState.PAUSED) {
                // Only reflect manual pause after playback has actually begun
                if (currentTimeRef.current > 0.3) {
                  setIsPlaying(false);
                }
              } else if (state === YTState.BUFFERING) {
                setIsLoadingTrack(true);
              } else if (state === YTState.ENDED) {
                window.dispatchEvent(new CustomEvent("aura-track-ended"));
              }
            },
            onError: () => {
              if (activeEngineRef.current !== "youtube-iframe") return;
              activateSynthFallback(
                playbackSessionRef.current,
                "Video stream tidak mengizinkan pemutaran eksternal"
              );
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
        tag.onerror = () => {
          if (session === playbackSessionRef.current) {
            activateSynthFallback(session, "Gagal memuat pemutar eksternal");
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
    [activateSynthFallback, clearStreamWatchdog, notifyTimeSubscribers]
  );

  /**
   * Plays an online full stream URL with strict 3s load timeout, safe try/catch play(),
   * non-CORS retry, and instant Web Audio synth fallback if blocked/failed.
   */
  const startStreamAudioSync = useCallback(
    async (streamUrl: string, session: number) => {
      clearStreamWatchdog();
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

      // 3-second timeout: if external stream stalls or gets blocked, immediately switch to fallback synth
      streamWatchdogRef.current = window.setTimeout(() => {
        if (session === playbackSessionRef.current && currentTimeRef.current < 0.25) {
          activateSynthFallback(session, "Stream eksternal timeout (>3 dtk)");
        }
      }, 3000);

      corsAudio.pause();
      corsAudio.src = streamUrl;
      corsAudio.currentTime = 0;

      try {
        await corsAudio.play();
        if (session !== playbackSessionRef.current) return;
        clearStreamWatchdog();
        setIsPlaying(true);
        setIsLoadingTrack(false);
        setPlaybackError(null);
        setAudioMode("stream");
        setAudioStatusReason(null);
        if (Number.isFinite(corsAudio.duration) && corsAudio.duration > 0) {
          durationRef.current = corsAudio.duration;
          setDuration(corsAudio.duration);
        }
        return;
      } catch {
        if (session !== playbackSessionRef.current) return;
      }

      // Retry once via non-CORS fallbackAudio in case external host lacks CORS headers
      activeEngineRef.current = "fallback-audio";
      stopOtherEngines("fallback-audio");
      const fb = graph.fallbackAudio;
      fb.volume = settingsRef.current.volume;
      fb.src = streamUrl;
      fb.currentTime = 0;

      try {
        await fb.play();
        if (session !== playbackSessionRef.current) return;
        clearStreamWatchdog();
        setIsPlaying(true);
        setIsLoadingTrack(false);
        setPlaybackError(null);
        setAudioMode("stream");
        setAudioStatusReason("Direct Audio (Non-CORS)");
      } catch {
        if (session !== playbackSessionRef.current) return;
        activateSynthFallback(session, "Stream gagal dimuat atau diblokir CORS/Autoplay");
      }
    },
    [activateSynthFallback, clearStreamWatchdog, ensureAudioGraph, stopOtherEngines]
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
          ctrl.signal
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
      const session = ++playbackSessionRef.current;
      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
      }
      const abortCtrl = new AbortController();
      activeFetchAbortRef.current = abortCtrl;

      // Immediately update active track, set isPlaying = true, and initialize timer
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
            activateSynthFallback(session, "File lokal hilang — memakai audio cadangan");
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
          activateSynthFallback(session, "Format audio lokal tidak didukung browser");
        }
        return;
      }

      // 2. Direct Full-Duration Online Stream (Audius MP3 FULL / direct audio URL)
      if (track.streamUrl && !/audio-ssl\.itunes\.apple\.com/i.test(track.streamUrl)) {
        void startStreamAudioSync(track.streamUrl, session);
        return;
      }

      // 3. Offline & online track without cached stream -> instant synth fallback so timer & sound work offline too!
      if (!navigator.onLine) {
        activateSynthFallback(session, "Perangkat sedang offline");
        return;
      }

      // 4. Resolve full stream (Audius first -> Piped/YouTube) with strict 3-second race timeout
      try {
        const resolved = await Promise.race<Track | null>([
          resolveFullTrackStream(track, abortCtrl.signal),
          new Promise<null>((resolve) => {
            window.setTimeout(() => resolve(null), 3000);
          }),
        ]);
        if (session !== playbackSessionRef.current || abortCtrl.signal.aborted) return;

        if (resolved?.streamUrl) {
          const nextList = [...list];
          nextList[idx] = resolved;
          setQueue(nextList);
          queueRef.current = nextList;
          void startStreamAudioSync(resolved.streamUrl, session);
          return;
        }

        if (resolved?.youtubeId || track.youtubeId) {
          const vid = (resolved?.youtubeId || track.youtubeId)!;
          stopOtherEngines("youtube-iframe");
          ensureYouTubePlayer(vid, session);
          return;
        }
      } catch {
        if (abortCtrl.signal.aborted || session !== playbackSessionRef.current) return;
      }

      activateSynthFallback(session, "Stream eksternal tidak tersedia atau timeout (>3 dtk)");
    },
    [
      activateSynthFallback,
      clearStreamWatchdog,
      ensureAudioGraph,
      ensureYouTubePlayer,
      notifyTimeSubscribers,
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
      const list = queueRef.current;
      if (list.length === 0) return;

      const repeat = settingsRef.current.repeatMode;
      const shuffle = settingsRef.current.shuffle;
      const idx = queueIndexRef.current;

      if (fromAutoEnded && repeat === "one" && idx >= 0) {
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
        if (smartRadioSeedRef.current && nextIdx >= list.length - 2) {
          void refillSmartRadioIfNeeded(list[nextIdx], list, false);
        }
      } else if (smartRadioSeedRef.current) {
        const lastTrack = list[list.length - 1] || smartRadioSeedRef.current;
        void refillSmartRadioIfNeeded(lastTrack, list, true);
      } else if (repeat === "all" || !fromAutoEnded) {
        void loadAndPlayIndex(0, list);
      } else {
        setIsPlaying(false);
        graphRef.current.synth.stop();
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
      } else if (activeEngineRef.current !== "synth-fallback") {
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

  const togglePlayPause = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) {
      if (queueRef.current.length > 0) {
        await loadAndPlayIndex(0, queueRef.current);
      }
      return;
    }

    const graph = ensureAudioGraph();

    if (activeEngineRef.current === "synth-fallback") {
      if (isPlayingRef.current) {
        graph.synth.stop();
        setIsPlaying(false);
      } else {
        lastSynthTickRef.current = performance.now();
        const entryNode = graph.eqFilters[0] || graph.analyser || graph.audioCtx?.destination;
        if (graph.audioCtx && entryNode) {
          graph.synth.start(graph.audioCtx, entryNode);
        }
        setIsPlaying(true);
      }
      return;
    }

    if (activeEngineRef.current === "youtube-iframe") {
      if (!ytPlayerRef.current || !ytReadyRef.current) {
        activateSynthFallback(playbackSessionRef.current, "Pemutar eksternal belum siap");
        return;
      }
      if (isPlayingRef.current) {
        ytPlayerRef.current.pauseVideo();
        setIsPlaying(false);
      } else {
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      }
      return;
    }

    const activeAudio =
      activeEngineRef.current === "fallback-audio" ? graph.fallbackAudio : graph.corsAudio;

    if (!activeAudio.src) {
      await loadAndPlayIndex(Math.max(0, queueIndexRef.current), queueRef.current);
      return;
    }

    if (activeAudio.paused) {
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
        activateSynthFallback(
          playbackSessionRef.current,
          "Browser memblokir pemutaran stream — beralih ke audio cadangan"
        );
      }
    } else {
      activeAudio.pause();
      setIsPlaying(false);
    }
  }, [activateSynthFallback, ensureAudioGraph, loadAndPlayIndex]);

  const seekTo = useCallback(
    (seconds: number) => {
      const track = currentTrackRef.current;
      if (!track) return;

      if (activeEngineRef.current === "synth-fallback") {
        const maxD = durationRef.current || track.duration || 210;
        const clamped = Math.max(0, Math.min(seconds, maxD));
        lastSynthTickRef.current = performance.now();
        notifyTimeSubscribers(clamped, maxD);
        return;
      }

      if (activeEngineRef.current === "youtube-iframe") {
        const maxD = durationRef.current || track.duration || seconds;
        const clamped = Math.max(0, Math.min(seconds, maxD > 0 ? maxD : seconds));
        notifyTimeSubscribers(clamped);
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

      try {
        activeAudio.currentTime = clamped;
      } catch {
        // ignore if media not yet seekable
      }
    },
    [notifyTimeSubscribers]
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
        // Ignore initial paused state while still buffering first frame
        if (!isLoadingTrackRef.current && currentTimeRef.current > 0.15) {
          setIsPlaying(false);
        }
      };

      const onError = () => {
        if (activeEngineRef.current !== engineName) return;
        if (engineName === "cors-audio" && audio.src && !audio.src.startsWith("blob:")) {
          // Try silent non-CORS retry before synth fallback
          activeEngineRef.current = "fallback-audio";
          const fb = graph.fallbackAudio;
          fb.volume = settingsRef.current.volume;
          fb.src = audio.src;
          fb.currentTime = 0;
          void (async () => {
            try {
              await fb.play();
              clearStreamWatchdog();
              setIsPlaying(true);
              setIsLoadingTrack(false);
              setPlaybackError(null);
            } catch {
              activateSynthFallback(
                playbackSessionRef.current,
                "Stream diblokir CORS atau URL tidak dapat diputar"
              );
            }
          })();
          return;
        }
        activateSynthFallback(
          playbackSessionRef.current,
          "Gagal memuat file stream audio eksternal"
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
  }, [activateSynthFallback, advanceTrack, clearStreamWatchdog, notifyTimeSubscribers]);

  // Guaranteed smooth 180ms progress & timer loop across ALL engines (including synth-fallback)
  useEffect(() => {
    if (!isPlaying) return;
    lastSynthTickRef.current = performance.now();

    const timer = setInterval(() => {
      const now = performance.now();
      const deltaSec = Math.max(0, (now - lastSynthTickRef.current) / 1000);
      lastSynthTickRef.current = now;

      if (activeEngineRef.current === "synth-fallback") {
        const dur = durationRef.current || currentTrackRef.current?.duration || 210;
        const nextTime = currentTimeRef.current + deltaSec;
        if (nextTime >= dur) {
          notifyTimeSubscribers(dur, dur);
          advanceTrack(true);
        } else {
          notifyTimeSubscribers(nextTime, dur);
        }
        return;
      }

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
  }, [advanceTrack, isPlaying, notifyTimeSubscribers]);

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
      // ignore unsupported artwork
    }

    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";

    const safeHandler = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // ignore unsupported action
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
        // ignore transient position errors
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
    const graph = graphRef.current;
    if (sleepRemaining <= 0) {
      if (isPlaying) {
        void togglePlayPause();
      }
      if (graph.gainNode) {
        graph.gainNode.gain.value = settingsRef.current.volume;
      }
      graph.fallbackAudio.volume = settingsRef.current.volume;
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
    }

    const id = setTimeout(() => {
      setSleepRemaining((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(id);
  }, [sleepRemaining, isPlaying, togglePlayPause]);

  const setSleepTimer = useCallback((minutes: number | null) => {
    const graph = graphRef.current;
    if (minutes === null) {
      setSleepRemaining(null);
      setSleepTotalMinutes(null);
      if (graph.gainNode) {
        graph.gainNode.gain.value = settingsRef.current.volume;
      }
      graph.fallbackAudio.volume = settingsRef.current.volume;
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
    audioMode,
    audioStatusReason,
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
