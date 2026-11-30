import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { Readable } from "stream";
import dotenv from "dotenv";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { CURATED_TOP_HITS_ORIGINAL } from "./src/data/officialHits";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.tokhmi.xyz",
  "https://api.piped.private.coffee",
  "https://pipedapi.moomoo.me",
];

const INVIDIOUS_INSTANCES = [
  "https://inv.tux.pizza",
  "https://vid.puffyan.us",
  "https://invidious.nerdvpn.de",
];

type MoodCategory =
  | "R&B & Chill"
  | "Pop Barat"
  | "Hip-Hop"
  | "Indo Santai"
  | "House Music"
  | "Nge-Beat / Workout";

interface NormalizedChartTrack {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  coverUrl: string;
  country: "us" | "id";
  regionTag?: "Global" | "Indonesia";
  moodCategory?: MoodCategory;
  duration?: number;
}

let cachedTopHits: { items: NormalizedChartTrack[]; expiresAt: number } | null = null;

// Fetch high-res official album artwork metadata only (never previewUrl)
async function fetchOfficialArtworkMeta(
  title: string,
  artist: string
): Promise<{ coverUrl: string; album?: string; duration?: number }> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      `${title} ${artist}`
    )}&entity=song&limit=1`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!resp.ok) return { coverUrl: "" };
    const json = (await resp.json()) as {
      results?: Array<{
        artworkUrl100?: string;
        collectionName?: string;
        trackTimeMillis?: number;
      }>;
    };
    const first = json.results?.[0];
    if (!first) return { coverUrl: "" };
    return {
      coverUrl: (first.artworkUrl100 || "").replace(/\/\d+x\d+bb\./, "/800x800bb."),
      album: first.collectionName,
      duration: first.trackTimeMillis ? Math.round(first.trackTimeMillis / 1000) : undefined,
    };
  } catch {
    return { coverUrl: "" };
  }
}

async function getCuratedTopHitsOriginal(): Promise<NormalizedChartTrack[]> {
  if (cachedTopHits && Date.now() < cachedTopHits.expiresAt) {
    return cachedTopHits.items;
  }

  const enriched = await Promise.all(
    CURATED_TOP_HITS_ORIGINAL.map(async (seed, idx) => {
      const meta = await fetchOfficialArtworkMeta(seed.title, seed.artist);
      return {
        id: `tophit_${idx + 1}_${seed.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
        rank: idx + 1,
        title: seed.title,
        artist: seed.artist,
        album: meta.album || seed.album,
        genre: seed.genre,
        coverUrl: meta.coverUrl || "",
        country: seed.country,
        regionTag: seed.regionTag,
        moodCategory: seed.moodCategory,
        duration: meta.duration || seed.duration,
      };
    })
  );

  cachedTopHits = {
    items: enriched,
    expiresAt: Date.now() + 30 * 60 * 1000,
  };
  return enriched;
}

function inferMoodCategoryFromGenre(genre: string, country: "us" | "id"): MoodCategory {
  const g = genre.toLowerCase();
  if (country === "id") return "Indo Santai";
  if (g.includes("hip-hop") || g.includes("rap")) return "Hip-Hop";
  if (g.includes("r&b") || g.includes("soul")) return "R&B & Chill";
  if (g.includes("dance") || g.includes("electronic") || g.includes("fitness")) {
    return "Nge-Beat / Workout";
  }
  return "Pop Barat";
}

interface ItunesEntry {
  id?: { attributes?: { "im:id"?: string } };
  "im:name"?: { label?: string };
  "im:artist"?: { label?: string };
  "im:image"?: Array<{ label?: string }>;
  "im:collection"?: { "im:name"?: { label?: string } };
  category?: { attributes?: { label?: string } };
}

// Metadata-only chart discovery (no 30s preview URLs)
async function fetchChartMetadata(country: "us" | "id", limit = 20): Promise<NormalizedChartTrack[]> {
  const url = `https://itunes.apple.com/${country}/rss/topsongs/limit=${limit}/json`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!resp.ok) throw new Error(`Chart fetch failed: ${resp.status}`);
  const data = (await resp.json()) as { feed?: { entry?: ItunesEntry[] } };
  const entries = data.feed?.entry || [];

  return entries
    .map((entry, index) => {
      const id = entry.id?.attributes?.["im:id"] || `${country}_${index}`;
      const title = entry["im:name"]?.label || "Unknown Track";
      const artist = entry["im:artist"]?.label || "Unknown Artist";
      const album =
        entry["im:collection"]?.["im:name"]?.label ||
        (country === "id" ? "Top Indonesia" : "Top Global");
      const genre = entry.category?.attributes?.label || "Pop";
      const images = entry["im:image"] || [];
      const largestImg = images[images.length - 1]?.label || "";
      const coverUrl = largestImg.replace(/\/\d+x\d+bb\./, "/600x600bb.");
      return {
        id: `chart_${country}_${id}`,
        rank: index + 1,
        title,
        artist,
        album,
        genre,
        coverUrl,
        country,
        regionTag: (country === "id" ? "Indonesia" : "Global") as "Indonesia" | "Global",
        moodCategory: inferMoodCategoryFromGenre(genre, country),
      };
    })
    .filter((item) => !/ai\s*cover/i.test(`${item.title} ${item.artist}`));
}

function parseYouTubeDuration(text: string): number {
  if (!text) return 0;
  const parts = text.split(":").map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

interface NormalizedYouTubeTrack {
  id: string;
  externalId: string;
  youtubeId: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverUrl: string;
  sourceType: "youtube";
  downloadable: boolean;
  format: string;
  searchQuery?: string;
}

interface RawYouTubeCandidate {
  videoId: string;
  title: string;
  uploader: string;
  duration: number;
  thumbnail: string;
}

const NON_ORIGINAL_RE =
  /\b(flip|re[-\s]?flex|reflex|bootleg|rework|mashup|vip\s*mix|club\s*mix|extended\s*mix|dj\s*mix|free\s*download|unofficial|unfinished|type\s*beat|cover|karaoke|instrumental|sped\s*up|slowed|reverb|nightcore|8d\s*audio|ai\s*cover|ai\s*version|ai\s*generated|suno|udio|parody|tutorial|reaction|synthesia|lirik\s*cover|acoustic\s*cover|guitar\s*cover|piano\s*cover)\b/i;

function isRejectedNonOriginal(title: string, uploader: string, rawUserQuery: string): boolean {
  const qLower = rawUserQuery.toLowerCase();
  const combined = `${title} ${uploader}`;
  if (NON_ORIGINAL_RE.test(combined)) {
    const matched = combined.match(NON_ORIGINAL_RE)?.[0]?.toLowerCase() || "";
    const normMod = matched.replace(/[\s-]+/g, "");
    const normQ = qLower.replace(/[\s-]+/g, "");
    if (!qLower.includes(matched) && !normQ.includes(normMod)) return true;
  }
  if (/\b(remix|remixed)\b/i.test(combined) && !qLower.includes("remix")) {
    return true;
  }
  if (/\bedit\b/i.test(title) && !/\bradio\s*edit\b/i.test(title) && !qLower.includes("edit")) {
    return true;
  }
  if (/\b[A-Z]{2}[-_]?[A-Z0-9]{3}[-_]?\d{2}[-_]?\d{5}\b/.test(combined)) {
    return true;
  }
  return false;
}

function scoreOfficialCandidate(c: RawYouTubeCandidate, rawUserQuery: string): number {
  let score = 0;
  const uploaderLower = c.uploader.toLowerCase();
  const titleLower = c.title.toLowerCase();

  // Auto-generated YouTube Topic channels are 100% official studio audio & rarely embed-blocked
  if (/\s-\s*topic$/i.test(c.uploader)) {
    score += 130;
  }
  if (titleLower.includes("official audio")) {
    score += 85;
  } else if (titleLower.includes("official lyric")) {
    score += 55;
  } else if (titleLower.includes("audio")) {
    score += 30;
  }

  if (uploaderLower.includes("vevo") || uploaderLower.includes("official")) {
    score += 35;
  }

  if (/\b(official\s*music\s*video|music\s*video|m\/v|\bmv\b)\b/i.test(titleLower)) {
    score -= 25;
  }
  if (/\blive\b/i.test(titleLower) && !rawUserQuery.toLowerCase().includes("live")) {
    score -= 40;
  }

  const tokens = rawUserQuery
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  for (const tok of tokens) {
    if (titleLower.includes(tok) || uploaderLower.includes(tok)) {
      score += 10;
    }
  }

  return score;
}

const candidatesCache = new Map<
  string,
  { items: RawYouTubeCandidate[]; expiresAt: number }
>();

const searchCache = new Map<
  string,
  { items: NormalizedYouTubeTrack[]; expiresAt: number }
>();

async function fetchPipedSearch(base: string, searchTerm: string): Promise<RawYouTubeCandidate[]> {
  const resp = await fetch(
    `${base}/search?q=${encodeURIComponent(searchTerm)}&filter=music_songs`,
    { signal: AbortSignal.timeout(2600) }
  );
  if (!resp.ok) throw new Error("piped search error");
  const json = (await resp.json()) as {
    items?: Array<{
      url?: string;
      title?: string;
      uploaderName?: string;
      duration?: number;
      thumbnail?: string;
    }>;
  };
  const items = (json.items || [])
    .map((item) => {
      const match = item.url?.match(/v=([a-zA-Z0-9_-]{11})/);
      const videoId = match?.[1] || "";
      const dur = Number(item.duration || 0);
      if (!videoId || dur < 60 || dur > 900) return null;
      return {
        videoId,
        title: item.title || "Official Audio",
        uploader: item.uploaderName || "Artist",
        duration: dur,
        thumbnail: item.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
    })
    .filter((x): x is RawYouTubeCandidate => Boolean(x));
  if (items.length === 0) throw new Error("empty");
  return items;
}

async function fetchInvidiousSearch(
  base: string,
  searchTerm: string
): Promise<RawYouTubeCandidate[]> {
  const resp = await fetch(
    `${base}/api/v1/search?q=${encodeURIComponent(searchTerm)}&type=video`,
    { signal: AbortSignal.timeout(2600) }
  );
  if (!resp.ok) throw new Error("invidious search error");
  const rows = (await resp.json()) as Array<{
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: number;
  }>;
  const items = (Array.isArray(rows) ? rows : [])
    .map((r) => {
      const videoId = r.videoId || "";
      const dur = Number(r.lengthSeconds || 0);
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || dur < 60 || dur > 900) return null;
      return {
        videoId,
        title: r.title || "Official Audio",
        uploader: r.author || "Artist",
        duration: dur,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
    })
    .filter((x): x is RawYouTubeCandidate => Boolean(x));
  if (items.length === 0) throw new Error("empty");
  return items;
}

async function fetchDirectYouTubeHtmlSearch(searchTerm: string): Promise<RawYouTubeCandidate[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    searchTerm
  )}&sp=EgIQAQ%253D%253D`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
    },
    signal: AbortSignal.timeout(4500),
  });
  if (!resp.ok) throw new Error("yt html error");
  const html = await resp.text();
  const marker = "var ytInitialData = ";
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) throw new Error("no marker");
  const afterMarker = html.slice(startIdx + marker.length);
  const endIdx = afterMarker.indexOf(";</script>");
  if (endIdx === -1) throw new Error("no end");
  const data = JSON.parse(afterMarker.slice(0, endIdx)) as Record<string, unknown>;

  const results: RawYouTubeCandidate[] = [];
  const stack: unknown[] = [data];
  const seen = new Set<string>();

  while (stack.length > 0 && results.length < 20) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === "object") {
      const vr = obj.videoRenderer as Record<string, unknown>;
      const videoId = typeof vr.videoId === "string" ? vr.videoId : "";
      if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
        seen.add(videoId);
        const titleRuns = (vr.title as { runs?: Array<{ text?: string }> })?.runs;
        const title = titleRuns?.map((r) => r.text || "").join("") || "Official Audio";
        const ownerRuns = (vr.ownerText as { runs?: Array<{ text?: string }> })?.runs;
        const uploader = ownerRuns?.map((r) => r.text || "").join("") || "Artist";
        const lengthText = (vr.lengthText as { simpleText?: string })?.simpleText || "";
        const duration = parseYouTubeDuration(lengthText);
        if (duration >= 60 && duration <= 900) {
          results.push({
            videoId,
            title,
            uploader,
            duration,
            thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          });
        }
      }
      continue;
    }
    if (Array.isArray(obj)) {
      for (let i = obj.length - 1; i >= 0; i--) stack.push(obj[i]);
    } else {
      for (const val of Object.values(obj)) {
        if (val && typeof val === "object") stack.push(val);
      }
    }
  }
  if (results.length === 0) throw new Error("empty");
  return results;
}

async function fetchYouTubeCandidatesForQuery(searchTerm: string): Promise<RawYouTubeCandidate[]> {
  const cacheKey = searchTerm.toLowerCase();
  const cached = candidatesCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.items;
  }

  try {
    const items = await Promise.any([
      ...PIPED_INSTANCES.map((base) => fetchPipedSearch(base, searchTerm)),
      ...INVIDIOUS_INSTANCES.map((base) => fetchInvidiousSearch(base, searchTerm)),
      fetchDirectYouTubeHtmlSearch(searchTerm),
    ]);
    candidatesCache.set(cacheKey, {
      items,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
    return items;
  } catch {
    return [];
  }
}

// Search 100% official studio audio ("Official Audio" + "Topic") excluding covers/AI/remixes
async function searchOfficialYouTubeAudio(
  rawQuery: string,
  limit = 12,
  excludeIds: Set<string> = new Set()
): Promise<NormalizedYouTubeTrack[]> {
  const cacheKey = `${rawQuery.toLowerCase()}__${limit}`;
  if (excludeIds.size === 0) {
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.items;
    }
  }

  const hasSuffix = /\b(official audio|topic|official lyric)\b/i.test(rawQuery);
  const queryOfficial = hasSuffix ? rawQuery : `${rawQuery} Official Audio`;
  const queryTopic = hasSuffix ? rawQuery : `${rawQuery} Topic`;

  const [officialList, topicList] = await Promise.all([
    fetchYouTubeCandidatesForQuery(queryOfficial),
    fetchYouTubeCandidatesForQuery(queryTopic),
  ]);

  const byId = new Map<string, RawYouTubeCandidate>();
  for (const c of [...topicList, ...officialList]) {
    if (excludeIds.has(c.videoId)) continue;
    if (isRejectedNonOriginal(c.title, c.uploader, rawQuery)) continue;
    if (!byId.has(c.videoId)) {
      byId.set(c.videoId, c);
    }
  }

  const ranked = Array.from(byId.values())
    .sort((a, b) => scoreOfficialCandidate(b, rawQuery) - scoreOfficialCandidate(a, rawQuery))
    .slice(0, limit);

  const normalized = ranked.map((c) => {
    const isTopic = /\s-\s*topic$/i.test(c.uploader);
    return {
      id: `yt_${c.videoId}`,
      externalId: c.videoId,
      youtubeId: c.videoId,
      title: c.title,
      artist: c.uploader.replace(/\s*-\s*Topic$/i, "").replace(/\s*VEVO$/i, "").trim(),
      album: isTopic ? "Official Topic Audio" : "Official Studio Audio",
      duration: c.duration,
      coverUrl: c.thumbnail || `https://i.ytimg.com/vi/${c.videoId}/hqdefault.jpg`,
      sourceType: "youtube" as const,
      downloadable: true,
      format: isTopic ? "TOPIC AUDIO" : "OFFICIAL AUDIO",
      searchQuery: rawQuery,
    };
  });

  if (excludeIds.size === 0 && normalized.length > 0) {
    searchCache.set(cacheKey, {
      items: normalized,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
  }

  return normalized;
}

function isAllowedAudioStreamUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return (
      host.endsWith(".googlevideo.com") ||
      host.includes("piped") ||
      host.includes("invidious") ||
      host.includes("puffyan") ||
      host.includes("tux.pizza") ||
      host.includes("nerdvpn") ||
      host.includes("kavin.rocks") ||
      host.includes("tokhmi.xyz") ||
      host.includes("private.coffee") ||
      host.includes("moomoo.me")
    );
  } catch {
    return false;
  }
}

const resolvedStreamCache = new Map<
  string,
  { url: string; mimeType: string; duration: number; expiresAt: number }
>();

async function fetchPipedAudioStream(
  base: string,
  videoId: string
): Promise<{ url: string; mimeType: string; duration: number }> {
  const resp = await fetch(`${base}/streams/${encodeURIComponent(videoId)}`, {
    signal: AbortSignal.timeout(2600),
  });
  if (!resp.ok) throw new Error("piped stream error");
  const data = (await resp.json()) as {
    duration?: number;
    audioStreams?: Array<{
      url?: string;
      mimeType?: string;
      bitrate?: number;
    }>;
  };
  const streams = (data.audioStreams || [])
    .filter((s) => s.url && isAllowedAudioStreamUrl(s.url))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  const best = streams.find((s) => s.mimeType?.includes("audio/mp4")) || streams[0];
  if (!best?.url) throw new Error("no audio stream");
  return {
    url: best.url,
    mimeType: best.mimeType?.split(";")[0] || "audio/mp4",
    duration: Number(data.duration || 0),
  };
}

async function fetchInvidiousAudioStream(
  base: string,
  videoId: string
): Promise<{ url: string; mimeType: string; duration: number }> {
  const resp = await fetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, {
    signal: AbortSignal.timeout(2600),
  });
  if (!resp.ok) throw new Error("invidious stream error");
  const data = (await resp.json()) as {
    lengthSeconds?: number;
    adaptiveFormats?: Array<{
      url?: string;
      type?: string;
      bitrate?: string | number;
    }>;
  };
  const audioFormats = (data.adaptiveFormats || [])
    .filter((f) => f.type?.startsWith("audio/") && f.url && isAllowedAudioStreamUrl(f.url))
    .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
  const best = audioFormats.find((f) => f.type?.includes("audio/mp4")) || audioFormats[0];
  if (!best?.url) throw new Error("no audio format");
  return {
    url: best.url,
    mimeType: best.type?.split(";")[0] || "audio/mp4",
    duration: Number(data.lengthSeconds || 0),
  };
}

async function resolveDirectYouTubeAudioStream(videoId: string): Promise<{
  url: string;
  mimeType: string;
  duration: number;
} | null> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;

  const cached = resolvedStreamCache.get(videoId);
  if (cached && Date.now() < cached.expiresAt) {
    return { url: cached.url, mimeType: cached.mimeType, duration: cached.duration };
  }

  try {
    const resolved = await Promise.any([
      ...PIPED_INSTANCES.map((base) => fetchPipedAudioStream(base, videoId)),
      ...INVIDIOUS_INSTANCES.map((base) => fetchInvidiousAudioStream(base, videoId)),
    ]);
    resolvedStreamCache.set(videoId, {
      ...resolved,
      expiresAt: Date.now() + 20 * 60 * 1000,
    });
    return resolved;
  } catch {
    return null;
  }
}

function extractYouTubeIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const allowedHosts = new Set([
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "youtu.be",
    ]);
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    if (parsed.hostname.toLowerCase() === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = parsed.searchParams.get("v");
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const match = parsed.pathname.match(/\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "sonus" });
  });

  // Top Hits Original (24 Curated Official Global & Indonesia Hits) + Live Charts
  app.get("/api/online/charts", async (req, res) => {
    const region = req.query.region === "id" ? "id" : "us";
    try {
      const [topHitsResult, chartResult] = await Promise.allSettled([
        getCuratedTopHitsOriginal(),
        fetchChartMetadata(region, 20),
      ]);

      res.json({
        region,
        topHitsOriginal: topHitsResult.status === "fulfilled" ? topHitsResult.value : [],
        charts: chartResult.status === "fulfilled" ? chartResult.value : [],
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to load online charts",
      });
    }
  });

  // 100% Official Original Song Search (YouTube Topic / Official Audio)
  app.get("/api/online/search", async (req, res) => {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const q = rawQ.slice(0, 120);
    if (!q) {
      res.status(400).json({ error: "Query parameter 'q' is required" });
      return;
    }

    try {
      const tracks = await searchOfficialYouTubeAudio(q, 12);
      res.json({
        query: q,
        tracks,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Search failed",
      });
    }
  });

  // Single-hop fast track + stream resolver for zero-delay switching & next-track prefetch
  app.get("/api/online/resolve-track", async (req, res) => {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const videoIdParam =
      typeof req.query.videoId === "string" ? req.query.videoId.trim() : "";

    try {
      let youtubeId = /^[a-zA-Z0-9_-]{11}$/.test(videoIdParam) ? videoIdParam : "";
      let topTrack: NormalizedYouTubeTrack | null = null;

      if (!youtubeId && rawQ) {
        const tracks = await searchOfficialYouTubeAudio(rawQ.slice(0, 120), 2);
        topTrack = tracks[0] ?? null;
        youtubeId = topTrack?.youtubeId || "";
      }

      if (!youtubeId) {
        res.json({ found: false, hasAudioStream: false });
        return;
      }

      const resolved = await resolveDirectYouTubeAudioStream(youtubeId);
      res.json({
        found: true,
        youtubeId,
        track: topTrack,
        hasAudioStream: Boolean(resolved),
        streamUrl: resolved ? `/api/online/yt-stream/${youtubeId}` : undefined,
        duration: resolved?.duration || topTrack?.duration || 0,
      });
    } catch {
      res.json({ found: false, hasAudioStream: false });
    }
  });

  // Silent smart auto-fallback resolver when a YouTube videoId has embed restrictions
  app.get("/api/online/youtube-fallback", async (req, res) => {
    const title = typeof req.query.title === "string" ? req.query.title.trim().slice(0, 100) : "";
    const artist = typeof req.query.artist === "string" ? req.query.artist.trim().slice(0, 80) : "";
    const excludeRaw = typeof req.query.exclude === "string" ? req.query.exclude : "";
    const excludeIds = new Set(
      excludeRaw
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^[a-zA-Z0-9_-]{11}$/.test(id))
    );

    const query = `${title} ${artist}`.trim();
    if (!query) {
      res.status(400).json({ error: "title or artist is required" });
      return;
    }

    try {
      const alternatives = await searchOfficialYouTubeAudio(query, 6, excludeIds);
      res.json({ alternatives });
    } catch {
      res.json({ alternatives: [] });
    }
  });

  // Check if Piped/Invidious direct audio stream is available for a YouTube videoId
  app.get("/api/online/yt-audio/:videoId", async (req, res) => {
    const videoId = req.params.videoId;
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: "Invalid video ID" });
      return;
    }
    const resolved = await resolveDirectYouTubeAudioStream(videoId);
    if (resolved) {
      res.json({
        hasAudioStream: true,
        streamUrl: `/api/online/yt-stream/${videoId}`,
        mimeType: resolved.mimeType,
        duration: resolved.duration,
      });
    } else {
      res.json({
        hasAudioStream: false,
        fallbackYoutubeId: videoId,
      });
    }
  });

  // Stream full-duration Piped/Invidious audio cleanly with Range support (enables EQ & Visualizer)
  app.get("/api/online/yt-stream/:videoId", async (req, res) => {
    const videoId = req.params.videoId;
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).send("Invalid video ID");
      return;
    }
    const resolved = await resolveDirectYouTubeAudioStream(videoId);
    if (!resolved) {
      res.status(404).send("Direct audio stream unavailable");
      return;
    }

    try {
      const headers: Record<string, string> = {};
      if (typeof req.headers.range === "string") {
        headers.Range = req.headers.range;
      }
      const upstream = await fetch(resolved.url, {
        headers,
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).send("Upstream stream error");
        return;
      }
      res.status(upstream.status);
      res.setHeader(
        "Content-Type",
        upstream.headers.get("content-type") || resolved.mimeType
      );
      const contentLen = upstream.headers.get("content-length");
      if (contentLen) res.setHeader("Content-Length", contentLen);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) res.setHeader("Content-Range", contentRange);
      res.setHeader("Accept-Ranges", "bytes");

      if (upstream.body) {
        Readable.fromWeb(upstream.body as unknown as import("stream/web").ReadableStream).pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).send("Stream proxy error");
    }
  });

  // Resolve YouTube URL safely (strict allowlist against SSRF)
  app.get("/api/online/youtube-info", async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    const videoId = extractYouTubeIdFromUrl(rawUrl);
    if (!videoId) {
      res.status(400).json({ error: "URL YouTube tidak valid" });
      return;
    }
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const resp = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
      const meta = resp.ok
        ? ((await resp.json()) as { title?: string; author_name?: string })
        : {};
      res.json({
        id: `yt_${videoId}`,
        externalId: videoId,
        youtubeId: videoId,
        title: meta.title || `YouTube Official Track (${videoId})`,
        artist: (meta.author_name || "YouTube").replace(/\s*-\s*Topic$/i, ""),
        album: "Official Studio Audio",
        duration: 0,
        coverUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        sourceType: "youtube",
        downloadable: true,
        format: "OFFICIAL AUDIO",
      });
    } catch {
      res.json({
        id: `yt_${videoId}`,
        externalId: videoId,
        youtubeId: videoId,
        title: `YouTube Official Track (${videoId})`,
        artist: "YouTube",
        album: "Official Studio Audio",
        duration: 0,
        coverUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        sourceType: "youtube",
        downloadable: true,
        format: "OFFICIAL AUDIO",
      });
    }
  });

  // Fetch time-synced (.lrc) or plain lyrics from LRCLIB with strict Title + Artist + ±3s duration matching
  app.get("/api/online/lyrics", async (req, res) => {
    const rawTitle = typeof req.query.title === "string" ? req.query.title.trim() : "";
    const rawArtist = typeof req.query.artist === "string" ? req.query.artist.trim() : "";
    const rawDuration = Number(req.query.duration || 0);

    if (!rawTitle) {
      res.status(400).json({ error: "Judul lagu diperlukan." });
      return;
    }

    const cleanLyricTitle = (t: string) =>
      t
        .replace(
          /\s*[\(\[]\s*(?:official(?:\s*music)?(?:\s*video|\s*audio|\s*lyric(?:s)?)?|lyric(?:s)?(?:\s*video)?|audio|video|hd|hq|4k|explicit|clean|album\s*version|radio\s*edit|remaster(?:ed)?(?:\s*\d{4})?|(?:feat|ft)\.?\s*[^)\]]*)[\)\]]/gi,
          " "
        )
        .replace(/\s+(?:feat|ft)\.?\s+[^-–]+$/i, "")
        .replace(/\s{2,}/g, " ")
        .trim()
        .slice(0, 120);

    const cleanLyricArtist = (a: string) =>
      a
        .replace(/\s*-\s*Topic$/i, "")
        .replace(/\s*(?:official|vevo)$/i, "")
        .replace(/\s*\([^)]*\)/g, "")
        .split(/\s*(?:,|&|feat\.?|ft\.?)\s*/i)[0]
        .trim()
        .slice(0, 100);

    const cleanTitle = cleanLyricTitle(rawTitle);
    const cleanArtist = cleanLyricArtist(rawArtist);

    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const tokenize = (s: string) =>
      s
        .toLowerCase()
        .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !["the", "and", "feat", "with"].includes(w));

    interface LrcItem {
      trackName?: string;
      artistName?: string;
      duration?: number;
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }

    const isStrictMatch = (item: LrcItem): boolean => {
      if (!item.syncedLyrics && !item.plainLyrics) return false;
      const candTitle = cleanLyricTitle(item.trackName || "");
      const candArtist = item.artistName || "";

      const nTargetTitle = norm(cleanTitle);
      const nCandTitle = norm(candTitle);
      if (!nTargetTitle || !nCandTitle) return false;

      const titleMatches =
        nTargetTitle === nCandTitle ||
        (nCandTitle.length >= 4 && nTargetTitle.includes(nCandTitle)) ||
        (nTargetTitle.length >= 4 && nCandTitle.includes(nTargetTitle));
      if (!titleMatches) {
        const tokT = tokenize(cleanTitle);
        const tokC = new Set(tokenize(candTitle));
        const overlap = tokT.filter((x) => tokC.has(x)).length;
        if (tokT.length === 0 || overlap / Math.max(tokT.length, tokC.size) < 0.75) {
          return false;
        }
      }

      // Reject version mismatches (live/remix/acoustic/sped up/slowed/karaoke) unless target title has it
      const lowTarget = rawTitle.toLowerCase();
      const lowCand = (item.trackName || "").toLowerCase();
      for (const mod of ["live", "remix", "acoustic", "instrumental", "karaoke", "sped up", "slowed"]) {
        if (lowCand.includes(mod) && !lowTarget.includes(mod)) return false;
      }

      if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
        const nTargetArtist = norm(cleanArtist);
        const nCandArtist = norm(candArtist);
        const nFullRawArtist = norm(rawArtist);
        const artistOk =
          nCandArtist.includes(nTargetArtist) ||
          nTargetArtist.includes(nCandArtist) ||
          (nFullRawArtist.length >= 3 &&
            (nCandArtist.includes(nFullRawArtist) || nFullRawArtist.includes(nCandArtist))) ||
          tokenize(rawArtist).some((tok) => tokenize(candArtist).includes(tok));
        if (!artistOk) return false;
      }

      // Strict ±3 second duration check when both track & candidate durations are known
      if (rawDuration >= 30 && typeof item.duration === "number" && item.duration > 0) {
        if (Math.abs(item.duration - rawDuration) > 3) return false;
      }

      return true;
    };

    try {
      // 1. Try exact match endpoint when artist is known
      if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
        const params = new URLSearchParams({
          track_name: cleanTitle,
          artist_name: cleanArtist,
        });
        if (rawDuration > 20 && rawDuration < 1200) {
          params.set("duration", String(Math.round(rawDuration)));
        }

        const getResp = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
          headers: { "User-Agent": "Sonus/1.0" },
          signal: AbortSignal.timeout(5000),
        });

        if (getResp.ok) {
          const item = (await getResp.json()) as LrcItem;
          if (isStrictMatch(item)) {
            res.json({
              syncedLyrics: item.syncedLyrics || null,
              plainLyrics: item.plainLyrics || null,
              source: "lrclib",
            });
            return;
          }
        }
      }

      // 2. Fallback to LRCLIB structured search (track_name + artist_name), strictly filtered
      const searchParams = new URLSearchParams({ track_name: cleanTitle });
      if (cleanArtist && cleanArtist.toLowerCase() !== "unknown artist") {
        searchParams.set("artist_name", cleanArtist);
      }
      const searchResp = await fetch(
        `https://lrclib.net/api/search?${searchParams.toString()}`,
        {
          headers: { "User-Agent": "Sonus/1.0" },
          signal: AbortSignal.timeout(5500),
        }
      );

      if (searchResp.ok) {
        const rows = (await searchResp.json()) as LrcItem[];
        const strictRows = Array.isArray(rows) ? rows.filter(isStrictMatch) : [];
        const chosen =
          strictRows.find((r) => Boolean(r.syncedLyrics)) ||
          strictRows.find((r) => Boolean(r.plainLyrics));
        if (chosen) {
          res.json({
            syncedLyrics: chosen.syncedLyrics || null,
            plainLyrics: chosen.plainLyrics || null,
            source: "lrclib",
          });
          return;
        }
      }

      res.json({ syncedLyrics: null, plainLyrics: null, source: null });
    } catch {
      res.json({ syncedLyrics: null, plainLyrics: null, source: null });
    }
  });

  // AI Mood DJ via Gemini API (Server-side)
  app.post("/api/ai-dj", async (req, res) => {
    const { prompt, localLibrary } = req.body as {
      prompt?: string;
      localLibrary?: Array<{
        id: string;
        title: string;
        artist: string;
        bpm?: number;
        energy?: number;
        tags?: string[];
      }>;
    };

    if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
      res.status(400).json({ error: "Prompt mood tidak boleh kosong." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "GEMINI_API_KEY belum dikonfigurasi di Secrets.",
      });
      return;
    }

    const sanitizedPrompt = prompt.trim().slice(0, 400);
    const libraryContext = Array.isArray(localLibrary)
      ? localLibrary.slice(0, 60).map((t) => ({
          id: String(t.id),
          title: String(t.title).slice(0, 80),
          artist: String(t.artist).slice(0, 60),
          bpm: typeof t.bpm === "number" ? Math.round(t.bpm) : 0,
          energy: typeof t.energy === "number" ? Number(t.energy.toFixed(2)) : 0.5,
        }))
      : [];

    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: JSON.stringify({
          userRequest: sanitizedPrompt,
          localTracks: libraryContext,
        }),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `Kamu adalah Sonus AI Mood DJ — kurator musik yang sangat paham bahasa gaul Indonesia sehari-hari (contoh: "bre", "santuy", "adem", "pulang kerja", "begadang", "galau", "balikin mood", "nge-beat", "lari", "ngoding") sekaligus bahasa Inggris.
Tugasmu:
1. Jawab pengguna dengan nada santai, hangat, elegan, dan tidak lebay dalam bahasa yang sesuai dengan input pengguna (Indonesia atau Inggris).
2. Tentukan profil audio (targetBpmMin, targetBpmMax, energyLevel: "low" | "medium" | "high", eqSuggestion: "Flat" | "Bass Boost" | "Vocal Clear" | "Night Calm").
3. Pilih ID lagu lokal yang paling cocok dari array localTracks (jika ada dan sesuai mood; bisa kosong jika localTracks kosong).
4. Berikan 5 rekomendasi lagu ORIGINAL RESMI dari musisi/penyanyi terkenal internasional maupun Indonesia (seperti The Weeknd, Bruno Mars, SZA, Sabrina Carpenter, Drake, Kendrick Lamar, NIKI, Billie Eilish, Tulus, Hindia, Bernadya, dll — BUKAN lagu AI atau artis fiktif). Sertakan title, artist, searchQuery ("<title> <artist> Official Audio"), vibe, dan bpmEstimate.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: "Respon hangat DJ dalam bahasa pengguna.",
              },
              moodLabel: {
                type: Type.STRING,
                description: "Nama mood singkat 2-3 kata, misal: Malam Tenang, Energi Lari.",
              },
              targetBpmMin: { type: Type.INTEGER },
              targetBpmMax: { type: Type.INTEGER },
              energyLevel: {
                type: Type.STRING,
                description: "low, medium, atau high",
              },
              eqSuggestion: {
                type: Type.STRING,
                description: "Flat, Bass Boost, Vocal Clear, atau Night Calm",
              },
              matchedLocalIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              onlineRecommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    artist: { type: Type.STRING },
                    searchQuery: { type: Type.STRING },
                    vibe: { type: Type.STRING },
                    bpmEstimate: { type: Type.INTEGER },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "AI DJ gagal merespons.";
      res.status(502).json({ error: msg });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Sonus server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
