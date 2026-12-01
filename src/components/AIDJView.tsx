import React, { memo, useState } from "react";
import { Cpu, Loader2, Play, Send, Sparkles, WifiOff } from "lucide-react";
import type {
  AIDJMessage,
  AIOnlineRecommendation,
  EQPresetName,
  Track,
} from "../types/music";
import { runOfflineMoodDJ } from "../services/audioAnalyzer";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { searchFullTracks } from "../services/musicApi";
import type { PlayTrackOptions } from "../hooks/useAuraPlayer";
import moodCalmNight from "../assets/images/mood_calm_night_1795856990767.jpg";
import moodFocusStudio from "../assets/images/mood_focus_studio_1795856992049.jpg";
import moodBeatPulse from "../assets/images/mood_beat_pulse_1795856991767.jpg";

interface AIDJViewProps {
  localTracks: Track[];
  onPlayTrack: (track: Track, queue?: Track[], options?: PlayTrackOptions) => void;
  onApplyEQPreset: (preset: Exclude<EQPresetName, "Custom">) => void;
}

const QUICK_MOODS = [
  {
    label: "Adem & Santai",
    prompt: "Pilihin lagu yang adem dan santai buat pulang kerja bre",
    image: moodCalmNight,
  },
  {
    label: "Fokus Kerja",
    prompt: "Kasih playlist yang enak buat fokus kerja dan ngoding",
    image: moodFocusStudio,
  },
  {
    label: "Nge-Beat / Lari",
    prompt: "Kasih lagu nge-beat bertempo cepat buat olahraga lari",
    image: moodBeatPulse,
  },
  {
    label: "Galau Malam",
    prompt: "Lagu galau santai buat nemenin malam ini",
    image: moodCalmNight,
  },
];

const AIDJViewInner: React.FC<AIDJViewProps> = ({
  localTracks,
  onPlayTrack,
  onApplyEQPreset,
}) => {
  const isOnline = useOnlineStatus();
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [resolvingRecKey, setResolvingRecKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIDJMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      mode: isOnline ? "gemini" : "offline-analyzer",
      text: "Halo bre! Ceritain aja lagi pengen dengerin suasana apa — saya bakal racik lagu lokal dari BPM/energinya dan pilihin lagu original resmi yang paling pas buat kamu.",
      timestamp: Date.now(),
    },
  ]);

  const runOfflineFallback = (promptText: string) => {
    const result = runOfflineMoodDJ(promptText, localTracks);
    const msg: AIDJMessage = {
      id: `ai_${Date.now()}`,
      role: "assistant",
      mode: "offline-analyzer",
      moodLabel: result.moodLabel,
      eqSuggestion: result.eqSuggestion,
      text: result.reply,
      matchedTracks: result.matchedTracks,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, msg]);
    if (result.matchedTracks.length > 0) {
      onPlayTrack(result.matchedTracks[0], result.matchedTracks);
    }
  };

  const handleSend = async (customPrompt?: string) => {
    const promptText = (customPrompt ?? input).trim();
    if (!promptText || isLoading) return;

    setErrorMsg(null);
    const userMsg: AIDJMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      text: promptText,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!customPrompt) setInput("");

    if (!isOnline) {
      runOfflineFallback(promptText);
      return;
    }

    setIsLoading(true);
    try {
      const resp = await fetch("/api/ai-dj", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          localLibrary: localTracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            bpm: t.bpm || 0,
            energy: t.energy ?? 0.5,
          })),
        }),
      });

      const data = (await resp.json()) as {
        error?: string;
        reply?: string;
        moodLabel?: string;
        eqSuggestion?: EQPresetName;
        matchedLocalIds?: string[];
        onlineRecommendations?: AIOnlineRecommendation[];
      };

      if (!resp.ok) {
        throw new Error(data.error || "Layanan AI DJ tidak merespons.");
      }

      const matchedTracks = (data.matchedLocalIds || [])
        .map((id) => localTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));

      const rawEq = data.eqSuggestion as string | undefined;
      const normalizedEq: EQPresetName | undefined =
        rawEq === "Bass Boost"
          ? "Deep Bass"
          : rawEq === "Night Calm"
          ? "R&B / Hip-Hop"
          : data.eqSuggestion;

      const aiMsg: AIDJMessage = {
        id: `ai_${Date.now()}`,
        role: "assistant",
        mode: "gemini",
        moodLabel: data.moodLabel,
        eqSuggestion: normalizedEq,
        text: data.reply || "Ini racikan lagu original yang pas buat suasana kamu sekarang.",
        matchedTracks,
        onlineRecommendations: data.onlineRecommendations || [],
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghubungi AI DJ.");
    } finally {
      setIsLoading(false);
    }
  };

  const playRecommendation = async (rec: AIOnlineRecommendation, key: string) => {
    setResolvingRecKey(key);
    setErrorMsg(null);
    try {
      const q = `${rec.title} ${rec.artist}`.trim();
      const candidates = await searchFullTracks(q, 5);
      if (candidates.length === 0) {
        throw new Error(`Audio penuh untuk "${rec.title}" belum ditemukan.`);
      }
      const primary: Track = {
        ...candidates[0],
        bpm: rec.bpmEstimate || candidates[0].bpm,
        searchQuery: q,
      };
      onPlayTrack(primary, undefined, { smartRadio: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memutar rekomendasi");
    } finally {
      setResolvingRecKey(null);
    }
  };

  return (
    <div className="sonus-view-enter flex h-full min-h-[460px] flex-col space-y-4 pb-4">
      <div className="shrink-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-[#FAFAFA]">Sonus AI DJ</h1>
        <p className="text-xs text-[#A1A1AA]">
          Curator musik pintar bahasa sehari-hari untuk lagu original &amp; pustaka offline
        </p>
      </div>

      {/* Quick Mood Shortcuts */}
      <div className="grid shrink-0 grid-cols-2 md:grid-cols-4 gap-2">
        {QUICK_MOODS.map((mood) => (
          <button
            key={mood.label}
            type="button"
            disabled={isLoading}
            onClick={() => void handleSend(mood.prompt)}
            className="flex items-center gap-2.5 overflow-hidden rounded-xl bg-[#18181C]/78 border border-white/[0.08] pr-2.5 text-left transition-colors hover:bg-[#242429] disabled:opacity-50"
          >
            <img
              src={mood.image}
              alt={mood.label}
              loading="lazy"
              className="h-11 w-11 object-cover shrink-0"
            />
            <span className="truncate text-xs font-bold text-[#FAFAFA]">{mood.label}</span>
          </button>
        ))}
      </div>

      {/* Chat Stream */}
      <div className="aura-scroll flex-1 min-h-0 space-y-3 overflow-y-auto pr-1">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-2xl p-4 text-xs leading-relaxed ${
              msg.role === "user"
                ? "ml-8 bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] font-semibold text-white shadow-md shadow-[#FF6B35]/15"
                : "mr-4 bg-[#18181C]/78 border border-white/[0.08] text-neutral-100 backdrop-blur-md"
            }`}
          >
            {msg.role === "assistant" && (
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#FF6B35]">
                  {msg.mode === "offline-analyzer" ? (
                    <Cpu className="h-3.5 w-3.5" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {msg.mode === "offline-analyzer" ? "Audio Analyzer Offline" : "Sonus AI DJ"}
                  {msg.moodLabel ? ` · ${msg.moodLabel}` : ""}
                </span>

                {msg.eqSuggestion && msg.eqSuggestion !== "Custom" && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyEQPreset(msg.eqSuggestion as Exclude<EQPresetName, "Custom">)
                    }
                    className="font-semibold text-[#FF6B35] hover:underline whitespace-nowrap"
                  >
                    Pakai EQ {msg.eqSuggestion}
                  </button>
                )}
              </div>
            )}

            <p className="text-[13px]">{msg.text}</p>

            {msg.matchedTracks && msg.matchedTracks.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-white/[0.08] pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-300">
                    Cocok di Pustaka Lokal ({msg.matchedTracks.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onPlayTrack(msg.matchedTracks![0], msg.matchedTracks!)}
                    className="text-[11px] font-bold text-[#FF6B35] hover:underline"
                  >
                    Putar Semua
                  </button>
                </div>
                {msg.matchedTracks.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onPlayTrack(t, msg.matchedTracks)}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-[#242429] px-2.5 py-2 text-left hover:bg-white/[0.1] transition"
                  >
                    <img
                      src={t.coverUrl || DEFAULT_COVER_IMAGE}
                      alt={t.title}
                      loading="lazy"
                      className="h-9 w-9 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#FAFAFA]">{t.title}</p>
                      <p className="truncate tabular-nums text-[11px] text-[#A1A1AA]">
                        {t.artist} {t.bpm ? `· ${t.bpm} BPM` : ""}
                      </p>
                    </div>
                    <Play className="h-4 w-4 text-[#FF6B35] shrink-0" />
                  </button>
                ))}
              </div>
            )}

            {msg.onlineRecommendations && msg.onlineRecommendations.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-white/[0.08] pt-2.5">
                <span className="block text-[11px] font-bold text-neutral-300">
                  Racikan Lagu Original
                </span>
                {msg.onlineRecommendations.map((rec, idx) => {
                  const recKey = `${msg.id}_rec_${idx}`;
                  const busy = resolvingRecKey === recKey;
                  return (
                    <button
                      key={recKey}
                      type="button"
                      disabled={busy}
                      onClick={() => void playRecommendation(rec, recKey)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl bg-[#242429] px-3 py-2.5 text-left hover:bg-white/[0.1] transition disabled:opacity-50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[#FAFAFA]">
                          {rec.title} — {rec.artist}
                        </p>
                        <p className="truncate text-[11px] text-[#A1A1AA]">
                          {rec.vibe}
                          {rec.bpmEstimate ? ` · ~${rec.bpmEstimate} BPM` : ""}
                        </p>
                      </div>
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#FF6B35] shrink-0" />
                      ) : (
                        <Play className="h-4 w-4 text-[#FF6B35] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 rounded-xl bg-[#18181C]/78 border border-white/[0.08] px-4 py-3 text-xs text-neutral-300">
            <Loader2 className="h-4 w-4 animate-spin text-[#FF6B35]" />
            <span>Lagi nyariin lagu yang pas buat mood kamu...</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-amber-500/15 p-3 text-xs text-amber-200 space-y-2">
            <p>{errorMsg}</p>
            <button
              type="button"
              onClick={() => {
                const lastUser = [...messages].reverse().find((m) => m.role === "user");
                setErrorMsg(null);
                runOfflineFallback(lastUser?.text || "santai adem");
              }}
              className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
            >
              Analisis Pustaka Lokal (Offline)
            </button>
          </div>
        )}
      </div>

      {/* Chat Prompt Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex shrink-0 items-center gap-2 pt-1"
      >
        {!isOnline && (
          <span
            title="Mode Offline — memakai Audio Analyzer lokal"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#18181C] text-[#FF6B35] shrink-0"
          >
            <WifiOff className="h-4 w-4" />
          </span>
        )}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Contoh: pilihin lagu adem buat pulang kerja bre..."
          className="min-w-0 flex-1 rounded-full border border-white/[0.08] bg-[#18181C]/85 px-4 py-2.5 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FF6B35] focus:outline-none"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          aria-label="Kirim permintaan mood"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white transition hover:opacity-95 disabled:opacity-40 shrink-0"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};

export const AIDJView = memo(AIDJViewInner);
