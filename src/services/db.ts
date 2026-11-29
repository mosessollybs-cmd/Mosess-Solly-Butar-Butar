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

export async function saveOnlineTrack(track: Track, profileId?: string): Promise<void> {
  const record: SavedOnlineRecord = {
    ...track,
    id: savedKey(track.id, profileId),
    externalId: track.externalId || track.id,
    profileId,
  };
  await withStore(STORE_SAVED_ONLINE, "readwrite", (store) => store.put(record));
}

export async function getSavedOnlineTracks(profileId?: string): Promise<Track[]> {
  const rows = await withStore<SavedOnlineRecord[]>(STORE_SAVED_ONLINE, "readonly", (store) =>
    store.getAll()
  );
  return rows
    .filter((r) => !profileId || r.profileId === profileId || !r.profileId)
    .map((r) => ({
      ...r,
      id: r.externalId || r.id.replace(`${profileId}::`, ""),
    }))
    .sort((a, b) => b.addedAt - a.addedAt);
}

export async function removeSavedOnlineTrack(trackId: string, profileId?: string): Promise<void> {
  await withStore(STORE_SAVED_ONLINE, "readwrite", (store) =>
    store.delete(savedKey(trackId, profileId))
  );
  if (profileId) {
    await withStore(STORE_SAVED_ONLINE, "readwrite", (store) => store.delete(trackId));
  }
}

export async function savePlaylist(playlist: Playlist, profileId?: string): Promise<void> {
  await withStore(STORE_PLAYLISTS, "readwrite", (store) =>
    store.put({ ...playlist, profileId: playlist.profileId || profileId })
  );
}

export async function getAllPlaylists(profileId?: string): Promise<Playlist[]> {
  const rows = await withStore<Playlist[]>(STORE_PLAYLISTS, "readonly", (store) => store.getAll());
  return rows
    .filter((p) => !profileId || p.profileId === profileId || !p.profileId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deletePlaylist(id: string): Promise<void> {
  await withStore(STORE_PLAYLISTS, "readwrite", (store) => store.delete(id));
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
    return row?.value ? { ...DEFAULT_SETTINGS, ...row.value } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
