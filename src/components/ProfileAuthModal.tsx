import React, { useRef, useState } from "react";
import { ArrowRight, Camera, Disc3, Lock, Plus, ShieldCheck, UserCheck } from "lucide-react";
import type { UserProfile } from "../types/music";
import {
  AVATAR_OPTIONS,
  compressAvatarImageFile,
  createProfileAndLogin,
  loginExistingProfile,
} from "../services/authProfile";

interface ProfileAuthModalProps {
  existingProfiles: UserProfile[];
  onAuthenticated: (profile: UserProfile) => void;
}

export const ProfileAuthModal: React.FC<ProfileAuthModalProps> = ({
  existingProfiles,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<"create" | "switch">(
    existingProfiles.length > 0 ? "switch" : "create"
  );
  const [username, setUsername] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState<string>(AVATAR_OPTIONS[0].url);
  const [pin, setPin] = useState("");
  const [selectedProfile, setSelectedProfile] = useState<UserProfile | null>(
    existingProfiles[0] ?? null
  );
  const [loginPin, setLoginPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarUpload = async (file: File) => {
    try {
      const dataUrl = await compressAvatarImageFile(file);
      setSelectedAvatar(dataUrl);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses foto.");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError("Masukkan nama tampilan terlebih dahulu.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const profile = await createProfileAndLogin({
        username: username.trim(),
        avatarUrl: selectedAvatar,
        pin: pin.trim() || undefined,
      });
      onAuthenticated(profile);
    } catch {
      setError("Gagal membuat profil. Coba ulangi.");
    } finally {
      setBusy(false);
    }
  };

  const handleExistingLogin = async (profile: UserProfile, pinValue?: string) => {
    if (profile.pinHash && !pinValue) {
      setSelectedProfile(profile);
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await loginExistingProfile(profile.id, pinValue);
      if (!res.ok || !res.profile) {
        setError(res.error || "Gagal masuk ke profil.");
        return;
      }
      onAuthenticated(res.profile);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#121212] px-4 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#181818] p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-lg font-extrabold tracking-[0.14em] text-white">
              AURA SOUND
            </span>
            <p className="mt-1 text-xs text-neutral-400">
              Masuk sekali untuk menyimpan Favorit, Playlist, dan Equalizer pribadimu selamanya
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1DB954] text-[#121212] shrink-0">
            <Disc3 className="h-5 w-5" />
          </div>
        </div>

        {existingProfiles.length > 0 && (
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-[#121212] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("switch");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === "switch"
                  ? "bg-[#282828] text-white"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              Pilih Profil ({existingProfiles.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("create");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === "create"
                  ? "bg-[#282828] text-white"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              + Buat Profil Baru
            </button>
          </div>
        )}

        {mode === "switch" && existingProfiles.length > 0 ? (
          <div className="mt-5 space-y-3">
            <div className="space-y-2">
              {existingProfiles.map((prof) => {
                const isSelected = selectedProfile?.id === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => {
                      setSelectedProfile(prof);
                      setLoginPin("");
                      if (!prof.pinHash) {
                        void handleExistingLogin(prof);
                      }
                    }}
                    className={`flex w-full items-center gap-3.5 rounded-xl p-3 text-left transition ${
                      isSelected
                        ? "bg-[#282828] ring-1 ring-[#1DB954]"
                        : "bg-[#222222] hover:bg-[#282828]"
                    }`}
                  >
                    <img
                      src={prof.avatarUrl}
                      alt={prof.username}
                      className="h-12 w-12 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">
                        {prof.username}
                      </p>
                      <p className="text-xs text-neutral-400">
                        {prof.pinHash ? "Dilindungi PIN" : "Masuk langsung otomatis"}
                      </p>
                    </div>
                    {prof.pinHash ? (
                      <Lock className="h-4 w-4 text-[#1DB954] shrink-0" />
                    ) : (
                      <UserCheck className="h-4 w-4 text-[#1DB954] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {selectedProfile?.pinHash && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleExistingLogin(selectedProfile, loginPin);
                }}
                className="space-y-3 rounded-xl bg-[#121212] p-4"
              >
                <label className="block text-xs font-semibold text-neutral-300">
                  Masukkan PIN untuk {selectedProfile.username}
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value)}
                    placeholder="PIN profil..."
                    className="font-mono-tabular min-w-0 flex-1 rounded-lg border border-white/10 bg-[#222222] px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#1DB954] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || !loginPin.trim()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1DB954] px-5 py-2.5 text-xs font-bold text-[#121212] transition hover:bg-[#1ED760] disabled:opacity-50"
                  >
                    <span>Masuk</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handleCreate(e)} className="mt-5 space-y-5">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleAvatarUpload(file);
                e.target.value = "";
              }}
            />

            <div>
              <label
                htmlFor="aura-username"
                className="block text-xs font-semibold text-neutral-200"
              >
                Nama Tampilan / Username
              </label>
              <input
                id="aura-username"
                type="text"
                required
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Misal: Moses, Raka, atau DJ Malam..."
                className="mt-2 w-full rounded-lg border border-white/10 bg-[#121212] px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#1DB954] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="block text-xs font-semibold text-neutral-200">
                  Foto / Avatar Profil
                </span>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1ED760] hover:underline"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Upload Foto</span>
                </button>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-2.5 items-center">
                {AVATAR_OPTIONS.map((av) => {
                  const active = selectedAvatar === av.url;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setSelectedAvatar(av.url)}
                      className={`overflow-hidden rounded-full border-2 p-0.5 transition ${
                        active
                          ? "border-[#1DB954] scale-105"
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
                  );
                })}
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  title="Pilih foto dari galeri"
                  className={`flex aspect-square w-full items-center justify-center overflow-hidden rounded-full border-2 transition ${
                    !AVATAR_OPTIONS.some((a) => a.url === selectedAvatar)
                      ? "border-[#1DB954] scale-105"
                      : "border-dashed border-white/25 bg-[#121212] text-neutral-300 hover:border-[#1DB954] hover:text-white"
                  }`}
                >
                  {!AVATAR_OPTIONS.some((a) => a.url === selectedAvatar) ? (
                    <img
                      src={selectedAvatar}
                      alt="Foto Pilihan"
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="aura-pin"
                className="block text-xs font-semibold text-neutral-200"
              >
                PIN Keamanan (Opsional)
              </label>
              <input
                id="aura-pin"
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Kosongkan untuk akses otomatis cepat"
                className="font-mono-tabular mt-2 w-full rounded-lg border border-white/10 bg-[#121212] px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-[#1DB954] focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-lg bg-amber-500/15 px-3.5 py-2 text-xs text-amber-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || !username.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1DB954] py-3 text-sm font-bold text-[#121212] transition hover:bg-[#1ED760] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Mulai Dengarkan Musik</span>
            </button>

            <div className="flex items-center justify-center gap-2 text-[11px] text-neutral-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#1DB954]" />
              <span>Login tersimpan permanen di perangkat — langsung masuk otomatis</span>
            </div>
          </form>
        )}

        {mode === "switch" && error && (
          <p className="mt-3 rounded-lg bg-amber-500/15 px-3.5 py-2 text-xs text-amber-200">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};
