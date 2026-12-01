import type {
  ChartTrack,
  DynamicGenreFeedKey,
  OnlineGenreCategory,
  SearchMixPlaylist,
  Track,
} from "../types/music";
import { CURATED_TOP_HITS_ORIGINAL, INITIAL_TOP_HITS_CHART } from "../data/officialHits";
import { DEFAULT_COVER_IMAGE } from "./trackImporter";

const HD_ARTWORK_CACHE_KEY = "sonus_hd_artwork_cache_v2";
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
    const entries = Array.from(memoryArtworkCache.entries()).slice(-300);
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
 * Upgrades artwork URLs (iTunes, YouTube, Google) to crisp HD resolution (800px–1000px).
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
  if (/i\.ytimg\.com\/vi\/([^/]+)\/(default|mqdefault)\.jpg/i.test(out)) {
    return out.replace(/\/(default|mqdefault)\.jpg/i, "/hqdefault.jpg");
  }
  if (/=w\d+-h\d+/i.test(out)) {
    return out.replace(/=w\d+-h\d+[^&?]*/i, "=w1000-h1000-l90-rj");
  }
  return out;
}

export function applyCoverQuality(url?: string, dataSaver = false): string {
  if (!url) return "";
  if (!dataSaver) return url;
  if (/mzstatic\.com/i.test(url)) {
    return url.replace(/\d{2,4}x\d{2,4}(bb|cc|sr)?/i, "300x300bb");
  }
  if (/i\.ytimg\.com\/vi\/([^/]+)\/hqdefault\.jpg/i.test(url)) {
    return url.replace(/hqdefault\.jpg/i, "mqdefault.jpg");
  }
  return url;
}

const JUNK_SPAM_PATTERN =
  /free\s*download|unofficial(?:\s*song|\s*audio|\s*release)?|unfinished(?:\s*song|\s*demo)?|unreleased\s*(?:snippet|leak|version)|leaked\s*(?:song|audio)|full\s*leak|\bisrc\b|\b[A-Z]{2}[-_]?[A-Z0-9]{3}[-_]?\d{2}[-_]?\d{5}\b|no\s*copyright|royalty\s*free|ai\s*cover|ai\s*generated|made\s*with\s*suno|udio\s*ai|suno\s*ai|rvc\s*ai|\bai\s*voice\b|\bai\s*version\b|\bai\s*remix\b|name\s*that\s*tune|karaoke|ringtone|8d\s*audio|\b8d\b|full\s*album\s*mix|nonstop\s*dj\s*set|1\s*hour\s*loop|mashup|nightcore|amateur\s*cover|(?:guitar|piano|vocal|acoustic|drum|violin|bass|flute)\s*cover|\bcover\b|tribute\s*band|originally\s*performed\s*by|type\s*beat|bootleg|rework|re-?edit|vip\s*mix|club\s*mix|dj\s*mix|reupload|how\s*to\s*play|song\s*reaction|music\s*tutorial|\b(?:mp3|wav|flac)\s*download\b|test\s*track\s*\d*/i;

const UNOFFICIAL_MODIFIER_PATTERN =
  /\b(cover|karaoke|flip|re[-\s]?flex|reflex|remix|remixed|bootleg|rework|mashup|re-?edit|vip\s*mix|club\s*mix|extended\s*mix|dj\s*mix|dj\s*edit|fan\s*edit|sped\s*up|slowed|reverb|nightcore|8d|type\s*beat)\b/i;

export function isCleanMusicResult(title: string, uploader: string, rawQuery = ""): boolean {
  const rawCombined = `${title} ${uploader}`;
  const combined = rawCombined.toLowerCase();
  const titleLower = title.toLowerCase();
  const q = rawQuery.toLowerCase();

  // Always reject obvious ISRC dumps, "Free Download", "Unofficial", "Unfinished", AI covers, etc.
  if (
    /\b[A-Z]{2}[-_]?[A-Z0-9]{3}[-_]?\d{2}[-_]?\d{5}\b/.test(rawCombined) ||
    /free\s*download|unofficial|unfinished|type\s*beat|\bisrc\b|ringtone|karaoke|reupload|ai\s*cover|suno\s*ai|udio\s*ai|no\s*copyright|royalty\s*free|test\s*track/i.test(
      combined
    )
  ) {
    const allowExplicitSpamSearch = /karaoke|instrumental|8d|ringtone/.test(q);
    if (!allowExplicitSpamSearch) return false;
  }

  // Strictly block cover / karaoke / flip / re-flex / remix / sped up / slowed / nightcore / 8d
  // unless the user explicitly searched for that modifier
  if (UNOFFICIAL_MODIFIER_PATTERN.test(combined)) {
    const matched = combined.match(UNOFFICIAL_MODIFIER_PATTERN)?.[1]?.toLowerCase() || "";
    const normalizedMod = matched.replace(/[\s-]+/g, "");
    const normalizedQuery = q.replace(/[\s-]+/g, "");
    const userRequestedModifier =
      (matched && q.includes(matched)) ||
      (normalizedMod && normalizedQuery.includes(normalizedMod));
    if (!userRequestedModifier) return false;
  }

  // Block generic "(edit)" / "[edit]" unofficial uploads while permitting official "(Radio Edit)"
  if (
    /\bedit\b/i.test(titleLower) &&
    !/\bradio\s*edit\b/i.test(titleLower) &&
    !/\bedit\b/i.test(q)
  ) {
    return false;
  }

  const allowNoise = /karaoke|instrumental|8d|ringtone|ai cover|nightcore/.test(q);
  if (!allowNoise && JUNK_SPAM_PATTERN.test(combined)) {
    return false;
  }

  // Reject bare filenames like "IMG_1234" or track titles with raw extensions
  if (/\.(mp3|wav|m4a|flac|aac|ogg)$/i.test(title.trim())) {
    return false;
  }

  return true;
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
    if (diff > 65) return -999;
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
    /indo|indonesia|tulus|hindia|pamungkas|bernadya|juicy|mahalini|niki|nadin|fourtwnty|kunto|sal priadi|feast|dewa|sheila|yovie|raisa|lyodra|tiara|rizky|fiersa|noah|peterpan|virgoun|andmesh|feby|dere|ardhito|hivi|maliq|yura|isyana|reality club|rumah sakit|perunggu|budi doremi|fabio|anggi/.test(
      g
    )
  ) {
    return "Indo Santai";
  }
  if (
    /house|deep house|tropical house|tech house|slap house|disclosure|fred again|calvin harris|tiesto|tiësto|meduza|kygo|robin schulz|fisher|avicii|david guetta|martin garrix|zedd|chainsmokers/.test(
      g
    )
  ) {
    return "House Music";
  }
  if (/hip|rap|trap|travis|rocky|kendrick|kanye|drake|metro|future|21 savage|carti|toliver|uzi|tyler|gambino|cole|eminem|juice|xxxtentacion|ken carson/.test(g)) {
    return "Hip-Hop";
  }
  if (/r&b|soul|chill|lofi|acoustic|night|frank ocean|sza|daniel caesar|giveon|brent|joji|keshi|laufey|clairo|beabadoobee|mac demarco|cigarettes/.test(g)) {
    return "R&B & Chill";
  }
  if (/electronic|dance|edm|techno|workout|synth|phonk|gerxmvp|say3am|interworld|dvrst|alan walker|marshmello|skrillex|daft punk|dj snake|major lazer/.test(g)) {
    return "Nge-Beat / Workout";
  }
  return "Pop Barat";
}

/**
 * Searches official music catalog metadata via public iTunes Search API.
 * STRICTLY extracts metadata (title, artist, album, HD 1000x1000 artwork, duration).
 * NEVER accesses or stores previewUrl — playback uses the official YouTube IFrame Player API!
 */
async function searchItunesCatalogMetadata(
  term: string,
  limit = 40,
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

      // Pre-match verified youtubeId from our curated catalog if available
      const curatedMatch = INITIAL_TOP_HITS_CHART.find(
        (c) =>
          c.youtubeId &&
          titlesTooSimilar(c.title, item.trackName!) &&
          artistsShareTokens(c.artist, item.artistName!)
      );

      out.push({
        id: tid,
        externalId: item.trackId ? String(item.trackId) : undefined,
        youtubeId: curatedMatch?.youtubeId,
        title: item.trackName.trim(),
        artist: item.artistName.trim(),
        album: item.collectionName?.trim() || "Official Release",
        duration: dur,
        format: curatedMatch?.youtubeId ? "OFFICIAL AUDIO" : "FULL TRACK",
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

async function searchYoutubeViaServer(
  query: string,
  signal?: AbortSignal
): Promise<Track[]> {
  try {
    const resp = await fetch(`/api/online/search?q=${encodeURIComponent(query)}`, {
      signal,
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { tracks?: Track[] };
    const list = Array.isArray(data.tracks) ? data.tracks : [];
    return list
      .filter(
        (t) =>
          Boolean(t.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(t.youtubeId)) &&
          isCleanMusicResult(t.title, t.artist, query)
      )
      .map((t) => ({
        ...t,
        coverUrl: upgradeArtworkToHD(t.coverUrl) || DEFAULT_COVER_IMAGE,
        sourceType: "youtube" as const,
        downloadable: false,
        moodCategory:
          t.moodCategory || inferMoodCategory(t.genre, `${t.title} ${t.artist} ${query}`),
        addedAt: Date.now(),
      }));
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
 * Hydrates missing or fallback cover artwork using iTunes Search API 1000x1000bb HD cache.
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
        album:
          /Official (Topic|Studio) Audio/i.test(updated[idx].album) && res.album
            ? res.album
            : updated[idx].album,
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
  const fallbackYtArt = item.youtubeId
    ? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`
    : DEFAULT_COVER_IMAGE;
  return {
    id: item.id,
    youtubeId: item.youtubeId,
    title: item.title,
    artist: item.artist,
    album: item.album,
    duration: item.duration && item.duration >= 45 ? item.duration : 210,
    format: item.youtubeId ? "OFFICIAL AUDIO" : "FULL TRACK",
    coverUrl: upgradeArtworkToHD(item.coverUrl) || fallbackYtArt,
    sourceType: "youtube",
    searchQuery: `${item.title} ${item.artist}`,
    downloadable: false,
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
  if (track.id.startsWith("tophit_")) score += 35;
  else if (track.id.startsWith("yt_") || track.id.startsWith("itunes_")) score += 20;
  if (track.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(track.youtubeId)) score += 24;
  return score;
}

/**
 * OFFICIAL AUDIO SEARCH:
 * Combines Curated Catalog + Express Server YouTube Official Search (`/api/online/search`, Topic & Official Audio)
 * + iTunes Official Catalog Metadata (1000x1000 artwork & duration, matching YouTube IDs cleanly).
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
  const offset = page * 40;

  const [ytServerTracks, itunesResults] = await Promise.all([
    page === 0 ? searchYoutubeViaServer(clean, signal).catch(() => [] as Track[]) : Promise.resolve([] as Track[]),
    searchItunesCatalogMetadata(clean, 40, offset, signal).catch(() => [] as Track[]),
  ]);

  if (signal?.aborted) return [];

  // Attach verified youtubeId from server search onto matching iTunes catalog items
  const enrichedItunes = itunesResults.map((it) => {
    if (it.youtubeId) return it;
    const ytMatch = ytServerTracks.find(
      (yt) => titlesTooSimilar(yt.title, it.title) && artistsShareTokens(yt.artist, it.artist)
    );
    if (ytMatch?.youtubeId) {
      return {
        ...it,
        youtubeId: ytMatch.youtubeId,
        format: ytMatch.format || "OFFICIAL AUDIO",
      };
    }
    return it;
  });

  const combined = [...curatedMatches, ...ytServerTracks, ...enrichedItunes];
  combined.sort((a, b) => scoreRelevance(b, clean) - scoreRelevance(a, clean));
  const deduped = deduplicateTracks(combined, limit);

  // Real-time resolution: ensure top visible search tracks without a youtubeId receive an active embeddable ID
  const needResolve = deduped
    .map((t, idx) => ({ t, idx }))
    .filter(({ t }) => !t.youtubeId && t.sourceType !== "local")
    .slice(0, 6);

  if (needResolve.length > 0 && !signal?.aborted) {
    const resolved = await Promise.all(
      needResolve.map(({ t }) =>
        resolveFullTrackStream(t, signal).catch(() => null)
      )
    );
    needResolve.forEach(({ idx }, pos) => {
      const match = resolved[pos];
      if (match?.youtubeId) {
        deduped[idx] = {
          ...deduped[idx],
          youtubeId: match.youtubeId,
          format: "OFFICIAL AUDIO",
        };
      }
    });
  }

  return deduped;
}

/**
 * Resolves any online track cleanly to an official verified YouTube ID for the
 * hidden root YouTube IFrame Player API (no broken third-party MP3/CORS scrapers).
 */
export async function resolveFullTrackStream(
  track: Track,
  signal?: AbortSignal
): Promise<Track | null> {
  if (track.sourceType === "local") return track;
  if (
    track.sourceType === "stream" &&
    track.streamUrl &&
    !/audio-ssl\.itunes\.apple\.com|audius|piped|invidious/i.test(track.streamUrl)
  ) {
    return track;
  }

  // 1. Preserve verified YouTube ID directly
  if (track.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(track.youtubeId)) {
    return { ...track, sourceType: "youtube" };
  }

  // 2. Check curated catalog for an exact pre-verified YouTube ID
  const curatedMatch = INITIAL_TOP_HITS_CHART.find(
    (c) =>
      c.youtubeId &&
      titlesTooSimilar(c.title, track.title) &&
      artistsShareTokens(c.artist, track.artist)
  );
  if (curatedMatch?.youtubeId) {
    return {
      ...track,
      youtubeId: curatedMatch.youtubeId,
      coverUrl:
        track.coverUrl && track.coverUrl !== DEFAULT_COVER_IMAGE
          ? track.coverUrl
          : upgradeArtworkToHD(curatedMatch.coverUrl) || DEFAULT_COVER_IMAGE,
      sourceType: "youtube",
    };
  }

  // 3. Query Express server official YouTube Topic / Official Audio resolver with cleaned metadata
  const strippedTitle = track.title
    .replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, " ")
    .replace(/\s+(?:feat|ft)\.?\s+[^-–]+$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim() || track.title;
  const primaryArtist = track.artist.split(/\s*(?:,|&|feat\.?|ft\.?)\s*/i)[0]?.trim() || track.artist;
  const officialQuery = `${strippedTitle} ${primaryArtist}`.trim();

  try {
    const params = new URLSearchParams({ q: officialQuery });
    const resp = await fetch(`/api/online/resolve-track?${params.toString()}`, { signal });
    if (resp.ok) {
      const data = (await resp.json()) as {
        found?: boolean;
        youtubeId?: string;
        duration?: number;
        track?: Track | null;
      };
      if (data.found && data.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(data.youtubeId)) {
        const candTitle = data.track?.title || strippedTitle;
        const candArtist = data.track?.artist || primaryArtist;
        const candDur = data.duration || data.track?.duration || track.duration;
        const fakeCandidate: Track = {
          ...track,
          title: candTitle,
          artist: candArtist,
          duration: candDur,
          album: data.track?.album || "Official Topic Audio",
        };
        if (
          scoreAudioResolutionCandidate(fakeCandidate, { ...track, title: strippedTitle }) >= 20 ||
          titlesTooSimilar(candTitle, strippedTitle) ||
          titlesTooSimilar(candTitle, track.title)
        ) {
          return {
            ...track,
            youtubeId: data.youtubeId,
            duration: track.duration >= 45 ? track.duration : candDur,
            sourceType: "youtube",
          };
        }
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // 4. Fallback to `/api/online/youtube-fallback`
  const alts = await fetchYouTubeAlternatives(strippedTitle, primaryArtist, [], signal);
  if (alts.length > 0 && alts[0].youtubeId) {
    return {
      ...track,
      youtubeId: alts[0].youtubeId,
      duration: track.duration >= 45 ? track.duration : alts[0].duration || track.duration,
      sourceType: "youtube",
    };
  }

  return null;
}

/**
 * Fetches alternative embeddable Official YouTube IDs if a primary YouTube ID fails onError.
 */
export async function fetchYouTubeAlternatives(
  title: string,
  artist: string,
  excludeIds: string[] = [],
  signal?: AbortSignal
): Promise<Track[]> {
  try {
    const cleanTitle = title
      .replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim() || title;
    const primaryArtist = artist.split(/\s*(?:,|&|feat\.?|ft\.?)\s*/i)[0]?.trim() || artist;
    const params = new URLSearchParams({
      title: cleanTitle.slice(0, 100),
      artist: primaryArtist.slice(0, 80),
      exclude: excludeIds.filter((id) => /^[a-zA-Z0-9_-]{11}$/.test(id)).join(","),
    });
    const resp = await fetch(`/api/online/youtube-fallback?${params.toString()}`, { signal });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { alternatives?: Track[] };
    return (data.alternatives || []).filter(
      (t) => Boolean(t.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(t.youtubeId))
    );
  } catch {
    return [];
  }
}

const GENRE_FEED_QUERIES: Record<DynamicGenreFeedKey, string[]> = {
  all: [
    "The Weeknd SZA Billie Eilish",
    "Tulus Hindia Bernadya NIKI",
    "Travis Scott Kendrick Lamar Ken Carson",
    "GERXMVP NIMBUS ANGEL",
    "DJ Snake Calvin Harris Fred again",
    "Arctic Monkeys Coldplay Radiohead",
  ],
  "indo-hits": [
    "Tulus Mahalini Rizky Febian",
    "Bernadya Juicy Luicy Lyodra",
    "Pamungkas Raisa Afgan",
    "Tiara Andini Ziva Magnolya Anggi Marito",
    "Sheila On 7 Dewa 19 Noah",
    "Virgoun Andmesh Fabio Asher Budi Doremi",
  ],
  "indo-indie": [
    "Hindia Feast Perunggu",
    "Nadin Amizah Feby Putri Dere",
    "Sal Priadi Ardhito Pramono Kunto Aji",
    "Reality Club Rumahsakit HIVI!",
    "Fourtwnty Fiersa Besari Payung Teduh",
    "Maliq & D'Essentials Yura Yunita Isyana Sarasvati",
  ],
  "global-pop-rnb": [
    "The Weeknd Bruno Mars SZA",
    "Billie Eilish Ariana Grande Dua Lipa",
    "Sabrina Carpenter Olivia Rodrigo Taylor Swift",
    "Frank Ocean Daniel Caesar Giveon Brent Faiyaz",
    "Ken Carson Travis Scott Kendrick Lamar Drake",
    "Joji Keshi Laufey Conan Gray",
  ],
  "phonk-electronic": [
    "GERXMVP NIMBUS ANGEL",
    "GERXMVP Sigilkrush VORTEXX",
    "INTERWORLD DVRST SAY3AM",
    "DJ Snake Skrillex Daft Punk",
    "Alan Walker Marshmello Zedd",
    "Linkin Park Twenty One Pilots",
  ],
  "house-music": [
    "DJ Snake Calvin Harris David Guetta",
    "Fred again Disclosure Kygo",
    "Martin Garrix Zedd Tiesto",
    "MEDUZA FISHER Robin Schulz",
    "Avicii Major Lazer Alan Walker",
    "Deep House Official Audio",
  ],
  "chill-night": [
    "Frank Ocean Daniel Caesar Giveon",
    "NIKI Joji Keshi Laufey",
    "Clairo Beabadoobee Rex Orange County",
    "Mac DeMarco Cigarettes After Sex",
    "Khalid Brent Faiyaz Kali Uchis",
    "sombr Lana Del Rey Radiohead",
  ],
  "angel-gerxmvp": [
    "GERXMVP NIMBUS",
    "GERXMVP ANGEL",
    "Sigilkrush GERXMVP",
    "VORTEXX GERXMVP",
    "Amnesia SAY3AM GERXMVP",
  ],
};

/**
 * Dynamic Unlimited Pagination Feed for Home & Explore:
 * Surfaces Curated Official Catalog first (verified youtubeIds + HD covers) interleaved with
 * Official YouTube Search + iTunes metadata across all requested Global & Indonesia artists.
 */
export async function discoverDynamicFeed(
  feedKey: DynamicGenreFeedKey,
  page = 0,
  limit = 32,
  signal?: AbortSignal
): Promise<{ tracks: Track[]; hasMore: boolean }> {
  const queries = GENRE_FEED_QUERIES[feedKey] || GENRE_FEED_QUERIES.all;
  const qPrimary = queries[page % queries.length];
  const qSecondary = queries[(page + 1) % queries.length];
  const itunesOffset = Math.floor(page / queries.length) * 20;
  const isIndo = feedKey === "indo-hits" || feedKey === "indo-indie";

  // Match curated official tracks with verified youtubeIds cleanly
  const matchingCurated = INITIAL_TOP_HITS_CHART.filter((item) => {
    if (feedKey === "all") return true;
    if (feedKey === "angel-gerxmvp") {
      return /gerxmvp|say3am/i.test(`${item.title} ${item.artist}`);
    }
    if (feedKey === "indo-hits") {
      return item.regionTag === "Indonesia" && !/indie|folk|alternative/i.test(item.genre);
    }
    if (feedKey === "indo-indie") {
      return (
        item.regionTag === "Indonesia" &&
        /indie|folk|alternative|jazz/i.test(item.genre)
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
        /phonk|electronic|gerxmvp|say3am|phnkrr/i.test(`${item.genre} ${item.artist}`)
      );
    }
    if (feedKey === "house-music") {
      return item.moodCategory === "House Music";
    }
    if (feedKey === "chill-night") {
      return item.moodCategory === "R&B & Chill";
    }
    return true;
  }).map(curatedChartToTrack);

  // Rotate curated slices across pages so every click of "Muat Lebih Banyak" reveals fresh tracks
  const curatedSliceStart = page === 0 ? 0 : Math.min(matchingCurated.length, page * 16);
  const curatedSlice = matchingCurated.slice(curatedSliceStart, curatedSliceStart + 24);

  const [ytResults, itunesPrimary, itunesSecondary] = await Promise.all([
    page === 0
      ? searchYoutubeViaServer(qPrimary, signal).catch(() => [] as Track[])
      : Promise.resolve([] as Track[]),
    searchItunesCatalogMetadata(
      qPrimary,
      25,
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
  ]);

  if (signal?.aborted) return { tracks: [], hasMore: false };

  const interleaved: Track[] = [...curatedSlice];
  const maxLen = Math.max(ytResults.length, itunesPrimary.length, itunesSecondary.length);
  for (let i = 0; i < maxLen; i++) {
    if (ytResults[i]) interleaved.push(ytResults[i]);
    if (itunesPrimary[i]) interleaved.push(itunesPrimary[i]);
    if (itunesSecondary[i]) interleaved.push(itunesSecondary[i]);
  }

  const tracks = deduplicateTracks(interleaved, limit);
  return {
    tracks,
    hasMore: curatedSliceStart + 24 < matchingCurated.length || page < queries.length * 3,
  };
}

/**
 * Fetches immediate ANGEL GERXMVP & trending showcase tracks for Search initial view.
 */
export async function fetchAngelAndTrendingShowcase(
  signal?: AbortSignal
): Promise<Track[]> {
  const angelCurated = INITIAL_TOP_HITS_CHART.filter((item) =>
    /gerxmvp|say3am/i.test(`${item.title} ${item.artist}`)
  ).map(curatedChartToTrack);

  const topCurated = INITIAL_TOP_HITS_CHART.slice(0, 18).map(curatedChartToTrack);

  const [angelYt, angelItunes] = await Promise.all([
    searchYoutubeViaServer("GERXMVP ANGEL", signal).catch(() => [] as Track[]),
    searchItunesCatalogMetadata("GERXMVP", 10, 0, signal).catch(() => [] as Track[]),
  ]);

  return deduplicateTracks(
    [...angelCurated, ...angelYt, ...angelItunes, ...topCurated],
    30
  );
}

/**
 * Populates initial Home charts & enriches curated catalog HD artwork for any seed missing a cover.
 */
export async function fetchHomePopularTracks(signal?: AbortSignal): Promise<{
  featuredHits: ChartTrack[];
  globalHits: ChartTrack[];
  indoHits: ChartTrack[];
}> {
  const seedsToEnrich = CURATED_TOP_HITS_ORIGINAL.map((seed, idx) => ({ seed, idx }))
    .filter(({ seed }) => !seed.coverUrl)
    .slice(0, 45);

  const artEnrichments = await Promise.all(
    seedsToEnrich.map(({ seed }) =>
      fetchItunesArtworkMetadataOnly(`${seed.title} ${seed.artist}`, signal).catch(() => null)
    )
  );

  const enrichmentByIndex = new Map<
    number,
    { coverUrl?: string; duration?: number; album?: string } | null
  >();
  seedsToEnrich.forEach(({ idx }, pos) => {
    enrichmentByIndex.set(idx, artEnrichments[pos] ?? null);
  });

  const featuredHits: ChartTrack[] = CURATED_TOP_HITS_ORIGINAL.map((seed, idx) => {
    const enriched = enrichmentByIndex.get(idx);
    const ytThumb = seed.youtubeId
      ? `https://i.ytimg.com/vi/${seed.youtubeId}/hqdefault.jpg`
      : DEFAULT_COVER_IMAGE;
    return {
      id: `tophit_${idx + 1}_${seed.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      rank: idx + 1,
      title: seed.title,
      artist: seed.artist,
      album: enriched?.album || seed.album,
      genre: seed.genre,
      coverUrl: seed.coverUrl || enriched?.coverUrl || ytThumb,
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

  const globalHits = featuredHits.filter((c) => c.regionTag === "Global").slice(0, 24);
  const indoHits = featuredHits.filter((c) => c.regionTag === "Indonesia").slice(0, 24);

  return { featuredHits, globalHits, indoHits };
}

const RADIO_SEEDS_INDO = [
  "Tulus",
  "Hindia",
  "NIKI",
  "Pamungkas",
  "Mahalini",
  "Juicy Luicy",
  "Bernadya",
  "Sal Priadi",
  "Nadin Amizah",
  "Sheila On 7",
  "Dewa 19",
  "Raisa",
  "Afgan",
  "Reality Club",
];

const RADIO_SEEDS_GLOBAL = [
  "The Weeknd",
  "A$AP Rocky",
  "Frank Ocean",
  "Mac DeMarco",
  "Bruno Mars",
  "SZA",
  "Kendrick Lamar",
  "Ken Carson",
  "DJ Snake",
  "Dua Lipa",
  "Billie Eilish",
  "Daniel Caesar",
  "GERXMVP",
  "Travis Scott",
  "Arctic Monkeys",
  "Sabrina Carpenter",
  "Calvin Harris",
];

const RADIO_SEEDS_CAMPUR = [
  "Tulus",
  "A$AP Rocky",
  "Frank Ocean",
  "Mac DeMarco",
  "The Weeknd",
  "DJ Snake",
  "Ken Carson",
  "Disclosure",
  "Hindia",
  "Fred again..",
  "SZA",
  "GERXMVP",
  "Bernadya",
  "Bruno Mars",
  "Calvin Harris",
  "NIKI",
  "Kendrick Lamar",
  "Travis Scott",
  "Arctic Monkeys",
  "Pamungkas",
];

/**
 * Smart Auto-Play Radio Queue:
 * Draws primarily from the verified Official Curated Catalog (instant YouTube IDs)
 * plus live iTunes/YouTube matches so Next/Campur-Campur never stalls or repeats.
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
      /pamungkas|tulus|hindia|bernadya|mahalini|juicy|fourtwnty|kunto|sal priadi|feast|indonesia|raisa|afgan|lyodra|tiara|ziva|noah|dewa|sheila|reality club/.test(
        seedText
      ));

  const pool = campurMode
    ? RADIO_SEEDS_CAMPUR.filter((artist) => !seedText.includes(artist.toLowerCase()))
    : isIndoVibe
    ? RADIO_SEEDS_INDO.filter((artist) => !seedText.includes(artist.toLowerCase()))
    : RADIO_SEEDS_GLOBAL.filter((artist) => !seedText.includes(artist.toLowerCase()));

  const shuffledSeeds = [...pool].sort(() => Math.random() - 0.5).slice(0, 2);

  const liveDiversity = await searchItunesCatalogMetadata(
    shuffledSeeds[0] || (isIndoVibe ? "Indonesian Pop" : "Top Hits"),
    16,
    0,
    signal,
    isIndoVibe ? "id" : undefined
  ).catch(() => [] as Track[]);

  const curatedPool = INITIAL_TOP_HITS_CHART.filter((item) => {
    if (campurMode) return true;
    if (isIndoVibe) return item.regionTag === "Indonesia";
    return true;
  }).map(curatedChartToTrack);

  // Prioritize tracks that already have verified youtubeIds for zero-delay transitions
  const candidatePool: Track[] = [...curatedPool, ...liveDiversity];

  const forbiddenTitles = [seedTrack.title, ...excludeTitles];
  const seenArtists = new Set<string>();
  const filtered: Track[] = [];

  const randomized = candidatePool.sort((a, b) => {
    const aHasYt = a.youtubeId ? 1 : 0;
    const bHasYt = b.youtubeId ? 1 : 0;
    if (aHasYt !== bHasYt) return bHasYt - aHasYt;
    return Math.random() - 0.5;
  });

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
      ...curatedPool.filter((c) => artistsShareTokens(c.artist, displayArtist)),
      ...tracks.filter((t) => artistsShareTokens(t.artist, displayArtist)),
      ...tracks,
    ],
    65
  );

  if (artistTracks.length > 0) {
    mixes.push({
      id: `mix_thisis_${slug}`,
      title: `This Is ${displayArtist}`,
      description: `Koleksi lengkap lagu resmi dan pilihan studio terbaik dari ${displayArtist}.`,
      coverUrl:
        artistTracks.find((t) => t.coverUrl && t.coverUrl !== DEFAULT_COVER_IMAGE)?.coverUrl ||
        DEFAULT_COVER_IMAGE,
      creator: "Sonus Editorial",
      badgeLabel: "Playlist Artis",
      colorHex: "#1E3A2F",
      tracks: artistTracks,
    });
  }

  // Surface official multi-track albums from matched artist (e.g. Pamungkas: Walk the Talk, Flying Solo, Solipsism, Birdy, Hardcore Romance)
  const albumGroupsMap = new Map<string, Track[]>();
  for (const t of artistTracks) {
    const albName = (t.album || "").trim();
    if (!albName || /official (topic|studio) audio|official release/i.test(albName)) continue;
    const list = albumGroupsMap.get(albName) ?? [];
    list.push(t);
    albumGroupsMap.set(albName, list);
  }
  const multiTrackAlbums = Array.from(albumGroupsMap.entries())
    .filter(([, list]) => list.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5);

  for (const [albumName, albumTracks] of multiTrackAlbums) {
    const albSlug = albumName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    mixes.push({
      id: `mix_album_${albSlug}`,
      title: albumName,
      description: `Album resmi ${albumName} oleh ${displayArtist}.`,
      coverUrl:
        albumTracks.find((t) => t.coverUrl && t.coverUrl !== DEFAULT_COVER_IMAGE)?.coverUrl ||
        DEFAULT_COVER_IMAGE,
      creator: displayArtist,
      badgeLabel: "Album Resmi",
      colorHex: "#4E1B2B",
      tracks: albumTracks,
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

  if (/house|edm|club|dj|fred|disclosure|calvin|tiesto|meduza|kygo|fisher|avicii|guetta|garrix/i.test(clean)) {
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

  return mixes.slice(0, 8);
}
