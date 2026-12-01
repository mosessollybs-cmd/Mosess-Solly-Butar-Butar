export type TrackSourceType = "local" | "youtube" | "stream";

export type OnlineGenreCategory =
  | "R&B & Chill"
  | "Pop Barat"
  | "Hip-Hop"
  | "Indo Santai"
  | "Nge-Beat / Workout"
  | "House Music";

export type OnlineGenreFilter = "Semua Hits" | OnlineGenreCategory;

export type DynamicGenreFeedKey =
  | "all"
  | "indo-hits"
  | "indo-indie"
  | "global-pop-rnb"
  | "house-music"
  | "phonk-electronic"
  | "chill-night"
  | "angel-gerxmvp";

export interface Track {
  id: string;
  externalId?: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  format: string;
  bitrate?: number; // kbps
  sampleRate?: number; // Hz
  bpm?: number;
  energy?: number; // 0..1
  brightness?: number; // 0..1
  dominantColor?: string; // hex e.g. #163832
  coverUrl: string;
  streamUrl?: string;
  youtubeId?: string;
  searchQuery?: string;
  sourceType: TrackSourceType;
  downloadable?: boolean;
  lyrics?: string;
  addedAt: number;
  genre?: string;
  moodCategory?: OnlineGenreCategory;
  isExplicit?: boolean;
}

export interface StoredLocalTrackRecord extends Track {
  fileBlob?: Blob;
  fileName?: string;
  fileSize?: number;
}

export interface Playlist {
  id: string;
  profileId?: string;
  name: string;
  description?: string;
  coverUrl?: string;
  colorHex?: string;
  savedMixId?: string;
  trackIds: string[];
  cachedTracks?: Track[];
  createdAt: number;
}

export interface SearchMixPlaylist {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  creator: string;
  badgeLabel: string;
  colorHex?: string;
  tracks: Track[];
}

export interface SavedOnlineRecord extends Track {
  profileId?: string;
}

export type EQPresetName =
  | "Flat"
  | "Deep Bass"
  | "Bass & Treble"
  | "R&B / Hip-Hop"
  | "Electronic / House"
  | "Vocal Clear"
  | "Custom";

export type EQBands = [number, number, number, number, number]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz (-12 to +12 dB)

export type RepeatMode = "off" | "all" | "one";

export interface AudioSettings {
  volume: number; // 0..1
  shuffle: boolean;
  repeatMode: RepeatMode;
  eqPreset: EQPresetName;
  eqBands: EQBands;
  bassBoost: boolean;
  bassBoostAmount: number; // 0..100
  subBassPunch: number; // 0..100
  trebleClarity: number; // 0..100
  vocalBoost: number; // 0..100
  autoNormalize: boolean;
  crossfadeSeconds: number; // 0..12
  gaplessPlayback: boolean;
  lyricTextSize: "normal" | "large";
  ambientIntensity: "subtle" | "balanced" | "vibrant";
  dataSaverCovers: boolean;
  visualizerEnabled: boolean;
}

export interface ChartTrack {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  coverUrl: string;
  country: "us" | "id";
  regionTag?: "Global" | "Indonesia";
  moodCategory?: OnlineGenreCategory;
  duration?: number;
  streamUrl?: string;
  youtubeId?: string;
  isExplicit?: boolean;
}

export interface AIOnlineRecommendation {
  title: string;
  artist: string;
  searchQuery: string;
  vibe: string;
  bpmEstimate: number;
}

export interface AIDJMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  mode?: "gemini" | "offline-analyzer";
  moodLabel?: string;
  eqSuggestion?: EQPresetName;
  matchedTracks?: Track[];
  onlineRecommendations?: AIOnlineRecommendation[];
  timestamp: number;
}

export interface UserProfile {
  id: string;
  username: string;
  avatarUrl: string;
  pinHash?: string;
  createdAt: number;
}

export interface AuthSession {
  profileId: string;
  sessionToken: string;
  loggedInAt: number;
}

export interface RecentPlayEntry {
  track: Track;
  playedAt: number;
  playCount: number;
}

export interface ProfileListeningStats {
  totalPlays: number;
  recentTracks: RecentPlayEntry[];
}

