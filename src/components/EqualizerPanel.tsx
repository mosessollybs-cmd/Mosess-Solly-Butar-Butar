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
          <h3 className="text-sm font-bold text-[#FAFAFA]">5-Band Equalizer</h3>
          <p className="text-xs text-[#A1A1AA]">
            Atur karakter suara untuk TWS &amp; speaker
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
        <p className="rounded-lg bg-[#242429]/80 px-3 py-2 text-[11px] leading-relaxed text-neutral-300">
          Pemutar audio resmi memakai output standar browser. File offline &amp; stream langsung mengaktifkan Equalizer 5-band penuh.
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
                  ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white"
                  : "bg-[#242429] text-neutral-200 hover:bg-white/[0.12]"
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>

      {eqPreset === "Custom" && (
        <div className="flex items-center justify-between text-xs text-[#FF6B35]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Sliders className="h-3.5 w-3.5" />
            Profil Kustom Aktif
          </span>
          <button
            type="button"
            onClick={() => onSelectPreset("Flat")}
            className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-white transition"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      )}

      <div className="rounded-xl bg-[#18181C]/78 border border-white/[0.08] space-y-3.5 p-4 backdrop-blur-md">
        {BAND_LABELS.map((label, idx) => {
          const val = eqBands[idx] ?? 0;
          return (
            <div key={label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular font-semibold text-[#FAFAFA]">{label}</span>
                  <span className="text-[11px] text-[#A1A1AA]">{BAND_ROLES[idx]}</span>
                </div>
                <span
                  className={`font-mono-tabular font-semibold ${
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
          <span className="font-mono-tabular text-[11px] text-neutral-500">
            -12 dB · +12 dB
          </span>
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
