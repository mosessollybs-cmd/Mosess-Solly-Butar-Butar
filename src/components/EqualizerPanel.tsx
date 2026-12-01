import React from "react";
import { AudioLines, RotateCcw, Sliders, Volume2, Zap } from "lucide-react";
import type { AudioSettings, EQPresetName } from "../types/music";
import { EQ_PRESETS } from "../hooks/useAuraPlayer";

interface EqualizerPanelProps {
  settings: AudioSettings;
  onSelectPreset: (preset: Exclude<EQPresetName, "Custom">) => void;
  onChangeBand: (index: number, value: number) => void;
  onToggleBassBoost: () => void;
  onUpdateSettings: (patch: Partial<AudioSettings>) => void;
  onResetDSP: () => void;
  isYouTube?: boolean;
}

const BAND_LABELS = ["60 Hz", "230 Hz", "910 Hz", "3.6 kHz", "14 kHz"];
const BAND_ROLES = ["Sub Bass", "Warmth", "Vocal", "Presence", "Air"];
const PRESET_LIST: Exclude<EQPresetName, "Custom">[] = [
  "Flat",
  "Deep Bass",
  "Bass & Treble",
  "R&B / Hip-Hop",
  "Electronic / House",
  "Vocal Clear",
];

export const EqualizerPanel: React.FC<EqualizerPanelProps> = ({
  settings,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  onUpdateSettings,
  onResetDSP,
  isYouTube = false,
}) => {
  const {
    eqPreset,
    eqBands,
    bassBoost,
    bassBoostAmount,
    subBassPunch,
    trebleClarity,
    vocalBoost,
    autoNormalize,
    crossfadeSeconds,
  } = settings;

  const isAllFlat =
    eqPreset === "Flat" &&
    !bassBoost &&
    bassBoostAmount === 0 &&
    subBassPunch === 0 &&
    trebleClarity === 0 &&
    vocalBoost === 0 &&
    !autoNormalize &&
    crossfadeSeconds === 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#FAFAFA]">Sound &amp; DSP Engine</h3>
          <p className="text-xs text-[#A1A1AA]">
            Bass Boost, 5-Band EQ &amp; Dinamika Audio Real-Time
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleBassBoost}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
            bassBoost
              ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white shadow-md shadow-[#FF6B35]/20"
              : "bg-[#242429] text-neutral-200 hover:bg-white/[0.12]"
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span>Bass Boost</span>
        </button>
      </div>

      {isYouTube && (
        <p className="rounded-xl bg-[#242429]/85 border border-white/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-neutral-300">
          Lagu streaming resmi memakai output standar iframe browser. File offline &amp; stream langsung mengaktifkan DSP Web Audio penuh (EQ, Bass Boost, Sub-Bass &amp; Normalize), sedangkan Crossfade &amp; Volume berlaku di semua mode.
        </p>
      )}

      {/* 6 EQ Presets */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Preset Suara
          </span>
          {!isAllFlat && (
            <button
              type="button"
              onClick={onResetDSP}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF6B35] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Semua</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {PRESET_LIST.map((preset) => {
            const active = eqPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`rounded-xl px-3 py-2.5 text-xs font-semibold transition whitespace-nowrap ${
                  active
                    ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white shadow-sm"
                    : "bg-[#242429] text-neutral-200 hover:bg-white/[0.12]"
                }`}
              >
                {preset === "Flat" ? "Flat / Asli" : preset}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-Time Tone & Bass Sculpting Sliders */}
      <div className="rounded-2xl bg-[#18181C]/80 border border-white/[0.08] p-4 space-y-3.5 backdrop-blur-md">
        <div className="flex items-center gap-2 text-xs font-bold text-[#FAFAFA]">
          <AudioLines className="h-3.5 w-3.5 text-[#FF6B35]" />
          <span>Bass &amp; Karakter Suara</span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-neutral-200">Bass Boost</span>
            <span className="tabular-nums font-semibold text-[#FF6B35]">{bassBoostAmount}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={bassBoostAmount}
            aria-label="Bass Boost"
            onChange={(e) => onUpdateSettings({ bassBoostAmount: Number(e.target.value) })}
            className="aura-range w-full"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-neutral-200">Sub-Bass Punch (55 Hz)</span>
            <span className="tabular-nums font-semibold text-[#FF6B35]">{subBassPunch}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={subBassPunch}
            aria-label="Sub-Bass Punch"
            onChange={(e) => onUpdateSettings({ subBassPunch: Number(e.target.value) })}
            className="aura-range w-full"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-neutral-200">Vocal Boost</span>
            <span className="tabular-nums font-semibold text-neutral-300">{vocalBoost}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={vocalBoost}
            aria-label="Vocal Boost"
            onChange={(e) => onUpdateSettings({ vocalBoost: Number(e.target.value) })}
            className="aura-range w-full"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-neutral-200">Treble / Clarity</span>
            <span className="tabular-nums font-semibold text-neutral-300">{trebleClarity}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={trebleClarity}
            aria-label="Treble Clarity"
            onChange={(e) => onUpdateSettings({ trebleClarity: Number(e.target.value) })}
            className="aura-range w-full"
          />
        </div>
      </div>

      {/* Dynamics: Auto-Normalize & Crossfade */}
      <div className="rounded-2xl bg-[#18181C]/80 border border-white/[0.08] p-4 space-y-3.5 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FAFAFA]">
              <Volume2 className="h-3.5 w-3.5 text-[#FF6B35]" />
              <span>Auto-Normalize Volume</span>
            </p>
            <p className="text-[11px] text-[#A1A1AA]">
              Menyeimbangkan kenyaringan antar lagu agar konsisten
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoNormalize}
            onClick={() => onUpdateSettings({ autoNormalize: !autoNormalize })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              autoNormalize ? "bg-[#FF6B35]" : "bg-white/20"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                autoNormalize ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="border-t border-white/[0.08] pt-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-neutral-200">Crossfade Antar Lagu</span>
            <span className="tabular-nums font-semibold text-[#FF6B35]">
              {crossfadeSeconds === 0 ? "Mati" : `${crossfadeSeconds} detik`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={crossfadeSeconds}
            aria-label="Crossfade Antar Lagu"
            onChange={(e) => onUpdateSettings({ crossfadeSeconds: Number(e.target.value) })}
            className="aura-range w-full"
          />
        </div>
      </div>

      {/* 5-Band Graphic EQ */}
      {eqPreset === "Custom" && (
        <div className="flex items-center justify-between text-xs text-[#FF6B35]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Sliders className="h-3.5 w-3.5" />
            Profil EQ Kustom Aktif
          </span>
          <button
            type="button"
            onClick={() => onSelectPreset("Flat")}
            className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-white transition"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset EQ</span>
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-[#18181C]/80 border border-white/[0.08] space-y-3.5 p-4 backdrop-blur-md">
        {BAND_LABELS.map((label, idx) => {
          const val = eqBands[idx] ?? 0;
          return (
            <div key={label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="tabular-nums font-semibold text-[#FAFAFA]">{label}</span>
                  <span className="text-[11px] text-[#A1A1AA]">{BAND_ROLES[idx]}</span>
                </div>
                <span
                  className={`tabular-nums font-semibold ${
                    val > 0
                      ? "text-[#FF6B35]"
                      : val < 0
                      ? "text-sky-400"
                      : "text-[#A1A1AA]"
                  }`}
                >
                  {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)} dB
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={val}
                aria-label={`Equalizer ${label}`}
                onChange={(e) => onChangeBand(idx, Number(e.target.value))}
                className="aura-range w-full"
              />
            </div>
          );
        })}

        <div className="flex items-center justify-between border-t border-white/[0.08] pt-3">
          <span className="tabular-nums text-[11px] text-neutral-500">-12 dB · +12 dB</span>
          <button
            type="button"
            onClick={() => onSelectPreset("Flat")}
            className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF6B35] transition"
          >
            Reset Flat ({EQ_PRESETS.Flat.join(", ")})
          </button>
        </div>
      </div>
    </div>
  );
};
