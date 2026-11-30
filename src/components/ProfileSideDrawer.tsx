import React, { useRef, useState } from "react";
import {
  BarChart3,
  Camera,
  Clock,
  LogOut,
  Play,
  RotateCcw,
  Sliders,
  User,
  X,
} from "lucide-react";
import type {
  AudioSettings,
  EQPresetName,
  ProfileListeningStats,
  Track,
  UserProfile,
} from "../types/music";
import { EqualizerPanel } from "./EqualizerPanel";
import { PWAInstallButton } from "./PWAInstallButton";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import {
  AVATAR_OPTIONS,
  compressAvatarImageFile,
} from "../services/authProfile";

interface ProfileSideDrawerProps {
  open: boolean;
  initialSection?: "overview" | "recent" | "eq";
  onClose: () => void;
  profile: UserProfile;
  stats: ProfileListeningStats;
  localCount: number;
  favoriteCount: number;
  playlistCount: number;
  hiddenCount: number;
  settings: AudioSettings;
  isUsingIframe: boolean;
  onUpdateAvatar: (avatarUrl: string) => void;
  onSelectPreset: (preset: Exclude<EQPresetName, "Custom">) => void;
  onChangeBand: (index: number, value: number) => void;
  onToggleBassBoost: () => void;
  onPlayTrack: (track: Track) => void;
  onResetHiddenTracks: () => void;
  onLogout: () => void;
}

export const ProfileSideDrawer: React.FC<ProfileSideDrawerProps> = ({
  open,
  initialSection = "overview",
  onClose,
  profile,
  stats,
  localCount,
  favoriteCount,
  playlistCount,
  hiddenCount,
  settings,
  isUsingIframe,
  onUpdateAvatar,
  onSelectPreset,
  onChangeBand,
  onToggleBassBoost,
  onPlayTrack,
  onResetHiddenTracks,
  onLogout,
}) => {
  const [section, setSection] = useState<"overview" | "recent" | "eq">(initialSection);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  if (!open) return null;

  const handleAvatarFile = async (file: File) => {
    try {
      const dataUrl = await compressAvatarImageFile(file);
      onUpdateAvatar(dataUrl);
      setShowAvatarPicker(false);
    } catch {
      // ignore invalid image
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Dark backdrop */}
      <div
        className="fixed inset-0 bg-[#09090B]/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Lightweight Slide-in Left Drawer */}
      <aside
        aria-label="Menu Profil"
        className="relative z-10 flex h-full w-[86vw] max-w-[340px] flex-col bg-[#18181C]/92 backdrop-blur-xl border-r border-white/[0.08] shadow-2xl"
      >
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleAvatarFile(file);
            e.target.value = "";
          }}
        />

        {/* Top Profile Header */}
        <div className="border-b border-white/[0.08] px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowAvatarPicker((v) => !v)}
                title="Ganti foto profil"
                aria-label="Ganti foto profil"
                className="group relative h-12 w-12 overflow-hidden rounded-full border border-white/15 shrink-0"
              >
                <img
                  src={profile.avatarUrl}
                  alt={profile.username}
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-[#09090B]/60 opacity-0 transition group-hover:opacity-100">
                  <Camera className="h-4 w-4 text-white" />
                </span>
              </button>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-[#FAFAFA]">{profile.username}</p>
                <button
                  type="button"
                  onClick={() => setShowAvatarPicker((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF6B35] hover:underline"
                >
                  <Camera className="h-3 w-3" />
                  <span>Ganti Foto Profil</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel profil"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-white shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {showAvatarPicker && (
            <div className="mt-3 rounded-xl bg-[#09090B]/70 p-3 space-y-2.5 border border-white/[0.08]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-neutral-300">
                  Pilih Avatar atau Upload Foto
                </span>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] px-3 py-1 text-[11px] font-bold text-white hover:opacity-95"
                >
                  Upload Gambar
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => {
                      onUpdateAvatar(av.url);
                      setShowAvatarPicker(false);
                    }}
                    className={`overflow-hidden rounded-full border-2 p-0.5 transition ${
                      profile.avatarUrl === av.url
                        ? "border-[#FF6B35]"
                        : "border-transparent opacity-80 hover:opacity-100"
                    }`}
                    title={av.label}
                  >
                    <img
                      src={av.url}
                      alt={av.label}
                      className="aspect-square w-full rounded-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Sub-navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-white/[0.08] px-4 py-2.5 bg-[#09090B]/60">
          <button
            type="button"
            onClick={() => setSection("overview")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              section === "overview" ? "bg-[#242429] text-[#FF6B35]" : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Statistik</span>
          </button>
          <button
            type="button"
            onClick={() => setSection("recent")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              section === "recent" ? "bg-[#242429] text-[#FF6B35]" : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Baru Putar</span>
          </button>
          <button
            type="button"
            onClick={() => setSection("eq")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              section === "eq" ? "bg-[#242429] text-[#FF6B35]" : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Equalizer</span>
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="aura-scroll flex-1 overflow-y-auto p-5 space-y-5">
          {section === "overview" && (
            <>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Statistik Mendengarkan
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-white/[0.06] bg-[#242429]/80 p-3.5">
                    <p className="font-mono-tabular text-2xl font-bold text-[#FAFAFA]">
                      {stats.totalPlays}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">Total Lagu Diputar</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-[#242429]/80 p-3.5">
                    <p className="font-mono-tabular text-2xl font-bold text-[#FF6B35]">
                      {localCount}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">File Offline Lokal</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-[#242429]/80 p-3.5">
                    <p className="font-mono-tabular text-2xl font-bold text-[#FAFAFA]">
                      {favoriteCount}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">Lagu Disukai</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-[#242429]/80 p-3.5">
                    <p className="font-mono-tabular text-2xl font-bold text-[#FAFAFA]">
                      {playlistCount}
                    </p>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">Playlist Pribadi</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-[#242429]/80 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#FAFAFA]">
                  <User className="h-4 w-4 text-[#FF6B35]" />
                  <span>Info Akun Permanen</span>
                </div>
                <p className="text-xs leading-relaxed text-[#A1A1AA]">
                  Profil <span className="font-semibold text-[#FAFAFA]">{profile.username}</span> otomatis tetap masuk saat aplikasi ditutup atau di-refresh.
                </p>
                <div className="pt-1">
                  <PWAInstallButton />
                </div>
              </div>

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={onResetHiddenTracks}
                  className="flex w-full items-center justify-between rounded-xl bg-[#242429] px-4 py-3 text-xs font-semibold text-neutral-200 hover:bg-white/[0.1]"
                >
                  <span className="inline-flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 text-[#FF6B35]" />
                    Pulihkan Lagu Disembunyikan ({hiddenCount})
                  </span>
                </button>
              )}
            </>
          )}

          {section === "recent" && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                Baru Diputar ({stats.recentTracks.length})
              </h3>
              {stats.recentTracks.length === 0 ? (
                <p className="py-10 text-center text-xs text-neutral-500">
                  Belum ada riwayat pemutaran pada profil ini.
                </p>
              ) : (
                stats.recentTracks.map((entry) => (
                  <div
                    key={`drawer_rec_${entry.track.id}`}
                    className="flex w-full items-center gap-3 rounded-lg p-2 hover:bg-[#242429] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPlayTrack(entry.track);
                        onClose();
                      }}
                      className="shrink-0 rounded-lg"
                      aria-label={`Putar ${entry.track.title}`}
                    >
                      <img
                        src={entry.track.coverUrl || DEFAULT_COVER_IMAGE}
                        alt={entry.track.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-lg object-cover bg-[#242429]"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          onPlayTrack(entry.track);
                          onClose();
                        }}
                        className="block max-w-full truncate text-left text-sm font-semibold text-[#FAFAFA] hover:underline"
                      >
                        {entry.track.title}
                      </button>
                      <p className="truncate text-xs text-[#A1A1AA]">
                        {entry.track.artist} · {entry.playCount}x diputar
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onPlayTrack(entry.track);
                        onClose();
                      }}
                      aria-label={`Putar ${entry.track.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[#FF6B35] hover:bg-white/10 shrink-0"
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {section === "eq" && (
            <EqualizerPanel
              eqPreset={settings.eqPreset}
              eqBands={settings.eqBands}
              bassBoost={settings.bassBoost}
              onSelectPreset={onSelectPreset}
              onChangeBand={onChangeBand}
              onToggleBassBoost={onToggleBassBoost}
              isYouTube={isUsingIframe}
            />
          )}
        </div>

        {/* Bottom Logout Action */}
        <div className="border-t border-white/[0.08] p-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#242429] py-3 text-xs font-bold text-white hover:bg-[#F43F5E]/20 hover:text-rose-200 transition"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar / Ganti Akun</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
