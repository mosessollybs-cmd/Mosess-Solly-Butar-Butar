import type { ChartTrack, OnlineGenreCategory, Track } from "../types/music";
import { CURATED_TOP_HITS_ORIGINAL } from "../data/officialHits";
import { DEFAULT_COVER_IMAGE } from "./trackImporter";

const AUDIUS_HOSTS = [
  "https://discoveryprovider.audius.co",
  "https://api.audius.co",
] as const;

const PIPED_SEARCH_HOSTS = [
  "https://api.piped.private.coffee",
  "https://pipedapi.kavin.rocks",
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

interface ItunesMetadataItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
}

interface ItunesMetadataResponse {
  results?: ItunesMetadataItem[];
}

/**
 * Upgrades artwork URLs (iTunes, Audius, YouTube) to crisp HD resolution (800px–1000px).
 * Note: Used strictly for cover art — iTunes previewUrl is NEVER used for audio.
 */
export function upgradeArtworkToHD(url?: string): string {
  if (!url) return "";
  let out = url.trim();
  if (!out) return "";
  if (out.startsWith("http://")) {
    out = `https://${out.slice(7)}`;
  }
  if (/mzstatic\.com/i.test(out)) {
    return out.replace(/\d{2,4}x\d{2,4}(bb|cc|sr)?/i, "800x800bb");
  }
  if (/audius/i.test(out) && /(150x150|480x480)\.jpg/i.test(out)) {
    return out.replace(/(150x150|480x480)\.jpg/i, "1000x1000.jpg");
  }
  if (/i\.ytimg\.com\/vi\/([^/]+)\/(default|mqdefault)\.jpg/i.test(out)) {
    return out.replace(/\/(default|mqdefault)\.jpg/i, "/hqdefault.jpg");
  }
  return out;
}

function getAudiusArtworkHD(artwork?: AudiusTrackItem["artwork"]): string {
  if (!artwork) return DEFAULT_COVER_IMAGE;
  const raw = artwork["1000x1000"] || artwork["480x480"] || artwork["150x150"] || "";
  return upgradeArtworkToHD(raw) || DEFAULT_COVER_IMAGE;
}

function isCleanOfficialTitle(title: string, uploader: string, rawQuery = ""): boolean {
  const combined = `${title} ${uploader}`.toLowerCase();
  const q = rawQuery.toLowerCase();
  const allowSpeedVariant = /sped\s*up|slowed|reverb|nightcore|remix|karaoke|instrumental/.test(q);
  if (
    !allowSpeedVariant &&
    /gerxmvp|sped\s*up|slowed\s*\+?\s*reverb|nightcore|ai\s*cover|name\s*that\s*tune|karaoke\s*version|ringtone|8d\s*audio/i.test(
      combined
    )
  ) {
    return false;
  }
  return true;
}

function cleanTrackDisplayMeta(rawTitle: string, rawUploader: string): {
  title: string;
  artist: string;
} {
  let title = rawTitle
    .replace(/\[(?:official|lyric|lyrics|audio|hd|hq|mv|video|mp3|128kbps|192kbps|320kbps)[^\]]*\]/gi, "")
    .replace(/\((?:official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?(?:\s*video)?)|lyric(?:s)?(?:\s*video)?|audio|hd|hq|\d{2,3}\s*kbps|mp3[_\s]*\d*k?)\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  let artist = rawUploader.trim() || "Unknown Artist";

  // Many Audius uploads embed "Artist - Title" into track.title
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
    .filter((w) => w.length >= 3 && !["the", "and", "feat", "with", "official", "audio", "live"].includes(w));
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

function inferMoodCategory(genre?: string, hint = ""): OnlineGenreCategory {
  const g = `${genre || ""} ${hint}`.toLowerCase();
  if (/indo|indonesia|tulus|hindia|pamungkas|bernadya|juicy|mahalini|niki/.test(g)) {
    return "Indo Santai";
  }
  if (/hip|rap|trap/.test(g)) return "Hip-Hop";
  if (/r&b|soul|chill|lofi|acoustic/.test(g)) return "R&B & Chill";
  if (/electronic|dance|edm|house|techno|workout|synth/.test(g)) {
    return "Nge-Beat / Workout";
  }
  return "Pop Barat";
}

function mapAudiusTrack(item: AudiusTrackItem, host: string, queryHint = ""): Track | null {
  if (!item.id || !item.title) return null;
  const dur = Number(item.duration) || 0;
  // Strictly enforce full-length tracks (min 60s, max 9m30s — rejects 30s clips & hour-long mixes)
  if (dur < 60 || dur > 570) return null;

  const rawUploader = item.user?.name || item.user?.handle || "";
  if (!isCleanOfficialTitle(item.title, rawUploader, queryHint)) return null;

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
    streamUrl: `${host}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=AURA_SOUND`,
    sourceType: "stream",
    searchQuery: `${cleaned.title} ${cleaned.artist}`,
    downloadable: true,
    genre: item.genre || "Music",
    moodCategory: inferMoodCategory(item.genre, `${cleaned.title} ${cleaned.artist} ${queryHint}`),
    addedAt: Date.now(),
  };
}

async function fetchAudiusJson(path: string, signal?: AbortSignal): Promise<{ host: string; data: AudiusTrackItem[] }> {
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

function extractVideoIdFromPipedUrl(url?: string): string | null {
  if (!url) return null;
  const match = url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (match) return match[1];
  const shortMatch = url.match(/([a-zA-Z0-9_-]{11})$/);
  return shortMatch ? shortMatch[1] : null;
}

async function searchPipedMusicFallback(
  query: string,
  limit = 10,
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
        const videoId = extractVideoIdFromPipedUrl(item.url);
        const dur = Number(item.duration) || 0;
        if (!videoId || !item.title || dur < 75 || dur > 570) continue;
        const uploader = item.uploaderName || "Official Audio";
        if (!isCleanOfficialTitle(item.title, uploader, query)) continue;
        const cleaned = cleanTrackDisplayMeta(item.title, uploader.replace(/\s*-\s*Topic$/i, ""));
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
          moodCategory: inferMoodCategory("", `${cleaned.title} ${cleaned.artist} ${query}`),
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
 * Fetches HD 800x800bb album art & official full track duration metadata ONLY from iTunes.
 * STRICTLY NEVER accesses or stores previewUrl.
 */
async function fetchItunesArtworkMetadataOnly(
  term: string,
  signal?: AbortSignal
): Promise<{ coverUrl?: string; duration?: number; album?: string } | null> {
  try {
    const resp = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=1`,
      { signal }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as ItunesMetadataResponse;
    const first = data.results?.[0];
    if (!first) return null;
    return {
      coverUrl: upgradeArtworkToHD(first.artworkUrl100),
      duration: first.trackTimeMillis ? Math.round(first.trackTimeMillis / 1000) : undefined,
      album: first.collectionName,
    };
  } catch {
    return null;
  }
}

function deduplicateTracks(tracks: Track[], limit: number): Track[] {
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

/**
 * Primary Online Full-Track Search (Audius Discovery API primary + Piped full-duration fallback).
 * Strictly returns full 1m–9.5m tracks, NEVER 30-second previews.
 */
export async function searchFullTracks(
  query: string,
  limit = 25,
  signal?: AbortSignal
): Promise<Track[]> {
  const clean = query.trim();
  if (!clean) return [];

  const [audiusResult, pipedResults] = await Promise.all([
    fetchAudiusJson(
      `/v1/tracks/search?query=${encodeURIComponent(clean)}&app_name=AURA_SOUND&limit=${Math.min(
        30,
        limit + 8
      )}`,
      signal
    ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
    searchPipedMusicFallback(clean, 8, signal).catch(() => [] as Track[]),
  ]);

  if (signal?.aborted) return [];

  const audiusTracks = audiusResult.data
    .map((item) => mapAudiusTrack(item, audiusResult.host, clean))
    .filter((t): t is Track => Boolean(t));

  // If Audius found full CORS-playable streams for this search, lead with them and complement with Piped hits
  const combined = [...audiusTracks, ...pipedResults];
  return deduplicateTracks(combined, limit);
}

/**
 * Resolves a ChartTrack or unstreamed Track into a full-duration playable track (3–5 minutes).
 * Tries Audius full-track stream first (enabling Web Audio 5-Band EQ & Visualizer),
 * then falls back to Piped/YouTube full-length track playback.
 */
export async function resolveFullTrackStream(
  track: Track,
  signal?: AbortSignal
): Promise<Track | null> {
  if (track.sourceType === "local") return track;
  if (track.streamUrl && !/audio-ssl\.itunes\.apple\.com|preview/i.test(track.streamUrl)) {
    return track;
  }

  const query = track.searchQuery || `${track.title} ${track.artist}`;
  const audiusResp = await fetchAudiusJson(
    `/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=AURA_SOUND&limit=8`,
    signal
  ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] }));

  const audiusCandidates = audiusResp.data
    .map((item) => mapAudiusTrack(item, audiusResp.host, query))
    .filter((t): t is Track => Boolean(t));

  if (audiusCandidates.length > 0) {
    const exactMatch =
      audiusCandidates.find((c) => titlesTooSimilar(c.title, track.title)) || audiusCandidates[0];
    return {
      ...track,
      streamUrl: exactMatch.streamUrl,
      coverUrl:
        track.coverUrl && track.coverUrl !== DEFAULT_COVER_IMAGE
          ? track.coverUrl
          : exactMatch.coverUrl,
      duration: track.duration >= 60 ? track.duration : exactMatch.duration,
      format: "MP3 FULL",
      sourceType: "stream",
    };
  }

  if (track.youtubeId) {
    return { ...track, sourceType: "youtube" };
  }

  const pipedMatches = await searchPipedMusicFallback(query, 3, signal).catch(() => [] as Track[]);
  if (pipedMatches.length > 0) {
    return {
      ...track,
      youtubeId: pipedMatches[0].youtubeId,
      coverUrl:
        track.coverUrl && track.coverUrl !== DEFAULT_COVER_IMAGE
          ? track.coverUrl
          : pipedMatches[0].coverUrl,
      duration: track.duration >= 60 ? track.duration : pipedMatches[0].duration,
      sourceType: "youtube",
    };
  }

  return null;
}

/**
 * Populates Home with real full-duration popular tracks (Indonesian + Global) & HD artwork.
 */
export async function fetchHomePopularTracks(signal?: AbortSignal): Promise<{
  featuredHits: ChartTrack[];
  globalHits: ChartTrack[];
  indoHits: ChartTrack[];
}> {
  const [trendingRes, indoRes1, indoRes2, globalRes, ...artEnrichments] = await Promise.all([
    fetchAudiusJson(`/v1/tracks/trending?app_name=AURA_SOUND&limit=20`, signal).catch(() => ({
      host: AUDIUS_HOSTS[0],
      data: [] as AudiusTrackItem[],
    })),
    fetchAudiusJson(
      `/v1/tracks/search?query=${encodeURIComponent("Pamungkas")}&app_name=AURA_SOUND&limit=6`,
      signal
    ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
    fetchAudiusJson(
      `/v1/tracks/search?query=${encodeURIComponent("Tulus Hindia")}&app_name=AURA_SOUND&limit=8`,
      signal
    ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
    fetchAudiusJson(
      `/v1/tracks/search?query=${encodeURIComponent("The Weeknd Bruno Mars")}&app_name=AURA_SOUND&limit=8`,
      signal
    ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] })),
    ...CURATED_TOP_HITS_ORIGINAL.slice(0, 14).map((seed) =>
      fetchItunesArtworkMetadataOnly(`${seed.title} ${seed.artist}`, signal)
    ),
  ]);

  const featuredHits: ChartTrack[] = CURATED_TOP_HITS_ORIGINAL.map((seed, idx) => {
    const enriched = idx < artEnrichments.length ? artEnrichments[idx] : null;
    return {
      id: `tophit_${idx + 1}_${seed.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      rank: idx + 1,
      title: seed.title,
      artist: seed.artist,
      album: enriched?.album || seed.album,
      genre: seed.genre,
      coverUrl: enriched?.coverUrl || DEFAULT_COVER_IMAGE,
      country: seed.country,
      regionTag: seed.regionTag,
      moodCategory: seed.moodCategory,
      duration: enriched?.duration && enriched.duration >= 60 ? enriched.duration : seed.duration,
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
      mapAudiusTrack(item, idx < indoRes1.data.length ? indoRes1.host : indoRes2.host, "indonesia")
    )
    .filter((t): t is Track => Boolean(t));

  const toChart = (t: Track, rank: number, region: "Global" | "Indonesia"): ChartTrack => ({
    id: t.id,
    rank,
    title: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre || "Music",
    coverUrl: t.coverUrl,
    country: region === "Indonesia" ? "id" : "us",
    regionTag: region,
    moodCategory: t.moodCategory || (region === "Indonesia" ? "Indo Santai" : "Pop Barat"),
    duration: t.duration,
    streamUrl: t.streamUrl,
  });

  const globalHits = deduplicateTracks([...trendingTracks, ...globalAudius], 14).map((t, i) =>
    toChart(t, i + 1, "Global")
  );
  const indoHits = deduplicateTracks(indoAudius, 12).map((t, i) =>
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
];

const RADIO_SEEDS_GLOBAL = [
  "The Weeknd",
  "Bruno Mars",
  "SZA",
  "Kendrick Lamar",
  "Dua Lipa",
  "Billie Eilish",
  "Frank Ocean",
  "Daniel Caesar",
];

/**
 * Smart Auto-Play Radio Queue:
 * Generates diverse full-length tracks from different artists/vibes so hitting Next
 * or finishing a track from Search NEVER replays duplicates/remixes of the searched title.
 */
export async function fetchSmartRadioTracks(
  seedTrack: Track,
  excludeIds: Set<string>,
  excludeTitles: string[] = [],
  signal?: AbortSignal
): Promise<Track[]> {
  const seedText = `${seedTrack.title} ${seedTrack.artist} ${seedTrack.genre || ""} ${
    seedTrack.moodCategory || ""
  }`.toLowerCase();

  const isIndoVibe =
    seedTrack.moodCategory === "Indo Santai" ||
    /pamungkas|tulus|hindia|bernadya|mahalini|juicy|fourtwnty|kunto|sal priadi|feast|indonesia|kenangan|hati|bone|evaluasi|lantas|sial/.test(
      seedText
    );

  const pool = isIndoVibe
    ? RADIO_SEEDS_INDO.filter((artist) => !seedText.includes(artist.toLowerCase()))
    : RADIO_SEEDS_GLOBAL.filter((artist) => !seedText.includes(artist.toLowerCase()));

  // Pick 3 randomized seeds from the complementary vibe pool
  const shuffledSeeds = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);

  const [trendingRes, ...seedResults] = await Promise.all([
    fetchAudiusJson(`/v1/tracks/trending?app_name=AURA_SOUND&limit=14`, signal).catch(() => ({
      host: AUDIUS_HOSTS[0],
      data: [] as AudiusTrackItem[],
    })),
    ...shuffledSeeds.map((q) =>
      fetchAudiusJson(
        `/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=AURA_SOUND&limit=6`,
        signal
      ).catch(() => ({ host: AUDIUS_HOSTS[0], data: [] as AudiusTrackItem[] }))
    ),
  ]);

  if (signal?.aborted) return [];

  const candidatePool: Track[] = [];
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

  // Shuffle candidates before picking to guarantee varied order every time
  const randomized = candidatePool.sort(() => Math.random() - 0.5);

  for (const candidate of randomized) {
    if (excludeIds.has(candidate.id)) continue;
    if (forbiddenTitles.some((t) => titlesTooSimilar(candidate.title, t))) continue;

    // Encourage artist variety in radio queue (max 1 track per artist in one batch)
    const artistKey = candidate.artist.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (artistKey && seenArtists.has(artistKey)) continue;
    if (artistKey) seenArtists.add(artistKey);

    filtered.push(candidate);
    if (filtered.length >= 12) break;
  }

  return filtered;
}
