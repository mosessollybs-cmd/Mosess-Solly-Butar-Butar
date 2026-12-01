import type { AuthSession, ProfileListeningStats, Track, UserProfile } from "../types/music";
import avatarSapphire from "../assets/images/avatar_sapphire_vinyl_1795860405907.jpg";
import avatarGold from "../assets/images/avatar_gold_headphones_1795860406798.jpg";
import avatarCyan from "../assets/images/avatar_cyan_wave_1795860406907.jpg";
import avatarObsidian from "../assets/images/avatar_obsidian_prism_1795860405974.jpg";

const SESSION_KEY = "aura_sound_session_v1";
const PROFILES_KEY = "aura_sound_profiles_v1";
const HIDDEN_PREFIX = "aura_sound_hidden_tracks_v1_";
const STATS_PREFIX = "aura_sound_stats_v1_";

export const AVATAR_OPTIONS = [
  {
    id: "sapphire-vinyl",
    label: "Sapphire Vinyl",
    url: avatarSapphire,
  },
  {
    id: "gold-headphones",
    label: "Champagne Audio",
    url: avatarGold,
  },
  {
    id: "cyan-wave",
    label: "Acoustic Wave",
    url: avatarCyan,
  },
  {
    id: "obsidian-prism",
    label: "Spatial Prism",
    url: avatarObsidian,
  },
] as const;

export async function hashPin(pin: string): Promise<string> {
  const normalized = pin.trim();
  if (!normalized) return "";
  try {
    const encoded = new TextEncoder().encode(`aura_pin_${normalized}`);
    const buf = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return normalized;
  }
}

export function getAllProfiles(): UserProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as UserProfile[]) : [];
  } catch {
    return [];
  }
}

function saveAllProfiles(profiles: UserProfile[]): void {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
}

export function getActiveSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.profileId || !parsed?.sessionToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getPersistedActiveProfile(): UserProfile | null {
  const session = getActiveSession();
  if (!session) return null;
  const profiles = getAllProfiles();
  return profiles.find((p) => p.id === session.profileId) ?? null;
}

function createSessionToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `aura_sess_${crypto.randomUUID()}`;
  }
  return `aura_sess_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export async function createProfileAndLogin(params: {
  username: string;
  avatarUrl: string;
  pin: string;
}): Promise<UserProfile> {
  const cleanName = params.username.trim().slice(0, 40) || "Pendengar Sonus";
  const normalizedPassword = params.pin.trim();
  if (normalizedPassword.length < 4) {
    throw new Error("Password wajib diisi minimal 4 karakter.");
  }
  const pinHash = await hashPin(normalizedPassword);

  const profile: UserProfile = {
    id: `prof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    username: cleanName,
    avatarUrl: params.avatarUrl || AVATAR_OPTIONS[0].url,
    pinHash,
    createdAt: Date.now(),
  };

  const profiles = getAllProfiles();
  saveAllProfiles([profile, ...profiles]);

  const session: AuthSession = {
    profileId: profile.id,
    sessionToken: createSessionToken(),
    loggedInAt: Date.now(),
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return profile;
}

export async function loginExistingProfile(
  profileId: string,
  pinInput?: string
): Promise<{ ok: boolean; profile?: UserProfile; error?: string }> {
  const profiles = getAllProfiles();
  const target = profiles.find((p) => p.id === profileId);
  if (!target) {
    return { ok: false, error: "Profil tidak ditemukan." };
  }

  if (target.pinHash) {
    const candidateHash = await hashPin(pinInput || "");
    if (candidateHash !== target.pinHash) {
      return { ok: false, error: "Password yang dimasukkan belum sesuai." };
    }
  }

  const session: AuthSession = {
    profileId: target.id,
    sessionToken: createSessionToken(),
    loggedInAt: Date.now(),
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return { ok: true, profile: target };
}

export function updateUserProfile(
  profileId: string,
  patch: Partial<Pick<UserProfile, "username" | "avatarUrl">>
): UserProfile | null {
  const profiles = getAllProfiles();
  let updated: UserProfile | null = null;
  const next = profiles.map((p) => {
    if (p.id !== profileId) return p;
    updated = {
      ...p,
      username:
        typeof patch.username === "string" && patch.username.trim()
          ? patch.username.trim().slice(0, 40)
          : p.username,
      avatarUrl:
        typeof patch.avatarUrl === "string" && patch.avatarUrl.trim()
          ? patch.avatarUrl
          : p.avatarUrl,
    };
    return updated;
  });
  if (updated) {
    saveAllProfiles(next);
  }
  return updated;
}

export async function compressAvatarImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file foto profil."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Format gambar tidak didukung."));
      img.onload = () => {
        try {
          const size = 256;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas tidak tersedia."));
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = Math.max(0, (img.width - minSide) / 2);
          const sy = Math.max(0, (img.height - minSide) / 2);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        } catch {
          reject(new Error("Gagal memproses gambar."));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export async function compressCoverImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Format file harus berupa gambar (JPG, PNG, atau WebP).");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Ukuran gambar maksimal 8 MB.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Format gambar tidak didukung."));
      img.onload = () => {
        try {
          const size = 600;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas tidak tersedia."));
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = Math.max(0, (img.width - minSide) / 2);
          const sy = Math.max(0, (img.height - minSide) / 2);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        } catch {
          reject(new Error("Gagal memproses gambar cover."));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function logoutCurrentSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export function getProfileHiddenTrackIds(profileId: string): string[] {
  try {
    const raw = localStorage.getItem(`${HIDDEN_PREFIX}${profileId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function saveProfileHiddenTrackIds(profileId: string, ids: string[]): void {
  try {
    localStorage.setItem(`${HIDDEN_PREFIX}${profileId}`, JSON.stringify(ids));
  } catch {
    // ignore storage quota issue
  }
}

export function getProfileListeningStats(profileId: string): ProfileListeningStats {
  try {
    const raw = localStorage.getItem(`${STATS_PREFIX}${profileId}`);
    if (!raw) return { totalPlays: 0, recentTracks: [] };
    const parsed = JSON.parse(raw) as ProfileListeningStats;
    const cleanedRecent = (Array.isArray(parsed?.recentTracks) ? parsed.recentTracks : []).filter(
      (entry) =>
        entry?.track &&
        !/ai\s*cover|ringtone|name\s*that\s*tune/i.test(
          `${entry.track.title} ${entry.track.artist}`
        )
    );
    return {
      totalPlays: typeof parsed?.totalPlays === "number" ? parsed.totalPlays : 0,
      recentTracks: cleanedRecent,
    };
  } catch {
    return { totalPlays: 0, recentTracks: [] };
  }
}

export function recordProfileTrackPlay(
  profileId: string,
  track: Track
): ProfileListeningStats {
  const current = getProfileListeningStats(profileId);
  const existing = current.recentTracks.find((r) => r.track.id === track.id);
  const nextEntry = {
    track,
    playedAt: Date.now(),
    playCount: (existing?.playCount || 0) + 1,
  };
  const nextRecent = [
    nextEntry,
    ...current.recentTracks.filter((r) => r.track.id !== track.id),
  ].slice(0, 24);
  const nextStats: ProfileListeningStats = {
    totalPlays: current.totalPlays + 1,
    recentTracks: nextRecent,
  };
  try {
    localStorage.setItem(`${STATS_PREFIX}${profileId}`, JSON.stringify(nextStats));
  } catch {
    // ignore quota error
  }
  return nextStats;
}


