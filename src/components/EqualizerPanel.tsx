import React from "react";
import { RotateCcw, Sliders, Zap } from "lucide-react";
import type { EQBands, EQPresetName } from "../types/music";
import { EQ_PRESETS } from "../hooks/useAuraPlayer";

interface EqualizerPanelProps {
  eqPreset: EQPresetName;
  eqBands: EQBands;
  bassBoost: boolean;
  onSelectPreset: (preset: Exclude<EQPresetName, "Custom">) => void;
  onChangeBand: (index: number, value: number) => void;
  onToggleBassBoost: () => void;
  isYouTube?: boolean;
}

const BAND_LABELS = ["60 Hz", "230 Hz", "910 Hz", "3.6 kHz", "14 kHz"];
const BAND_ROLES = ["Sub Bass", "Warmth", "Vocal", "Presence", "Air"];
const PRESET_LIST: Exclude<EQPresetName, "Custom">[] = [
  "Flat",
  "Bass Boost",
  "Vocal Clear",
  "Night Calm",
];

export const EqualizerPanel: React.FC<EqualizerPanelProps> = ({
  eqPreset,
  eqBands,
  bassBoost,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  isYouTube = false,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white">5-Band Equalizer</h3>
          <p className="text-xs text-neutral-400">
            Atur karakter suara untuk TWS &amp; speaker
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleBassBoost}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
            bassBoost
              ? "bg-[#1DB954] text-[#121212]"
              : "bg-[#282828] text-neutral-200 hover:bg-[#333333]"
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span>Bass Boost</span>
        </button>
      </div>

      {isYouTube && (
        <p className="rounded-lg bg-[#242424] px-3 py-2 text-[11px] leading-relaxed text-neutral-300">
          Mode cadangan video memakai audio terisolasi. File offline &amp; stream audio langsung mengaktifkan Equalizer penuh.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {PRESET_LIST.map((preset) => {
          const active = eqPreset === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap ${
                active
                  ? "bg-[#1DB954] text-[#121212]"
                  : "bg-[#242424] text-neutral-200 hover:bg-[#2F2F2F]"
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>

      {eqPreset === "Custom" && (
        <div className="flex items-center justify-between text-xs text-[#1ED760]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Sliders className="h-3.5 w-3.5" />
            Profil Kustom Aktif
          </span>
          <button
            type="button"
            onClick={() => onSelectPreset("Flat")}
            className="inline-flex items-center gap-1 text-neutral-400 hover:text-white transition"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      )}

      <div className="rounded-xl bg-[#181818] border border-white/[0.06] space-y-3.5 p-4">
        {BAND_LABELS.map((label, idx) => {
          const val = eqBands[idx] ?? 0;
          return (
            <div key={label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular font-semibold text-white">{label}</span>
                  <span className="text-[11px] text-neutral-400">{BAND_ROLES[idx]}</span>
                </div>
                <span
                  className={`font-mono-tabular font-semibold ${
                    val > 0
                      ? "text-[#1ED760]"
                      : val < 0
                      ? "text-sky-400"
                      : "text-neutral-400"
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
          <span className="font-mono-tabular text-[11px] text-neutral-500">
            -12 dB · +12 dB
          </span>
          <button
            type="button"
            onClick={() => onSelectPreset("Flat")}
            className="text-xs font-medium text-neutral-400 hover:text-[#1ED760] transition"
          >
            Reset Flat ({EQ_PRESETS.Flat.join(", ")})
          </button>
        </div>
      </div>
    </div>
  );
};
