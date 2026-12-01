import React, { useMemo, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, RotateCcw, Sparkles, Upload, X } from "lucide-react";
import type { Track } from "../types/music";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { compressCoverImageFile } from "../services/authProfile";
import moodCalmNight from "../assets/images/mood_calm_night_1795856990767.jpg";
import moodFocusStudio from "../assets/images/mood_focus_studio_1795856992049.jpg";
import moodBeatPulse from "../assets/images/mood_beat_pulse_1795856991767.jpg";
import avatarSapphire from "../assets/images/avatar_sapphire_vinyl_1795860405907.jpg";
import avatarGold from "../assets/images/avatar_gold_headphones_1795860406798.jpg";
import avatarCyan from "../assets/images/avatar_cyan_wave_1795860406907.jpg";
import avatarObsidian from "../assets/images/avatar_obsidian_prism_1795860405974.jpg";

interface PlaylistCoverModalProps {
  isOpen: boolean;
  playlistTitle: string;
  currentCoverUrl?: string;
  tracks: Track[];
  onSelectCover: (coverUrl: string) => void;
  onClose: () => void;
}

type CoverTab = "tracks" | "presets" | "upload";

const PRESET_COVERS = [
  { id: "calm", label: "Malam Tenang", url: moodCalmNight },
  { id: "focus", label: "Studio Fokus", url: moodFocusStudio },
  { id: "beat", label: "Energi Beat", url: moodBeatPulse },
  { id: "sapphire", label: "Sapphire Vinyl", url: avatarSapphire },
  { id: "gold", label: "Champagne Audio", url: avatarGold },
  { id: "cyan", label: "Acoustic Wave", url: avatarCyan },
  { id: "obsidian", label: "Spatial Prism", url: avatarObsidian },
  { id: "sonus", label: "Sonus Signature", url: DEFAULT_COVER_IMAGE },
];

export const PlaylistCoverModal: React.FC<PlaylistCoverModalProps> = ({
  isOpen,
  playlistTitle,
  currentCoverUrl,
  tracks,
  onSelectCover,
  onClose,
}) => {
  const [tab, setTab] = useState<CoverTab>("tracks");
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const trackCovers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ url: string; label: string }> = [];
    for (const t of tracks) {
      if (!t.coverUrl || seen.has(t.coverUrl)) continue;
      seen.add(t.coverUrl);
      list.push({ url: t.coverUrl, label: `${t.title} — ${t.artist}` });
      if (list.length >= 24) break;
    }
    return list;
  }, [tracks]);

  if (!isOpen) return null;

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    setUploadError(null);
    setIsProcessing(true);
    try {
      const dataUrl = await compressCoverImageFile(file);
      onSelectCover(dataUrl);
      onClose();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Gagal memproses foto.");
    } finally {
      setIsProcessing(false);
    }
  };

  const defaultCover = tracks[0]?.coverUrl || DEFAULT_COVER_IMAGE;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Ganti cover ${playlistTitle}`}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#141417]/95 p-5 shadow-2xl backdrop-blur-2xl max-h-[85dvh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-[#FAFAFA]">
              Ganti Cover Playlist
            </h2>
            <p className="truncate text-xs text-[#A1A1AA]">{playlistTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ganti cover"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300 hover:bg-white/[0.12] hover:text-white shrink-0"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/40 p-1 my-3.5 border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setTab("tracks")}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              tab === "tracks"
                ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white"
                : "text-neutral-300 hover:text-white"
            }`}
          >
            Dari Lagu
          </button>
          <button
            type="button"
            onClick={() => setTab("presets")}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              tab === "presets"
                ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white"
                : "text-neutral-300 hover:text-white"
            }`}
          >
            Preset Estetik
          </button>
          <button
            type="button"
            onClick={() => setTab("upload")}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              tab === "upload"
                ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] text-white"
                : "text-neutral-300 hover:text-white"
            }`}
          >
            Upload Foto
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto pr-0.5 min-h-[220px]">
          {tab === "tracks" && (
            <div>
              {trackCovers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center space-y-2">
                  <ImagePlus className="h-8 w-8 text-neutral-500" />
                  <p className="text-xs font-semibold text-neutral-300">
                    Belum ada cover lagu di dalam playlist ini.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("presets")}
                    className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-bold text-[#FF6B35] hover:bg-white/15"
                  >
                    Pilih Preset Estetik
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {trackCovers.map((item) => {
                    const selected = currentCoverUrl === item.url;
                    return (
                      <button
                        key={item.url}
                        type="button"
                        onClick={() => {
                          onSelectCover(item.url);
                          onClose();
                        }}
                        title={item.label}
                        className={`group relative aspect-square overflow-hidden rounded-xl bg-[#242429] border-2 transition-transform active:scale-95 ${
                          selected
                            ? "border-[#FF6B35] shadow-lg shadow-[#FF6B35]/25"
                            : "border-transparent hover:border-white/30"
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={item.label}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF6B35] text-white shadow">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "presets" && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PRESET_COVERS.map((preset) => {
                const selected = currentCoverUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectCover(preset.url);
                      onClose();
                    }}
                    className="group text-left space-y-1.5"
                  >
                    <div
                      className={`relative aspect-square overflow-hidden rounded-2xl bg-[#242429] border-2 transition-transform active:scale-95 ${
                        selected
                          ? "border-[#FF6B35] shadow-lg shadow-[#FF6B35]/25"
                          : "border-white/[0.08] group-hover:border-white/30"
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      {selected && (
                        <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF6B35] text-white shadow">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] font-semibold text-neutral-300 flex items-center gap-1">
                      <Sparkles className="h-3 w-3 text-[#FF6B35] shrink-0" />
                      <span className="truncate">{preset.label}</span>
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {tab === "upload" && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/30 p-6 text-center space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  void handleFileChange(f);
                  e.target.value = "";
                }}
              />
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF6B35]/15 text-[#FF6B35]">
                {isProcessing ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <Upload className="h-6 w-6" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#FAFAFA]">
                  Unggah Foto dari Perangkat
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Otomatis dipotong persegi HD 600x600px dan disimpan permanen.
                </p>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-5 py-2 text-xs font-extrabold text-white shadow-lg shadow-[#FF6B35]/20 hover:opacity-95 disabled:opacity-50"
              >
                {isProcessing ? "Memproses Gambar..." : "Pilih Gambar (JPG / PNG)"}
              </button>
              {uploadError && (
                <p className="text-xs font-semibold text-rose-400">{uploadError}</p>
              )}
            </div>
          )}
        </div>

        {/* Footer Reset */}
        <div className="mt-3.5 flex items-center justify-between pt-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              onSelectCover(defaultCover);
              onClose();
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-neutral-300 hover:bg-white/[0.06] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset ke Cover Default</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-full bg-white/[0.08] px-4 py-1.5 text-xs font-bold text-white hover:bg-white/[0.14]"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
};
