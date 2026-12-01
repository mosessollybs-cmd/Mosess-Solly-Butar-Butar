import type {
  AudioSettings,
  Playlist,
  SavedOnlineRecord,
  StoredLocalTrackRecord,
  Track,
} from "../types/music";

const DB_NAME = "aura_sound_db";
const DB_VERSION = 1;

const STORE_LOCAL_TRACKS = "local_tracks";
const STORE_SAVED_ONLINE = "saved_online";
const STORE_PLAYLISTS = "playlists";
const STORE_LYRICS = "lyrics";
const STORE_SETTINGS = "settings";

export const DEFAULT_SETTINGS: AudioSettings = {
  volume: 0.85,
  shuffle: false,
  repeatMode: "off",
  eqPreset: "Flat",
  eqBands: [0, 0, 0, 0, 0],
  bassBoost: false,
  bassBoostAmount: 0,
  subBassPunch: 0,
  trebleClarity: 0,
  vocalBoost: 0,
  autoNormalize: false,
  crossfadeSeconds: 0,
  gaplessPlayback: true,
  lyricTextSize: "normal",
  ambientIntensity: "balanced",
  dataSaverCovers: false,
  visualizerEnabled: true,
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_LOCAL_TRACKS)) {
        db.createObjectStore(STORE_LOCAL_TRACKS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SAVED_ONLINE)) {
        db.createObjectStore(STORE_SAVED_ONLINE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_LYRICS)) {
        db.createObjectStore(STORE_LYRICS, { keyPath: "trackId" });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalTrack(record: StoredLocalTrackRecord): Promise<void> {
  await withStore(STORE_LOCAL_TRACKS, "readwrite", (store) => store.put(record));
}

export async function getAllLocalTracksMetadata(): Promise<Track[]> {
  const records = await withStore<StoredLocalTrackRecord[]>(STORE_LOCAL_TRACKS, "readonly", (store) =>
    store.getAll()
  );
  return records
    .map((r) => {
      const { fileBlob: _blob, fileName: _fn, fileSize: _fs, ...meta } = r;
      return meta;
    })
    .sort((a, b) => b.addedAt - a.addedAt);
}

export async function getLocalTrackBlob(id: string): Promise<Blob | null> {
  const record = await withStore<StoredLocalTrackRecord | undefined>(
    STORE_LOCAL_TRACKS,
    "readonly",
    (store) => store.get(id)
  );
  return record?.fileBlob ?? null;
}

export async function updateLocalTrackAnalysis(
  id: string,
  patch: Partial<Pick<Track, "bpm" | "energy" | "brightness" | "dominantColor" | "duration">>
): Promise<void> {
  const record = await withStore<StoredLocalTrackRecord | undefined>(
    STORE_LOCAL_TRACKS,
    "readonly",
    (store) => store.get(id)
  );
  if (!record) return;
  await withStore(STORE_LOCAL_TRACKS, "readwrite", (store) =>
    store.put({ ...record, ...patch })
  );
}

export async function deleteLocalTrack(id: string): Promise<void> {
  await withStore(STORE_LOCAL_TRACKS, "readwrite", (store) => store.delete(id));
}

function savedKey(trackId: string, profileId?: string): string {
  return profileId ? `${profileId}::${trackId}` : trackId;
}

const LIKED_STORAGE_PREFIX = "aura_sound_liked_tracks_v1_";

function getLikedStorageKey(profileId?: string): string {
  return `${LIKED_STORAGE_PREFIX}${profileId || "default"}`;
}

function upgradeTrackArtwork(track: Track): Track {
  if (!track.coverUrl) return track;
  const hd = track.coverUrl
    .replace(/100x100bb/gi, "800x800bb")
    .replace(/\/\d+x\d+bb\./gi, "/800x800bb.");
  return hd === track.coverUrl ? track : { ...track, coverUrl: hd };
}

export function getLikedTracksFromLocalStorage(profileId?: string): Track[] {
  try {
    const raw = localStorage.getItem(getLikedStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is Track => Boolean(t && typeof t === "object" && (t as Track).id))
      .map(upgradeTrackArtwork)
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  } catch {
    return [];
  }
}

export function saveLikedTracksToLocalStorage(tracks: Track[], profileId?: string): void {
  try {
    localStorage.setItem(
      getLikedStorageKey(profileId),
      JSON.stringify(tracks.map(upgradeTrackArtwork))
    );
  } catch {
    // ignore storage quota errors
  }
}

export async function saveOnlineTrack(track: Track, profileId?: string): Promise<void> {
  const normalized = upgradeTrackArtwork({ ...track, addedAt: track.addedAt || Date.now() });
  const existing = getLikedTracksFromLocalStorage(profileId).filter(
    (t) => t.id !== normalized.id
  );
  saveLikedTracksToLocalStorage([normalized, ...existing], profileId);

  try {
    const record: SavedOnlineRecord = {
      ...normalized,
      id: savedKey(normalized.id, profileId),
      externalId: normalized.externalId || normalized.id,
      profileId,
    };
    await withStore(STORE_SAVED_ONLINE, "readwrite", (store) => store.put(record));
  } catch {
    // localStorage remains authoritative
  }
}

export async function getSavedOnlineTracks(profileId?: string): Promise<Track[]> {
  const localLiked = getLikedTracksFromLocalStorage(profileId);
  try {
    const rows = await withStore<SavedOnlineRecord[]>(STORE_SAVED_ONLINE, "readonly", (store) =>
      store.getAll()
    );
    const idbTracks = rows
      .filter((r) => !profileId || r.profileId === profileId || !r.profileId)
      .map((r) =>
        upgradeTrackArtwork({
          ...r,
          id: r.externalId || r.id.replace(`${profileId}::`, ""),
        })
      );

    if (idbTracks.length === 0) return localLiked;
    if (localLiked.length === 0) {
      saveLikedTracksToLocalStorage(idbTracks, profileId);
      return idbTracks.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }

    // localStorage is primary; merge any older IndexedDB tracks only if never unliked
    const seen = new Set(localLiked.map((t) => t.id));
    const merged = [...localLiked];
    for (const t of idbTracks) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        merged.push(t);
      }
    }
    return merged.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  } catch {
    return localLiked;
  }
}

export async function removeSavedOnlineTrack(trackId: string, profileId?: string): Promise<void> {
  const remaining = getLikedTracksFromLocalStorage(profileId).filter((t) => t.id !== trackId);
  saveLikedTracksToLocalStorage(remaining, profileId);

  try {
    await withStore(STORE_SAVED_ONLINE, "readwrite", (store) =>
      store.delete(savedKey(trackId, profileId))
    );
    if (profileId) {
      await withStore(STORE_SAVED_ONLINE, "readwrite", (store) => store.delete(trackId));
    }
  } catch {
    // localStorage already updated
  }
}

const PLAYLISTS_STORAGE_PREFIX = "spitifi_playlists_v1_";

function getPlaylistsStorageKey(profileId?: string): string {
  return `${PLAYLISTS_STORAGE_PREFIX}${profileId || "default"}`;
}

function readPlaylistsLocalStorage(profileId?: string): Playlist[] {
  try {
    const raw = localStorage.getItem(getPlaylistsStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? (parsed as Playlist[]).filter((p) => Boolean(p && p.id && p.name))
      : [];
  } catch {
    return [];
  }
}

function writePlaylistsLocalStorage(playlists: Playlist[], profileId?: string): void {
  try {
    localStorage.setItem(getPlaylistsStorageKey(profileId), JSON.stringify(playlists));
  } catch {
    // ignore quota error
  }
}

export async function savePlaylist(playlist: Playlist, profileId?: string): Promise<void> {
  const pid = playlist.profileId || profileId;
  const normalized: Playlist = { ...playlist, profileId: pid };
  const existing = readPlaylistsLocalStorage(pid).filter((p) => p.id !== normalized.id);
  writePlaylistsLocalStorage([normalized, ...existing], pid);

  try {
    await withStore(STORE_PLAYLISTS, "readwrite", (store) => store.put(normalized));
  } catch {
    // localStorage remains persisted
  }
}

export async function getAllPlaylists(profileId?: string): Promise<Playlist[]> {
  const localPls = readPlaylistsLocalStorage(profileId);
  try {
    const rows = await withStore<Playlist[]>(STORE_PLAYLISTS, "readonly", (store) => store.getAll());
    const idbPls = rows.filter((p) => !profileId || p.profileId === profileId || !p.profileId);

    const byId = new Map<string, Playlist>();
    for (const p of [...localPls, ...idbPls]) {
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
    const merged = Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
    if (merged.length > 0 && localPls.length === 0) {
      writePlaylistsLocalStorage(merged, profileId);
    }
    return merged;
  } catch {
    return localPls.sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function deletePlaylist(id: string, profileId?: string): Promise<void> {
  const remaining = readPlaylistsLocalStorage(profileId).filter((p) => p.id !== id);
  writePlaylistsLocalStorage(remaining, profileId);
  try {
    await withStore(STORE_PLAYLISTS, "readwrite", (store) => store.delete(id));
  } catch {
    // localStorage already updated
  }
}

export async function saveLyrics(trackId: string, lyrics: string): Promise<void> {
  await withStore(STORE_LYRICS, "readwrite", (store) =>
    store.put({ trackId, lyrics, updatedAt: Date.now() })
  );
}

export async function getLyrics(trackId: string): Promise<string> {
  const row = await withStore<{ trackId: string; lyrics: string } | undefined>(
    STORE_LYRICS,
    "readonly",
    (store) => store.get(trackId)
  );
  return row?.lyrics ?? "";
}

export async function saveAudioSettings(settings: AudioSettings, profileId?: string): Promise<void> {
  const key = profileId ? `audio_settings_${profileId}` : "audio_settings";
  await withStore(STORE_SETTINGS, "readwrite", (store) =>
    store.put({ key, value: settings })
  );
}

export async function getAudioSettings(profileId?: string): Promise<AudioSettings> {
  try {
    const key = profileId ? `audio_settings_${profileId}` : "audio_settings";
    const row = await withStore<{ key: string; value: AudioSettings } | undefined>(
      STORE_SETTINGS,
      "readonly",
      (store) => store.get(key)
    );
    if (!row?.value) return DEFAULT_SETTINGS;
    const rawPreset = row.value.eqPreset as string;
    const migratedPreset =
      rawPreset === "Bass Boost"
        ? "Deep Bass"
        : rawPreset === "Night Calm"
        ? "R&B / Hip-Hop"
        : row.value.eqPreset;
    const merged: AudioSettings = {
      ...DEFAULT_SETTINGS,
      ...row.value,
      eqPreset: migratedPreset,
      bassBoostAmount:
        typeof row.value.bassBoostAmount === "number"
          ? row.value.bassBoostAmount
          : row.value.bassBoost
          ? 65
          : 0,
    };
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function clearSonusLocalCaches(): Promise<void> {
  try {
    localStorage.removeItem("sonus_hd_artwork_cache_v2");
  } catch {
    // ignore storage error
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_LYRICS, "readwrite");
      const store = tx.objectStore(STORE_LYRICS);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore IndexedDB error
  }
}

const MIX_COVERS_PREFIX = "sonus_mix_covers_v1_";

export function getCustomMixCovers(profileId?: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(`${MIX_COVERS_PREFIX}${profileId || "default"}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveCustomMixCover(
  mixId: string,
  coverUrl: string,
  profileId?: string
): Record<string, string> {
  const existing = getCustomMixCovers(profileId);
  const next = { ...existing, [mixId]: coverUrl };
  try {
    localStorage.setItem(`${MIX_COVERS_PREFIX}${profileId || "default"}`, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}
