import type {
  ChartTrack,
  DynamicGenreFeedKey,
  OnlineGenreCategory,
  SearchMixPlaylist,
  Track,
} from "../types/music";
import { CURATED_TOP_HITS_ORIGINAL, INITIAL_TOP_HITS_CHART } from "../data/officialHits";
import { DEFAULT_COVER_IMAGE } from "./trackImporter";

const HD_ARTWORK_CACHE_KEY = "spitifi_hd_artwork_cache_v1";
const memoryArtworkCache = new Map<string, string>();

function loadArtworkCacheFromStorage(): void {
  if (memoryArtworkCache.size > 0) return;
  try {
    const raw = localStorage.getItem(HD_ARTWORK_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.startsWith("http")) {
        memoryArtworkCache.set(k, v);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function persistArtworkCacheEntry(key: string, url: string): void {
  memoryArtworkCache.set(key, url);
  try {
    const entries = Array.from(memoryArtworkCache.entries()).slice(-250);
    localStorage.setItem(HD_ARTWORK_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage quota
  }
}

function artworkCacheKey(title: string, artist: string): string {
  return `${title.toLowerCase().replace(/[^a-z0-9]/g, "")}__${artist
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")}`;
}

const AUDIUS_HOSTS = [
  "https://discoveryprovider.audius.co",
  "https://api.audius.co",
] as const;

const PIPED_SEARCH_HOSTS = [
  "https://api.piped.private.coffee",
  "https://pipedapi.kavin.rocks",
] as const;

const INVIDIOUS_SEARCH_HOSTS = [
  "https://inv.tux.pizza",
  "https://invidious.nerdvpn.de",
] as const;

interface AudiusTrackItem {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  mood?: string;
  user?: {
    name?: string;
    handle?: string;
  };
  artwork?: {
    "150x150"?: string;
    "480x480"?: string;
    "1000x1000"?: string;
  } | null;
}

interface AudiusResponse {
  data?: AudiusTrackItem[];
}

interface PipedSearchItem {
  url?: string;
  type?: string;
  title?: string;
  thumbnail?: string;
  uploaderName?: string;
  duration?: number;
}

interface PipedSearchResponse {
  items?: PipedSearchItem[];
}

interface InvidiousSearchItem {
  type?: string;
  videoId?: string;
  title?: string;
  author?: string;
  lengthSeconds?: number;
  videoThumbnails?: Array<{ url?: string; quality?: string }>;
}

interface ItunesMetadataItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
  country?: string;
  trackExplicitness?: string;
}

interface ItunesMetadataResponse {
  results?: ItunesMetadataItem[];
}

/**
 * Upgrades artwork URLs (iTunes, Audius, YouTube, Piped/Google) to crisp HD resolution (800px–1000px).
 * Strictly used for cover art ONLY — iTunes previewUrl is NEVER accessed or used for audio.
 */
export function upgradeArtworkToHD(url?: string): string {
  if (!url) return "";
  let out = url.trim();
  if (!out) return "";
  if (out.startsWith("http://")) {
    out = `https://${out.slice(7)}`;
  }
  if (/mzstatic\.com/i.test(out)) {
    return out.replace(/\d{2,4}x\d{2,4}(bb|cc|sr)?/i, "1000x1000bb");
  }
  if (/audius/i.test(out) && /(150x150|480x480)\.jpg/i.test(out)) {
    return out.replace(/(150x150|480x480)\.jpg/i, "1000x1000.jpg");
  }
  if (/i\.ytimg\.com\/vi\/([^/]+)\/(default|mqdefault)\.jpg/i.test(out)) {
    return out.replace(/\/(default|mqdefault)\.jpg/i, "/hqdefault.jpg");
  }
  if (/=w\d+-h\d+/i.test(out)) {
    return out.replace(/=w\d+-h\d+[^&?]*/i, "=w1000-h1000-l90-rj");
  }
  return out;
}

function getAudiusArtworkHD(artwork?: AudiusTrackItem["artwork"]): string {
  if (!artwork) return DEFAULT_COVER_IMAGE;
  const raw = artwork["1000x1000"] || artwork["480x480"] || artwork["150x150"] || "";
  return upgradeArtworkToHD(raw) || DEFAULT_COVER_IMAGE;
}

const JUNK_SPAM_PATTERN =
  /free\s*download|unofficial(?:\s*song|\s*audio|\s*release)?|unfinished(?:\s*song|\s*demo)?|unreleased\s*(?:snippet|leak|version)|leaked\s*(?:song|audio)|full\s*leak|\bisrc\b|\b[A-Z]{2}[-_]?[A-Z0-9]{3}[-_]?\d{2}[-_]?\d{5}\b|no\s*copyright|royalty\s*free|ai\s*cover|ai\s*generated|made\s*with\s*suno|udio\s*ai|suno\s*ai|rvc\s*ai|\bai\s*voice\b|\bai\s*version\b|\bai\s*remix\b|name\s*that\s*tune|karaoke|ringtone|8d\s*audio|full\s*album\s*mix|nonstop\s*dj\s*set|1\s*hour\s*loop|mashup|nightcore|amateur\s*cover|(?:guitar|piano|vocal|acoustic|drum|violin|bass|flute)\s*cover|tribute\s*band|originally\s*performed\s*by|type\s*beat|bootleg|rework|re-?edit|vip\s*mix|club\s*mix|dj\s*mix|reupload|how\s*to\s*play|song\s*reaction|music\s*tutorial|\b(?:mp3|wav|flac)\s*download\b|test\s*track\s*\d*/i;

const UNOFFICIAL_FLIP_REMIX_PATTERN =
  /\b(flip|re[-\s]?flex|reflex|remix|remixed|bootleg|rework|mashup|re-?edit|vip\s*mix|club\s*mix|extended\s*mix|dj\s*mix|dj\s*edit|fan\s*edit)\b/i;

export function isCleanMusicResult(title: string, uploader: string, rawQuery = ""): boolean {
  const rawCombined = `${title} ${uploader}`;
  const combined = rawCombined.toLowerCase();
  const titleLower = title.toLowerCase();
  const q = rawQuery.toLowerCase();

  // Always reject obvious ISRC dumps, "Free Download", "Unofficial", "Unfinished", type beats, etc.
  if (
    /\b[A-Z]{2}[-_]?[A-Z0-9]{3}[-_]?\d{2}[-_]?\d{5}\b/.test(rawCombined) ||
    /free\s*download|unofficial|unfinished|type\s*beat|\bisrc\b|ringtone|karaoke|reupload|ai\s*cover|suno\s*ai|udio\s*ai|no\s*copyright|royalty\s*free|test\s*track/i.test(
      combined
    )
  ) {
    const allowExplicitSpamSearch = /karaoke|instrumental|8d|ringtone/.test(q);
    if (!allowExplicitSpamSearch) return false;
  }

  // Strictly block flip / re-flex / reflex / bootleg / rework / mashup / unofficial remixes & edits
  // unless user explicitly typed that modifier in their search query
  if (UNOFFICIAL_FLIP_REMIX_PATTERN.test(combined)) {
    const matched = combined.match(UNOFFICIAL_FLIP_REMIX_PATTERN)?.[1]?.toLowerCase() || "";
    const normalizedMod = matched.replace(/[\s-]+/g, "");
    const normalizedQuery = q.replace(/[\s-]+/g, "");
    const userRequestedModifier =
      (matched && q.includes(matched)) ||
      (normalizedMod && normalizedQuery.includes(normalizedMod));
    if (!userRequestedModifier) return false;
  }

  // Block generic "(edit)" / "[edit]" / "edit" unofficial uploads while permitting official "(Radio Edit)"
  if (
    /\bedit\b/i.test(titleLower) &&
    !/\bradio\s*edit\b/i.test(titleLower) &&
    !/\bedit\b/i.test(q)
  ) {
    return false;
  }

  // Allow official GERXMVP / SAY3AM studio tracks (including their official SPED UP / SLOWED releases)
  // AFTER all flip / remix / re-flex / unofficial checks above have passed
  if (/gerxmvp|say3am/.test(combined)) {
    if (
      /mashup|bootleg|rework|flip|re[-\s]?flex|reflex|remix|cover|karaoke|type\s*beat|tribute/i.test(
        combined
      ) &&
      !/remix/.test(q)
    ) {
      return false;
    }
    return true;
  }

  const allowNoise = /karaoke|instrumental|8d|ringtone|ai cover|nightcore/.test(q);
  if (!allowNoise && JUNK_SPAM_PATTERN.test(combined)) {
    return false;
  }

  // Block unofficial slowed + reverb / sped up uploads unless user explicitly asked
  if (
    !/slowed|reverb|sped/.test(q) &&
    (/slowed\s*(\+|&|and|n)\s*reverb/i.test(combined) || /\bsped\s*up\b/i.test(titleLower))
  ) {
    return false;
  }

  // Reject bare filenames like "IMG_1234" or track titles with raw extensions
  if (/\.(mp3|wav|m4a|flac|aac|ogg)$/i.test(title.trim())) {
    return false;
  }

  return true;
}

function cleanTrackDisplayMeta(rawTitle: string, rawUploader: string): {
  title: string;
  artist: string;
} {
  let title = rawTitle
    .replace(
      /\[(?:official|lyric|lyrics|audio|hd|hq|mv|video|mp3|128kbps|192kbps|320kbps)[^\]]*\]/gi,
      ""
    )
    .replace(
      /\((?:official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?(?:\s*video)?)|lyric(?:s)?(?:\s*video)?|audio|hd|hq|\d{2,3}\s*kbps|mp3[_\s]*\d*k?)\)/gi,
      ""
    )
    .replace(/\s{2,}/g, " ")
    .trim();

  let artist = rawUploader.trim() || "Unknown Artist";

  const dashSplit = title.match(/^([^–-]{2,42}?)\s[-–]\s(.{2,})$/);
  if (dashSplit) {
    const candidateArtist = dashSplit[1].trim();
    const candidateTitle = dashSplit[2].trim();
    if (candidateTitle.length >= 2 && candidateArtist.length >= 2) {
      artist = candidateArtist;
      title = candidateTitle;
    }
  }

  return {
    title: title || rawTitle.trim() || "Untitled Track",
    artist,
  };
}

function normalizeTitleTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        !["the", "and", "feat", "with", "official", "audio", "live"].includes(w)
    );
}

function titlesTooSimilar(a: string, b: string): boolean {
  const normA = a.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normB = b.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!normA || !normB) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return true;
  const tokA = normalizeTitleTokens(a);
  const tokB = new Set(normalizeTitleTokens(b));
  if (tokA.length === 0 || tokB.size === 0) return false;
  const overlap = tokA.filter((t) => tokB.has(t)).length;
  return overlap / Math.min(tokA.length, tokB.size) >= 0.7;
}

export function artistsShareTokens(a: string, b: string): boolean {
  const normFullA = a.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normFullB = b.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!normFullA || !normFullB) return false;
  if (
    normFullA === normFullB ||
    (normFullA.length >= 4 && normFullB.includes(normFullA)) ||
    (normFullB.length >= 4 && normFullA.includes(normFullB))
  ) {
    return true;
  }

  const tokA = a
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !["the", "and", "feat", "with"].includes(w));
  const tokB = b
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !["the", "and", "feat", "with"].includes(w));
  if (tokA.length === 0 || tokB.length === 0) return false;
  const setB = new Set(tokB);
  return tokA.some((tok) => setB.has(tok));
}

function hasVersionMismatch(candidateTitle: string, targetTitle: string): boolean {
  const cand = candidateTitle.toLowerCase();
  const targ = targetTitle.toLowerCase();
  const modifiers = [
    "flip",
    "re-flex",
    "reflex",
    "bootleg",
    "rework",
    "mashup",
    "vip",
    "sped up",
    "slowed",
    "remix",
    "cover",
    "karaoke",
    "instrumental",
    "live",
    "acoustic",
    "nightcore",
    "8d",
    "reverb",
    "parody",
  ];
  for (const mod of modifiers) {
    if (cand.includes(mod) && !targ.includes(mod)) {
      return true;
    }
  }
  if (/\bedit\b/i.test(cand) && !/\bedit\b/i.test(targ)) return true;
  if (targ.includes("sped up") && !cand.includes("sped up")) return true;
  if (targ.includes("slowed") && !cand.includes("slowed")) return true;
  return false;
}

function scoreAudioResolutionCandidate(candidate: Track, target: Track): number {
  const titleMatch = titlesTooSimilar(candidate.title, target.title);
  if (!titleMatch) return -999;

  if (hasVersionMismatch(candidate.title, target.title)) return -999;

  const combinedCand = `${candidate.artist} ${candidate.title}`;
  const artistMatch =
    artistsShareTokens(candidate.artist, target.artist) ||
    artistsShareTokens(combinedCand, target.artist);
  if (!artistMatch) return -999;

  let score = 40;
  const normCandTitle = candidate.title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normTargetTitle = target.title.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normCandTitle === normTargetTitle) score += 35;

  if (artistsShareTokens(candidate.artist, target.artist)) score += 35;
  if (/topic|official/i.test(`${candidate.album} ${candidate.artist} ${candidate.title}`)) {
    score += 30;
  }

  if (target.duration >= 45 && candidate.duration >= 45) {
    const diff = Math.abs(target.duration - candidate.duration);
    if (diff > 55) return -999;
    if (diff <= 6) score += 60;
    else if (diff <= 15) score += 35;
    else if (diff <= 30) score += 10;
    else score -= 25;
  }

  return score;
}

function inferMoodCategory(genre?: string, hint = ""): OnlineGenreCategory {
  const g = `${genre || ""} ${hint}`.toLowerCase();
  if (
    /indo|indonesia|tulus|hindia|pamungkas|bernadya|juicy|mahalini|niki|nadin|fourtwnty|kunto|sal priadi|feast|dewa|sheila|yovie|raisa|lyodra|tiara|rizky|fiersa/.test(
      g
    )
  ) {
    return "Indo Santai";
  }
  if (
    /house|deep house|tropical house|tech house|slap house|disclosure|fred again|calvin harris|tiesto|tiësto|meduza|kygo|robin schulz|fisher/.test(
      g
    )
  ) {
    return "House Music";
  }
  if (/hip|rap|trap/.test(g)) return "Hip-Hop";
  if (/r&b|soul|chill|lofi|acoustic|night|slowed/.test(g)) return "R&B & Chill";
  if (/electronic|dance|edm|techno|workout|synth|phonk|gerxmvp|sped/.test(g)) {
    return "Nge-Beat / Workout";
  }
  return "Pop Barat";
}

function mapAudiusTrack(
  item: AudiusTrackItem,
  host: string,
  queryHint = ""
): Track | null {
  if (!item.id || !item.title) return null;
  const dur = Number(item.duration) || 0;
  // Reject tiny <45s samples and multi-hour DJ mixes (>12m), keep all real tracks & phonk
  if (dur < 45 || dur > 720) return null;

  const rawUploader = item.user?.name || item.user?.handle || "";
  if (!isCleanMusicResult(item.title, rawUploader, queryHint)) return null;

  const cleaned = cleanTrackDisplayMeta(item.title, rawUploader);
  return {
    id: `audius_${item.id}`,
    externalId: item.id,
    title: cleaned.title,
    artist: cleaned.artist,
    album: item.genre ? `${item.genre} · Full Audio` : "Audius Full Stream",
    duration: Math.round(dur),
    format: "MP3 FULL",
    coverUrl: getAudiusArtworkHD(item.artwork),
    streamUrl: `${host}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=Sonus`,
    sourceType: "stream",
    searchQuery: `${cleaned.title} ${cleaned.artist}`,
    downloadable: true,
    genre: item.genre || "Music",
    moodCategory: inferMoodCategory(
      item.genre,
      `${cleaned.title} ${cleaned.artist} ${queryHint}`
    ),
    addedAt: Date.now(),
  };
}

async function fetchAudiusJson(
  path: string,
  signal?: AbortSignal
): Promise<{ host: string; data: AudiusTrackItem[] }> {
  for (const host of AUDIUS_HOSTS) {
    try {
      const resp = await fetch(`${host}${path}`, {
        signal,
        headers: { Accept: "application/json" },
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as AudiusResponse;
      if (Array.isArray(json.data)) {
        return { host, data: json.data };
      }
    } catch {
      if (signal?.aborted) throw new Error("Aborted");
    }
  }
  return { host: AUDIUS_HOSTS[0], data: [] };
}

function extractVideoIdFromUrl(url?: string): string | null {
  if (!url) return null;
  const match = url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (match) return match[1];
  const shortMatch = url.match(/([a-zA-Z0-9_-]{11})$/);
  return shortMatch ? shortMatch[1] : null;
}

async function searchPipedMusicFallback(
  query: string,
  limit = 16,
  signal?: AbortSignal
): Promise<Track[]> {
  for (const host of PIPED_SEARCH_HOSTS) {
    try {
      const resp = await fetch(
        `${host}/search?q=${encodeURIComponent(query)}&filter=music_songs`,
        { signal }
      );
      if (!resp.ok) continue;
      const data = (await resp.json()) as PipedSearchResponse;
      const results: Track[] = [];
      for (const item of data.items || []) {
        const videoId = extractVideoIdFromUrl(item.url);
        const dur = Number(item.duration) || 0;
        if (!videoId || !item.title || dur < 45 || dur > 720) continue;
        const uploader = item.uploaderName || "Official Audio";
        if (!isCleanMusicResult(item.title, uploader, query)) continue;
        const cleaned = cleanTrackDisplayMeta(
          item.title,
          uploader.replace(/\s*-\s*Topic$/i, "")
        );
        results.push({
          id: `yt_${videoId}`,
          externalId: videoId,
          youtubeId: videoId,
          title: cleaned.title,
          artist: cleaned.artist,
          album: "Full Track Audio",
          duration: Math.round(dur),
          format: "FULL TRACK",
          coverUrl: upgradeArtworkToHD(item.thumbnail) || DEFAULT_COVER_IMAGE,
          sourceType: "youtube",
          searchQuery: `${cleaned.title} ${cleaned.artist}`,
          downloadable: false,
          moodCategory: inferMoodCategory(
            "",
            `${cleaned.title} ${cleaned.artist} ${query}`
          ),
          addedAt: Date.now(),
        });
        if (results.length >= limit) break;
      }
      if (results.length > 0) return results;
    } catch {
      if (signal?.aborted) return [];
    }
  }
  return [];
}

async function searchInvidiousMusicFallback(
  query: string,
  limit = 12,
  signal?: AbortSignal
): Promise<Track[]> {
  for (const host of INVIDIOUS_SEARCH_HOSTS) {
    try {
      const resp = await fetch(
        `${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
        { signal }
      );
      if (!resp.ok) continue;
      const items = (await resp.json()) as InvidiousSearchItem[];
      if (!Array.isArray(items)) continue;
      const results: Track[] = [];
      for (const item of items) {
        const videoId = item.videoId;
        const dur = Number(item.lengthSeconds) || 0;
        if (!videoId || !item.title || dur < 45 || dur > 720) continue;
        const uploader = item.author || "Official Audio";
        if (!isCleanMusicResult(item.title, uploader, query)) continue;
        const cleaned = cleanTrackDisplayMeta(
          item.title,
          uploader.replace(/\s*-\s*Topic$/i, "")
        );
        const thumb =
          item.videoThumbnails?.[0]?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        results.push({
          id: `yt_${videoId}`,
          externalId: videoId,
          youtubeId: videoId,
          title: cleaned.title,
          artist: cleaned.artist,
          album: "Full Track Audio",
          duration: Math.round(dur),
          format: "FULL TRACK",
          coverUrl: upgradeArtworkToHD(thumb) || DEFAULT_COVER_IMAGE,
          sourceType: "youtube",
          searchQuery: `${cleaned.title} ${cleaned.artist}`,
          downloadable: false,
          moodCategory: inferMoodCategory(
            "",
            `${cleaned.title} ${cleaned.artist} ${query}`
          ),
          addedAt: Date.now(),
        });
        if (results.length >= limit) break;
      }
      if (results.length > 0) return results;
    } catch {
      if (signal?.aborted) return [];
    }
  }
  return [];
}

/**
 * Searches global official music catalog via public iTunes Search API (limit=50, offset supported).
 * STRICTLY extracts metadata (title, artist, album, HD 800x800 artwork, full trackTimeMillis duration).
 * NEVER accesses or stores previewUrl — playback resolves via Audius/Piped/YouTube full tracks!
 */
async function searchItunesCatalogMetadata(
  term: string,
  limit = 50,
  offset = 0,
  signal?: AbortSignal,
  countryHint?: "id" | "us"
): Promise<Track[]> {
  try {
    const countryParam = countryHint ? `&country=${countryHint}` : "";
    const resp = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&media=music&entity=song&limit=${Math.min(50, limit)}&offset=${Math.max(
        0,
        offset
      )}${countryParam}`,
      { signal }
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as ItunesMetadataResponse;
    const items = Array.isArray(data.results) ? data.results : [];
    const out: Track[] = [];

    for (const item of items) {
      if (!item.trackName || !item.artistName) continue;
      const dur = item.trackTimeMillis
        ? Math.round(item.trackTimeMillis / 1000)
        : 210;
      if (dur < 45 || dur > 720) continue;
      if (!isCleanMusicResult(item.trackName, item.artistName, term)) continue;

      const tid = item.trackId
        ? `itunes_${item.trackId}`
        : `itunes_${item.trackName.toLowerCase().replace(/[^a-z0-9]/g, "")}_${item.artistName
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")}`;

      out.push({
        id: tid,
        externalId: item.trackId ? String(item.trackId) : undefined,
        title: item.trackName.trim(),
        artist: item.artistName.trim(),
        album: item.collectionName?.trim() || "Official Release",
        duration: dur,
        format: "FULL TRACK",
        coverUrl: upgradeArtworkToHD(item.artworkUrl100) || DEFAULT_COVER_IMAGE,
        sourceType: "youtube",
        searchQuery: `${item.trackName.trim()} ${item.artistName.trim()}`,
        downloadable: false,
        genre: item.primaryGenreName || "Music",
        moodCategory: inferMoodCategory(
          item.primaryGenreName,
          `${item.trackName} ${item.artistName} ${term}`
        ),
        isExplicit: item.trackExplicitness === "explicit",
        addedAt: Date.now(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchItunesArtworkMetadataOnly(
  term: string,
  signal?: AbortSignal
): Promise<{ coverUrl?: string; duration?: number; album?: string } | null> {
  try {
    const resp = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&media=music&entity=song&limit=1`,
      { signal }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as ItunesMetadataResponse;
    const first = data.results?.[0];
    if (!first) return null;
    return {
      coverUrl: upgradeArtworkToHD(first.artworkUrl100),
      duration: first.trackTimeMillis
        ? Math.round(first.trackTimeMillis / 1000)
        : undefined,
      album: first.collectionName,
    };
  } catch {
    return null;
  }
}

/**
 * Hydrates missing or fallback cover artwork using iTunes Search API 800x800bb HD cache.
 * Runs non-destructively and skips tracks that already have verified HD artwork.
 */
export async function hydrateMissingHDArtwork(
  tracks: Track[],
  signal?: AbortSignal,
  maxFetch = 12
): Promise<Track[]> {
  loadArtworkCacheFromStorage();
  const updated = tracks.map((t) => {
    const key = artworkCacheKey(t.title, t.artist);
    const cached = memoryArtworkCache.get(key);
    if (cached && (!t.coverUrl || t.coverUrl === DEFAULT_COVER_IMAGE || /ytimg\.com/i.test(t.coverUrl))) {
      return { ...t, coverUrl: cached };
    }
    if (t.coverUrl && /mzstatic\.com/i.test(t.coverUrl)) {
      const hd = upgradeArtworkToHD(t.coverUrl);
      persistArtworkCacheEntry(key, hd);
      return { ...t, coverUrl: hd };
    }
    return t;
  });

  const needLookup = updated
    .map((t, idx) => ({ t, idx }))
    .filter(
      ({ t }) =>
        t.sourceType !== "local" &&
        (!t.coverUrl || t.coverUrl === DEFAULT_COVER_IMAGE || /ytimg\.com/i.test(t.coverUrl))
    )
    .slice(0, maxFetch);

  if (needLookup.length === 0) return updated;

  const fetched = await Promise.all(
    needLookup.map(({ t }) =>
      fetchItunesArtworkMetadataOnly(`${t.title} ${t.artist}`, signal).catch(() => null)
    )
  );

  needLookup.forEach(({ t, idx }, pos) => {
    const res = fetched[pos];
    if (res?.coverUrl) {
      const key = artworkCacheKey(t.title, t.artist);
      persistArtworkCacheEntry(key, res.coverUrl);
      updated[idx] = {
        ...updated[idx],
        coverUrl: res.coverUrl,
        album: updated[idx].album === "Full Track Audio" && res.album ? res.album : updated[idx].album,
      };
    }
  });

  return updated;
}

export function deduplicateTracks(tracks: Track[], limit: number): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const key = `${t.title.toLowerCase().replace(/[^a-z0-9]/g, "")}__${t.artist
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")}`;
    if (seen.has(key) || seen.has(t.id)) continue;
    seen.add(key);
    seen.add(t.id);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

export function curatedChartToTrack(item: ChartTrack): Track {
  return {
    id: item.id,
    youtubeId: item.youtubeId,
    title: item.title,
    artist: item.artist,
    album: item.album,
    duration: item.duration && item.duration >= 45 ? item.duration : 210,
    format: item.streamUrl ? "MP3 FULL" : "FULL TRACK",
    coverUrl: upgradeArtworkToHD(item.coverUrl) || DEFAULT_COVER_IMAGE,
    streamUrl: item.streamUrl,
    sourceType: item.streamUrl ? "stream" : "youtube",
    searchQuery: `${item.title} ${item.artist}`,
    downloadable: Boolean(item.streamUrl),
    genre: item.genre,
    moodCategory: item.moodCategory,
    isExplicit: item.isExplicit,
    addedAt: Date.now(),
  };
}

export function searchCuratedCatalog(query: string): Track[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return INITIAL_TOP_HITS_CHART.filter((item) => {
    const haystack = `${item.title} ${item.artist} ${item.album} ${item.genre}`.toLowerCase();
    return haystack.includes(q);
  }).map(curatedChartToTrack);
}

/**
 * Interleaves tracks from multiple providers cleanly so search results show both
 * Audius full CORS streams, official iTunes catalog tracks, and Piped/Invidious matches
 * without one source burying the others, while keeping exact artist/title matches on top.
 */
function scoreRelevance(track: Track, query: string): number {
  const q = query.toLowerCase().trim();
  const title = track.title.toLowerCase();
  const artist = track.artist.toLowerCase();
  let score = 0;
  if (title === q) score += 100;
  else if (title.startsWith(q)) score += 65;
  else if (title.includes(q)) score += 45;

  if (artist === q) score += 90;
  else if (artist.includes(q)) score += 55;

  if (/gerxmvp/i.test(`${track.title} ${track.artist}`) && /angel|gerxmvp/i.test(q)) {
    score += 40;
  }
  // Prefer official catalog releases over random user uploads
  if (track.id.startsWith("tophit_") || track.id.startsWith("itunes_")) {
    score += 28;
  }
  if (track.streamUrl) score += 10;
  if (track.youtubeId) score += 8;
  return score;
}

/**
 * UNIVERSAL UNLIMITED SEARCH:
 * Queries Audius Discovery API (limit=50), iTunes Global Catalog API (limit=50),
 * Piped Music API, Invidious fallback, and Instant Curated Catalog in parallel.
 * Returns 50+ relevant tracks for any artist, song, remix, phonk, or ANGEL GERXMVP!
 */
export async function searchFullTracks(
  query: string,
  limit = 65,
  signal?: AbortSignal,
  page = 0
): Promise<Track[]> {
  const clean = query.trim();
  if (!clean) return [];

  const curatedMatches = page === 0 ? searchCuratedCatalog(clean) : [];
  const offset = page * 50;

  const [audiusResult, itunesResults, pipedResults] = await Promise.all([
    fetchAudiusJson(
      `/v1/tracks/search?query=${encodeURIComponent(
        clean
      )}&app_name=Sonus&limit=50&offset=${page * 25}`,
      signal
    ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
    searchItunesCatalogMetadata(clean, 50, offset, signal).catch(() => [] as Track[]),
    searchPipedMusicFallback(clean, 18, signal).catch(() => [] as Track[]),
  ]);

  if (signal?.aborted) return [];

  let videoTracks = pipedResults;
  if (videoTracks.length < 4) {
    const invResults = await searchInvidiousMusicFallback(clean, 12, signal).catch(
      () => [] as Track[]
    );
    videoTracks = [...videoTracks, ...invResults];
  }

  const audiusTracks = audiusResult.data
    .map((item) => mapAudiusTrack(item, audiusResult.host, clean))
    .filter((t): t is Track => Boolean(t));

  // Combine and rank by relevance while keeping rich diversity across all sources
  const combined = [...curatedMatches, ...itunesResults, ...audiusTracks, ...videoTracks];
  combined.sort((a, b) => scoreRelevance(b, clean) - scoreRelevance(a, clean));

  return deduplicateTracks(combined, limit);
}

/**
 * Resolves a ChartTrack, iTunes metadata track, or unstreamed Track into a full-duration
 * playable track matching the exact original Title + Artist + Duration (never wrong covers/songs).
 */
export async function resolveFullTrackStream(
  track: Track,
  signal?: AbortSignal
): Promise<Track | null> {
  if (track.sourceType === "local") return track;
  if (
    track.streamUrl &&
    !/audio-ssl\.itunes\.apple\.com|preview/i.test(track.streamUrl)
  ) {
    return track;
  }

  const baseQuery = track.searchQuery || `${track.title} ${track.artist}`;
  const officialQuery = `${track.title} ${track.artist} official audio`.trim();
  const isSpecialYouTubeArtist = /gerxmvp|say3am/i.test(track.artist);

  // 1. Check Audius only when candidate strictly matches BOTH original Title & Artist & Duration
  if (!isSpecialYouTubeArtist) {
    const audiusResp = await fetchAudiusJson(
      `/v1/tracks/search?query=${encodeURIComponent(baseQuery)}&app_name=Sonus&limit=10`,
      signal
    ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] }));

    const audiusCandidates = audiusResp.data
      .map((item) => mapAudiusTrack(item, audiusResp.host, baseQuery))
      .filter((t): t is Track => Boolean(t));

    const scoredAudius = audiusCandidates
      .map((c) => ({ c, score: scoreAudioResolutionCandidate(c, track) }))
      .filter((x) => x.score >= 70)
      .sort((a, b) => b.score - a.score);

    if (scoredAudius.length > 0) {
      const exactMatch = scoredAudius[0].c;
      return {
        ...track,
        streamUrl: exactMatch.streamUrl,
        coverUrl:
          track.coverUrl && track.coverUrl !== DEFAULT_COVER_IMAGE
            ? track.coverUrl
            : exactMatch.coverUrl,
        duration: track.duration >= 45 ? track.duration : exactMatch.duration,
        format: "MP3 FULL",
        sourceType: "stream",
      };
    }
  }

  // 2. Preserve verified curated youtubeId if already explicitly provided
  if (track.youtubeId) {
    return { ...track, sourceType: "youtube" };
  }

  // 3. Try Express server official YouTube/Topic stream resolver when backend is active
  try {
    const params = new URLSearchParams({ q: officialQuery });
    const resp = await fetch(`/api/online/resolve-track?${params.toString()}`, { signal });
    if (resp.ok) {
      const data = (await resp.json()) as {
        found?: boolean;
        youtubeId?: string;
        hasAudioStream?: boolean;
        streamUrl?: string;
        duration?: number;
        track?: Track | null;
      };
      if (data.found && data.youtubeId) {
        const candTitle = data.track?.title || track.title;
        const candArtist = data.track?.artist || track.artist;
        const candDur = data.duration || data.track?.duration || track.duration;
        const fakeCandidate: Track = {
          ...track,
          title: candTitle,
          artist: candArtist,
          duration: candDur,
          album: data.track?.album || "Official Topic Audio",
        };
        if (scoreAudioResolutionCandidate(fakeCandidate, track) >= 40) {
          return {
            ...track,
            youtubeId: data.youtubeId,
            streamUrl: data.hasAudioStream && data.streamUrl ? data.streamUrl : track.streamUrl,
            duration: track.duration >= 45 ? track.duration : candDur,
            sourceType: data.hasAudioStream && data.streamUrl ? "stream" : "youtube",
          };
        }
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // 4. Direct client-side Piped & Invidious strict scoring ("Title Artist official audio")
  const [pipedMatches, invMatches] = await Promise.all([
    searchPipedMusicFallback(officialQuery, 8, signal).catch(() => [] as Track[]),
    searchInvidiousMusicFallback(officialQuery, 6, signal).catch(() => [] as Track[]),
  ]);

  const allYtCandidates = [...pipedMatches, ...invMatches];
  const scoredYt = allYtCandidates
    .map((cand) => ({ cand, score: scoreAudioResolutionCandidate(cand, track) }))
    .filter((x) => x.score >= 30)
    .sort((a, b) => b.score - a.score);

  if (scoredYt.length > 0) {
    const best = scoredYt[0].cand;
    return {
      ...track,
      youtubeId: best.youtubeId,
      coverUrl:
        track.coverUrl && track.coverUrl !== DEFAULT_COVER_IMAGE
          ? track.coverUrl
          : best.coverUrl,
      duration: track.duration >= 45 ? track.duration : best.duration,
      sourceType: "youtube",
    };
  }

  // Retry once with bare "Title Artist" if "official audio" returned zero strict hits
  const fallbackPiped = await searchPipedMusicFallback(baseQuery, 8, signal).catch(
    () => [] as Track[]
  );
  const scoredFallback = fallbackPiped
    .map((cand) => ({ cand, score: scoreAudioResolutionCandidate(cand, track) }))
    .filter((x) => x.score >= 35)
    .sort((a, b) => b.score - a.score);

  if (scoredFallback.length > 0) {
    const best = scoredFallback[0].cand;
    return {
      ...track,
      youtubeId: best.youtubeId,
      coverUrl:
        track.coverUrl && track.coverUrl !== DEFAULT_COVER_IMAGE
          ? track.coverUrl
          : best.coverUrl,
      duration: track.duration >= 45 ? track.duration : best.duration,
      sourceType: "youtube",
    };
  }

  return null;
}

const GENRE_FEED_QUERIES: Record<DynamicGenreFeedKey, string[]> = {
  all: [
    "Top Hits 2025",
    "Indonesian Pop",
    "Global Pop R&B",
    "GERXMVP ANGEL",
    "Indie Pop Indonesia",
    "Phonk Electronic",
  ],
  "indo-hits": [
    "Tulus Mahalini Rizky Febian",
    "Bernadya Juicy Luicy",
    "Lyodra Tiara Andini",
    "Pamungkas Raisa",
    "Virgoun Sheila on 7",
    "Dewa 19 Pop Indonesia",
  ],
  "indo-indie": [
    "Hindia Feast Baskara",
    "Nadin Amizah Fourtwnty",
    "Kunto Aji Sal Priadi",
    "Reality Club Efek Rumah Kaca",
    "Danilla Payung Teduh",
    "Dialogue Indie Indonesia",
  ],
  "global-pop-rnb": [
    "The Weeknd SZA",
    "A$AP Rocky Frank Ocean",
    "Mac DeMarco Billie Eilish",
    "Sabrina Carpenter Bruno Mars",
    "Kendrick Lamar Drake",
    "Ariana Grande Daniel Caesar",
  ],
  "phonk-electronic": [
    "GERXMVP",
    "Brazilian Phonk Drift",
    "Kordhell DVRST Phonk",
    "Fred again Daft Punk",
    "Electronic House Dance",
    "Synthwave Bass Phonk",
  ],
  "house-music": [
    "Deep House Music",
    "Disclosure Fred again Calvin Harris",
    "Tropical House Kygo Robin Schulz",
    "Tech House FISHER Meduza",
    "Tiesto Slap House Hits",
    "Club House Dance Mix",
  ],
  "chill-night": [
    "Frank Ocean Mac DeMarco",
    "NIKI keshi Joji",
    "Steve Lacy Giveon",
    "Late Night Drive R&B",
    "Cigarettes After Sex Men I Trust",
    "Midnight Soul Acoustic",
  ],
  "angel-gerxmvp": [
    "GERXMVP",
    "ANGEL GERXMVP",
    "Sigilkrush GERXMVP",
    "VORTEXX GERXMVP",
    "SAY3AM GERXMVP",
  ],
};

/**
 * Dynamic Unlimited Pagination Feed for Home & Explore:
 * Fetches fresh batches of 20–30+ tracks per page across Audius, iTunes (limit=35 + offset),
 * Piped, and Curated Catalog so users can click "Muat Lebih Banyak" endlessly across genres.
 */
export async function discoverDynamicFeed(
  feedKey: DynamicGenreFeedKey,
  page = 0,
  limit = 28,
  signal?: AbortSignal
): Promise<{ tracks: Track[]; hasMore: boolean }> {
  const queries = GENRE_FEED_QUERIES[feedKey] || GENRE_FEED_QUERIES.all;
  const qPrimary = queries[page % queries.length];
  const qSecondary = queries[(page + 1) % queries.length];
  const itunesOffset = Math.floor(page / queries.length) * 25;
  const isIndo = feedKey === "indo-hits" || feedKey === "indo-indie";

  // Seed matching curated tracks cleanly on page 0
  const curatedSeeds: Track[] =
    page === 0
      ? INITIAL_TOP_HITS_CHART.filter((item) => {
          if (feedKey === "all") return true;
          if (feedKey === "angel-gerxmvp") {
            return /gerxmvp|say3am/i.test(`${item.title} ${item.artist}`);
          }
          if (feedKey === "indo-hits") return item.regionTag === "Indonesia";
          if (feedKey === "indo-indie") {
            return (
              item.regionTag === "Indonesia" &&
              /indie|folk|alternative/i.test(item.genre)
            );
          }
          if (feedKey === "global-pop-rnb") {
            return (
              item.regionTag === "Global" &&
              (item.moodCategory === "Pop Barat" || item.moodCategory === "Hip-Hop")
            );
          }
          if (feedKey === "phonk-electronic") {
            return (
              item.moodCategory === "Nge-Beat / Workout" ||
              /phonk|electronic|gerxmvp/i.test(`${item.genre} ${item.artist}`)
            );
          }
          if (feedKey === "house-music") {
            return (
              item.moodCategory === "House Music" ||
              /house|disclosure|fred again|calvin harris|tiësto|meduza|kygo|fisher/i.test(
                `${item.genre} ${item.artist}`
              )
            );
          }
          if (feedKey === "chill-night") {
            return item.moodCategory === "R&B & Chill";
          }
          return true;
        }).map(curatedChartToTrack)
      : [];

  const [audiusPrimary, audiusTrending, itunesPrimary, itunesSecondary, pipedBatch] =
    await Promise.all([
      fetchAudiusJson(
        `/v1/tracks/search?query=${encodeURIComponent(
          qPrimary
        )}&app_name=Sonus&limit=25&offset=${page * 15}`,
        signal
      ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
      feedKey === "all" || feedKey === "phonk-electronic" || feedKey === "house-music"
        ? fetchAudiusJson(
            `/v1/tracks/trending?app_name=Sonus&limit=20&offset=${page * 15}`,
            signal
          ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] }))
        : Promise.resolve({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] }),
      searchItunesCatalogMetadata(
        qPrimary,
        30,
        itunesOffset,
        signal,
        isIndo ? "id" : undefined
      ).catch(() => [] as Track[]),
      feedKey !== "angel-gerxmvp"
        ? searchItunesCatalogMetadata(
            qSecondary,
            20,
            itunesOffset,
            signal,
            isIndo ? "id" : undefined
          ).catch(() => [] as Track[])
        : Promise.resolve([] as Track[]),
      feedKey === "angel-gerxmvp" || feedKey === "phonk-electronic"
        ? searchPipedMusicFallback(qPrimary, 14, signal).catch(() => [] as Track[])
        : Promise.resolve([] as Track[]),
    ]);

  if (signal?.aborted) return { tracks: [], hasMore: false };

  const audiusMapped = [
    ...audiusPrimary.data.map((item) =>
      mapAudiusTrack(item, audiusPrimary.host, qPrimary)
    ),
    ...audiusTrending.data.map((item) =>
      mapAudiusTrack(item, audiusTrending.host, qPrimary)
    ),
  ].filter((t): t is Track => Boolean(t));

  // Interleave sources cleanly so every page mixes Curated + iTunes HD + Audius CORS + Piped
  const interleaved: Track[] = [...curatedSeeds];
  const maxLen = Math.max(
    itunesPrimary.length,
    itunesSecondary.length,
    audiusMapped.length,
    pipedBatch.length
  );
  for (let i = 0; i < maxLen; i++) {
    if (pipedBatch[i]) interleaved.push(pipedBatch[i]);
    if (audiusMapped[i]) interleaved.push(audiusMapped[i]);
    if (itunesPrimary[i]) interleaved.push(itunesPrimary[i]);
    if (itunesSecondary[i]) interleaved.push(itunesSecondary[i]);
  }

  const tracks = deduplicateTracks(interleaved, limit);
  return {
    tracks,
    hasMore: tracks.length >= 8 || page < queries.length * 3,
  };
}

/**
 * Fetches immediate ANGEL GERXMVP & trending showcase tracks for Search initial view
 * so Search opens directly with playable GERXMVP & world hits without requiring typing first.
 */
export async function fetchAngelAndTrendingShowcase(
  signal?: AbortSignal
): Promise<Track[]> {
  const angelCurated = INITIAL_TOP_HITS_CHART.filter((item) =>
    /gerxmvp|say3am/i.test(`${item.title} ${item.artist}`)
  ).map(curatedChartToTrack);

  const [angelItunes, angelPiped, globalRes] = await Promise.all([
    searchItunesCatalogMetadata("GERXMVP", 20, 0, signal).catch(() => [] as Track[]),
    searchPipedMusicFallback("GERXMVP ANGEL", 10, signal).catch(() => [] as Track[]),
    fetchAudiusJson(`/v1/tracks/trending?app_name=Sonus&limit=16`, signal).catch(
      () => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })
    ),
  ]);

  const trendingAudius = globalRes.data
    .map((item) => mapAudiusTrack(item, globalRes.host))
    .filter((t): t is Track => Boolean(t));

  return deduplicateTracks(
    [...angelCurated, ...angelItunes, ...angelPiped, ...trendingAudius],
    30
  );
}

/**
 * Populates initial Home charts & enriches curated catalog HD artwork.
 */
export async function fetchHomePopularTracks(signal?: AbortSignal): Promise<{
  featuredHits: ChartTrack[];
  globalHits: ChartTrack[];
  indoHits: ChartTrack[];
}> {
  const seedsToEnrich = CURATED_TOP_HITS_ORIGINAL.map((seed, idx) => ({ seed, idx }))
    .filter(({ seed }) => !seed.coverUrl)
    .slice(0, 65);

  const [trendingRes, indoRes1, indoRes2, globalRes, ...artEnrichments] =
    await Promise.all([
      fetchAudiusJson(`/v1/tracks/trending?app_name=Sonus&limit=25`, signal).catch(
        () => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })
      ),
      fetchAudiusJson(
        `/v1/tracks/search?query=${encodeURIComponent(
          "Pamungkas"
        )}&app_name=Sonus&limit=8`,
        signal
      ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
      fetchAudiusJson(
        `/v1/tracks/search?query=${encodeURIComponent(
          "Tulus Hindia"
        )}&app_name=Sonus&limit=10`,
        signal
      ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
      fetchAudiusJson(
        `/v1/tracks/search?query=${encodeURIComponent(
          "The Weeknd Bruno Mars"
        )}&app_name=Sonus&limit=10`,
        signal
      ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
      ...seedsToEnrich.map(({ seed }) =>
        fetchItunesArtworkMetadataOnly(`${seed.title} ${seed.artist}`, signal)
      ),
    ]);

  const enrichmentByIndex = new Map<
    number,
    { coverUrl?: string; duration?: number; album?: string } | null
  >();
  seedsToEnrich.forEach(({ idx }, pos) => {
    enrichmentByIndex.set(idx, artEnrichments[pos] ?? null);
  });

  const featuredHits: ChartTrack[] = CURATED_TOP_HITS_ORIGINAL.map((seed, idx) => {
    const enriched = enrichmentByIndex.get(idx);
    return {
      id: `tophit_${idx + 1}_${seed.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      rank: idx + 1,
      title: seed.title,
      artist: seed.artist,
      album: enriched?.album || seed.album,
      genre: seed.genre,
      coverUrl: seed.coverUrl || enriched?.coverUrl || DEFAULT_COVER_IMAGE,
      country: seed.country,
      regionTag: seed.regionTag,
      moodCategory: seed.moodCategory,
      duration:
        enriched?.duration && enriched.duration >= 45
          ? enriched.duration
          : seed.duration,
      youtubeId: seed.youtubeId,
    };
  });

  const trendingTracks = trendingRes.data
    .map((item) => mapAudiusTrack(item, trendingRes.host))
    .filter((t): t is Track => Boolean(t));

  const globalAudius = globalRes.data
    .map((item) => mapAudiusTrack(item, globalRes.host))
    .filter((t): t is Track => Boolean(t));

  const indoAudius = [...indoRes1.data, ...indoRes2.data]
    .map((item, idx) =>
      mapAudiusTrack(
        item,
        idx < indoRes1.data.length ? indoRes1.host : indoRes2.host,
        "indonesia"
      )
    )
    .filter((t): t is Track => Boolean(t));

  const toChart = (
    t: Track,
    rank: number,
    region: "Global" | "Indonesia"
  ): ChartTrack => ({
    id: t.id,
    rank,
    title: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre || "Music",
    coverUrl: t.coverUrl,
    country: region === "Indonesia" ? "id" : "us",
    regionTag: region,
    moodCategory:
      t.moodCategory || (region === "Indonesia" ? "Indo Santai" : "Pop Barat"),
    duration: t.duration,
    streamUrl: t.streamUrl,
    youtubeId: t.youtubeId,
  });

  const globalHits = deduplicateTracks([...trendingTracks, ...globalAudius], 20).map(
    (t, i) => toChart(t, i + 1, "Global")
  );
  const indoHits = deduplicateTracks(indoAudius, 16).map((t, i) =>
    toChart(t, i + 1, "Indonesia")
  );

  return { featuredHits, globalHits, indoHits };
}

const RADIO_SEEDS_INDO = [
  "Tulus",
  "Hindia",
  "NIKI",
  "Kunto Aji",
  "Fourtwnty",
  "Juicy Luicy",
  "Feast",
  "Sal Priadi",
  "Bernadya",
  "Nadin Amizah",
];

const RADIO_SEEDS_GLOBAL = [
  "The Weeknd",
  "A$AP Rocky",
  "Frank Ocean",
  "Mac DeMarco",
  "Bruno Mars",
  "SZA",
  "Kendrick Lamar",
  "Dua Lipa",
  "Billie Eilish",
  "Daniel Caesar",
  "GERXMVP",
  "Sabrina Carpenter",
];

const RADIO_SEEDS_CAMPUR = [
  "Tulus",
  "A$AP Rocky",
  "Frank Ocean",
  "Mac DeMarco",
  "The Weeknd",
  "Disclosure",
  "Hindia",
  "Fred again",
  "SZA",
  "GERXMVP",
  "Bernadya",
  "Bruno Mars",
  "Calvin Harris",
  "NIKI",
  "Kendrick Lamar",
];

/**
 * Smart Auto-Play Radio Queue:
 * Generates diverse full-length tracks from different artists/vibes so hitting Next
 * or finishing a track NEVER gets stuck repeating a single searched title.
 * When `campurMode` is active, blends genres & regions freely (Campur-Campur).
 */
export async function fetchSmartRadioTracks(
  seedTrack: Track,
  excludeIds: Set<string>,
  excludeTitles: string[] = [],
  signal?: AbortSignal,
  campurMode = false
): Promise<Track[]> {
  const seedText = `${seedTrack.title} ${seedTrack.artist} ${seedTrack.genre || ""} ${
    seedTrack.moodCategory || ""
  }`.toLowerCase();

  const isIndoVibe =
    !campurMode &&
    (seedTrack.moodCategory === "Indo Santai" ||
      /pamungkas|tulus|hindia|bernadya|mahalini|juicy|fourtwnty|kunto|sal priadi|feast|indonesia|kenangan|hati|bone|evaluasi|lantas|sial/.test(
        seedText
      ));

  const pool = campurMode
    ? RADIO_SEEDS_CAMPUR.filter((artist) => !seedText.includes(artist.toLowerCase()))
    : isIndoVibe
    ? RADIO_SEEDS_INDO.filter((artist) => !seedText.includes(artist.toLowerCase()))
    : RADIO_SEEDS_GLOBAL.filter((artist) => !seedText.includes(artist.toLowerCase()));

  const shuffledSeeds = [...pool].sort(() => Math.random() - 0.5).slice(0, campurMode ? 4 : 3);

  const [trendingRes, ...seedResults] = await Promise.all([
    fetchAudiusJson(`/v1/tracks/trending?app_name=Sonus&limit=18`, signal).catch(
      () => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })
    ),
    ...shuffledSeeds.map((q) =>
      fetchAudiusJson(
        `/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=Sonus&limit=8`,
        signal
      ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] }))
    ),
  ]);

  if (signal?.aborted) return [];

  // Also grab a batch of live iTunes diversity tracks for endless Smart Radio variety
  const liveDiversity = await searchItunesCatalogMetadata(
    shuffledSeeds[0] || (isIndoVibe ? "Indonesian Pop" : "Top Hits"),
    20,
    Math.floor(Math.random() * 20),
    signal,
    isIndoVibe ? "id" : undefined
  ).catch(() => [] as Track[]);

  const curatedPool = INITIAL_TOP_HITS_CHART.map(curatedChartToTrack);
  const candidatePool: Track[] = [...curatedPool, ...liveDiversity];

  for (const res of seedResults) {
    for (const item of res.data) {
      const mapped = mapAudiusTrack(item, res.host, isIndoVibe ? "indonesia" : "");
      if (mapped) candidatePool.push(mapped);
    }
  }
  for (const item of trendingRes.data) {
    const mapped = mapAudiusTrack(item, trendingRes.host);
    if (mapped) candidatePool.push(mapped);
  }

  const forbiddenTitles = [seedTrack.title, ...excludeTitles];
  const seenArtists = new Set<string>();
  const filtered: Track[] = [];

  const randomized = candidatePool.sort(() => Math.random() - 0.5);

  for (const candidate of randomized) {
    if (excludeIds.has(candidate.id)) continue;
    if (forbiddenTitles.some((t) => titlesTooSimilar(candidate.title, t))) continue;

    const artistKey = candidate.artist.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (artistKey && seenArtists.has(artistKey)) continue;
    if (artistKey) seenArtists.add(artistKey);

    filtered.push(candidate);
    if (filtered.length >= 16) break;
  }

  return filtered;
}

/**
 * Generates Spotify-style Playlist & Mix cards from search results + curated catalog.
 * Clicking these cards ALWAYS opens PlaylistDetailView (never auto-plays).
 */
export function buildSearchMixPlaylists(
  query: string,
  tracks: Track[],
  curatedPool: Track[]
): SearchMixPlaylist[] {
  const clean = query.trim();
  if (!clean || tracks.length === 0) return [];

  const primaryTrack = tracks[0];
  const displayArtist = primaryTrack.artist || clean;
  const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const mixes: SearchMixPlaylist[] = [];

  const artistTracks = deduplicateTracks(
    [
      ...tracks.filter((t) => artistsShareTokens(t.artist, displayArtist)),
      ...tracks,
    ],
    24
  );

  if (artistTracks.length > 0) {
    mixes.push({
      id: `mix_thisis_${slug}`,
      title: `This Is ${displayArtist}`,
      description: `Lagu resmi paling populer dan pilihan studio terbaik dari ${displayArtist}.`,
      coverUrl:
        artistTracks.find((t) => t.coverUrl && t.coverUrl !== DEFAULT_COVER_IMAGE)?.coverUrl ||
        DEFAULT_COVER_IMAGE,
      creator: "Sonus Editorial",
      badgeLabel: "Playlist Artis",
      colorHex: "#1E3A2F",
      tracks: artistTracks,
    });
  }

  const essentialsTracks = deduplicateTracks(
    [
      ...tracks.slice(0, 12),
      ...curatedPool.filter((c) => c.moodCategory === primaryTrack.moodCategory).slice(0, 10),
    ],
    22
  );
  if (essentialsTracks.length >= 2) {
    mixes.push({
      id: `mix_ess_${slug}`,
      title: `${clean} Essentials`,
      description: `Koleksi hits resmi terkait "${clean}" lengkap dengan audio studio berdurasi penuh.`,
      coverUrl:
        essentialsTracks.find((t, idx) => idx > 0 && t.coverUrl && t.coverUrl !== DEFAULT_COVER_IMAGE)
          ?.coverUrl ||
        essentialsTracks[0]?.coverUrl ||
        DEFAULT_COVER_IMAGE,
      creator: "Sonus Kurasi",
      badgeLabel: "Essentials Mix",
      colorHex: "#1E3264",
      tracks: essentialsTracks,
    });
  }

  const vibeLabel = primaryTrack.moodCategory || "Populer";
  const vibeMixTracks = deduplicateTracks(
    [
      ...tracks.slice(0, 8),
      ...curatedPool.filter((c) => c.moodCategory === vibeLabel),
      ...curatedPool.slice(0, 10),
    ],
    24
  );
  if (vibeMixTracks.length >= 3) {
    mixes.push({
      id: `mix_radio_${slug}`,
      title: `${vibeLabel} & ${clean} Mix`,
      description: `Perpaduan rilisan resmi bernuansa ${vibeLabel}.`,
      coverUrl:
        vibeMixTracks.find((t, idx) => idx > 1 && t.coverUrl && t.coverUrl !== DEFAULT_COVER_IMAGE)
          ?.coverUrl ||
        vibeMixTracks[0]?.coverUrl ||
        DEFAULT_COVER_IMAGE,
      creator: "Sonus Mix",
      badgeLabel: "Mix Otomatis",
      colorHex: "#5038A0",
      tracks: vibeMixTracks,
    });
  }

  if (/house|edm|club|dj|fred|disclosure|calvin|tiesto|meduza|kygo|fisher/i.test(clean)) {
    const houseTracks = deduplicateTracks(
      [
        ...tracks.filter((t) => t.moodCategory === "House Music"),
        ...curatedPool.filter((c) => c.moodCategory === "House Music"),
        ...tracks,
      ],
      24
    );
    mixes.push({
      id: `mix_house_${slug}`,
      title: "House Music & Club Mix",
      description: "Deep House, Tropical House, dan Tech House pilihan resmi.",
      coverUrl: houseTracks[0]?.coverUrl || DEFAULT_COVER_IMAGE,
      creator: "Sonus Club",
      badgeLabel: "House Music",
      colorHex: "#0D7377",
      tracks: houseTracks,
    });
  }

  return mixes.slice(0, 4);
}

/**
 * Builds alternate Audius mirror stream URLs when a CDN host returns an error or stalls.
 */
export function getAlternateAudiusUrls(streamUrl: string): string[] {
  const match = streamUrl.match(/\/v1\/tracks\/([^/]+)\/stream/i);
  if (!match) return [];
  const trackId = match[1];
  return AUDIUS_HOSTS.map(
    (host) => `${host}/v1/tracks/${encodeURIComponent(trackId)}/stream?app_name=Sonus`
  ).filter((u) => u !== streamUrl);
}

/**
 * Extracts direct HTML5 <audio> stream URLs for a YouTube videoId (server proxy first,
 * then Piped / Invidious audioStreams) so playback uses the persistent root <audio>
 * element instead of an IFrame whenever possible (enables reliable mobile background audio).
 */
export async function resolveDirectAudioUrlForYouTube(
  videoId: string,
  signal?: AbortSignal
): Promise<string[]> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return [];
  const candidates: string[] = [];

  try {
    const resp = await fetch(`/api/online/yt-audio/${encodeURIComponent(videoId)}`, { signal });
    if (resp.ok) {
      const data = (await resp.json()) as {
        hasAudioStream?: boolean;
        streamUrl?: string;
      };
      if (data.hasAudioStream && data.streamUrl) {
        candidates.push(data.streamUrl);
      }
    }
  } catch {
    if (signal?.aborted) return [];
  }

  for (const host of PIPED_SEARCH_HOSTS) {
    if (signal?.aborted) break;
    try {
      const resp = await fetch(`${host}/streams/${encodeURIComponent(videoId)}`, { signal });
      if (!resp.ok) continue;
      const data = (await resp.json()) as {
        audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
      };
      const streams = (data.audioStreams || [])
        .filter((s) => Boolean(s.url))
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      const bestMp4 = streams.find((s) => s.mimeType?.includes("audio/mp4"));
      if (bestMp4?.url) candidates.push(bestMp4.url);
      if (streams[0]?.url && streams[0].url !== bestMp4?.url) candidates.push(streams[0].url);
      if (candidates.length > 0) break;
    } catch {
      if (signal?.aborted) break;
    }
  }

  if (candidates.length === 0 && !signal?.aborted) {
    for (const host of INVIDIOUS_SEARCH_HOSTS) {
      if (signal?.aborted) break;
      try {
        const resp = await fetch(`${host}/api/v1/videos/${encodeURIComponent(videoId)}`, {
          signal,
        });
        if (!resp.ok) continue;
        const data = (await resp.json()) as {
          adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string | number }>;
        };
        const formats = (data.adaptiveFormats || [])
          .filter((f) => f.type?.startsWith("audio/") && Boolean(f.url))
          .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
        const bestMp4 = formats.find((f) => f.type?.includes("audio/mp4"));
        if (bestMp4?.url) candidates.push(bestMp4.url);
        if (formats[0]?.url && formats[0].url !== bestMp4?.url) candidates.push(formats[0].url);
        if (candidates.length > 0) break;
      } catch {
        if (signal?.aborted) break;
      }
    }
  }

  return Array.from(new Set(candidates));
}


