import { parseBlob } from "music-metadata";
import type { StoredLocalTrackRecord, Track } from "../types/music";
import { analyzeAudioBlob } from "./audioAnalyzer";
import { saveLocalTrack, saveLyrics, updateLocalTrackAnalysis } from "./db";
import { extractDominantColor } from "./colorExtractor";
import { formatLrcTimestamp } from "./lrcParser";
import defaultCoverImg from "../assets/images/aura_default_cover_1795856990264.jpg";

const SUPPORTED_EXTENSIONS = [".mp3", ".m4a", ".flac", ".wav", ".ogg", ".aac", ".opus"];
export const DEFAULT_COVER_IMAGE = defaultCoverImg;

export function isSupportedAudioFile(file: File): boolean {
  if (file.type.startsWith("audio/")) return true;
  const lower = file.name.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "Unknown Track";
}

function getFormatLabel(fileName: string, mimeType: string): string {
  const ext = fileName.split(".").pop()?.toUpperCase();
  if (ext && ext.length <= 5) return ext;
  if (mimeType.includes("flac")) return "FLAC";
  if (mimeType.includes("mp4") || mimeType.includes("m4a")) return "M4A";
  if (mimeType.includes("wav")) return "WAV";
  if (mimeType.includes("ogg")) return "OGG";
  return "MP3";
}

async function compressCoverArt(bytes: Uint8Array, mime: string): Promise<string> {
  return new Promise((resolve) => {
    const safeBytes = new Uint8Array(bytes);
    const blob = new Blob([safeBytes], { type: mime || "image/jpeg" });
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      try {
        const maxSize = 512;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(DEFAULT_COVER_IMAGE);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(url);
        resolve(DEFAULT_COVER_IMAGE);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(DEFAULT_COVER_IMAGE);
    };

    img.src = url;
  });
}

export async function importAudioFiles(
  files: FileList | File[],
  onProgress?: (current: number, total: number, fileName: string) => void
): Promise<Track[]> {
  const audioFiles = Array.from(files).filter(isSupportedAudioFile);
  const importedTracks: Track[] = [];

  for (let i = 0; i < audioFiles.length; i++) {
    const file = audioFiles[i];
    onProgress?.(i + 1, audioFiles.length, file.name);

    let title = cleanFileTitle(file.name);
    let artist = "Unknown Artist";
    let album = "Local Library";
    let duration = 0;
    let bitrate: number | undefined;
    let sampleRate: number | undefined;
    let coverUrl = DEFAULT_COVER_IMAGE;
    let genre: string | undefined;
    let extractedLyrics: string | undefined;

    try {
      const metadata = await parseBlob(file);
      if (metadata.common.title) title = metadata.common.title;
      if (metadata.common.artist) artist = metadata.common.artist;
      if (metadata.common.album) album = metadata.common.album;
      if (metadata.common.genres?.[0]) genre = metadata.common.genres[0];
      if (metadata.format.duration) duration = Math.round(metadata.format.duration);
      if (metadata.format.bitrate) bitrate = Math.round(metadata.format.bitrate / 1000);
      if (metadata.format.sampleRate) sampleRate = metadata.format.sampleRate;

      const lyricEntry = metadata.common.lyrics?.[0];
      if (lyricEntry?.syncText && lyricEntry.syncText.length > 0) {
        extractedLyrics = lyricEntry.syncText
          .filter((item) => item.text?.trim())
          .map((item) => {
            const sec = typeof item.timestamp === "number" ? item.timestamp / 1000 : 0;
            return `${formatLrcTimestamp(sec)} ${item.text.trim()}`;
          })
          .join("\n");
      } else if (lyricEntry?.text?.trim()) {
        extractedLyrics = lyricEntry.text.trim();
      }

      const pic = metadata.common.picture?.[0];
      if (pic?.data) {
        coverUrl = await compressCoverArt(pic.data, pic.format);
      }
    } catch {
      // Fallback to filename metadata
    }

    const dominantColor = await extractDominantColor(coverUrl);
    const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const record: StoredLocalTrackRecord = {
      id,
      title,
      artist,
      album,
      duration,
      format: getFormatLabel(file.name, file.type),
      bitrate,
      sampleRate,
      coverUrl,
      dominantColor,
      sourceType: "local",
      lyrics: extractedLyrics,
      addedAt: Date.now(),
      genre,
      fileBlob: file,
      fileName: file.name,
      fileSize: file.size,
    };

    await saveLocalTrack(record);
    if (extractedLyrics) {
      await saveLyrics(id, extractedLyrics);
    }

    const { fileBlob: _b, fileName: _fn, fileSize: _fs, ...trackMeta } = record;
    importedTracks.push(trackMeta);

    // Run BPM & Energy analysis asynchronously so UI remains responsive
    void analyzeAudioBlob(file).then(async (analysis) => {
      if (!analysis) return;
      await updateLocalTrackAnalysis(id, {
        bpm: analysis.bpm,
        energy: analysis.energy,
        brightness: analysis.brightness,
      });
    });
  }

  return importedTracks;
}

export async function downloadOnlineTrackToOffline(track: Track): Promise<Track> {
  let fetchUrl = track.streamUrl || "";
  let targetVideoId = track.youtubeId;

  if (!fetchUrl) {
    const { resolveFullTrackStream } = await import("./musicApi");
    const resolved = await resolveFullTrackStream(track);
    if (resolved?.streamUrl) {
      fetchUrl = resolved.streamUrl;
    } else if (resolved?.youtubeId) {
      targetVideoId = resolved.youtubeId;
    }
  }

  if (!fetchUrl && track.sourceType === "youtube" && !targetVideoId) {
    try {
      const searchResp = await fetch(
        `/api/online/search?q=${encodeURIComponent(track.searchQuery || `${track.title} ${track.artist}`)}`
      );
      if (searchResp.ok) {
        const data = (await searchResp.json()) as { tracks?: Track[] };
        targetVideoId = data.tracks?.[0]?.youtubeId;
      }
    } catch {
      // ignore on static hosts
    }
  }

  if (!fetchUrl && track.sourceType === "youtube" && targetVideoId) {
    fetchUrl = `/api/online/yt-stream/${encodeURIComponent(targetVideoId)}`;
  }

  if (!fetchUrl) {
    throw new Error("Lagu ini tidak mendukung unduhan langsung.");
  }

  let resp: Response;
  try {
    resp = await fetch(fetchUrl);
  } catch {
    throw new Error("Stream online ini tidak mengizinkan unduhan langsung; gunakan Impor File untuk musik offline.");
  }
  // If primary YouTube audio stream isn't cached on Piped/Invidious, try one fallback videoId
  if (!resp.ok && track.sourceType === "youtube" && targetVideoId) {
    const fbResp = await fetch(
      `/api/online/youtube-fallback?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(
        track.artist
      )}&exclude=${encodeURIComponent(targetVideoId)}`
    );
    if (fbResp.ok) {
      const fbData = (await fbResp.json()) as { alternatives?: Track[] };
      for (const alt of fbData.alternatives || []) {
        if (!alt.youtubeId) continue;
        const altResp = await fetch(`/api/online/yt-stream/${encodeURIComponent(alt.youtubeId)}`);
        if (altResp.ok) {
          resp = altResp;
          break;
        }
      }
    }
  }

  if (!resp.ok) {
    throw new Error("Audio unduhan offline belum tersedia untuk lagu ini dari server streaming.");
  }

  const blob = await resp.blob();
  if (blob.size < 10240) {
    throw new Error("File audio tidak lengkap atau tidak tersedia untuk diunduh.");
  }

  const dominantColor = await extractDominantColor(track.coverUrl);
  const offlineId = `local_dl_${track.id}`;
  const mime = blob.type || "audio/mpeg";
  const format = mime.includes("mp4") || mime.includes("m4a")
    ? "M4A"
    : mime.includes("webm")
    ? "WEBM"
    : "MP3";

  const record: StoredLocalTrackRecord = {
    ...track,
    id: offlineId,
    sourceType: "local",
    format,
    dominantColor,
    addedAt: Date.now(),
    fileBlob: blob,
    fileName: `${track.title}.${format.toLowerCase()}`,
    fileSize: blob.size,
  };

  await saveLocalTrack(record);

  const { fileBlob: _b, fileName: _fn, fileSize: _fs, ...savedMeta } = record;
  void analyzeAudioBlob(blob).then(async (analysis) => {
    if (!analysis) return;
    await updateLocalTrackAnalysis(offlineId, {
      bpm: analysis.bpm,
      energy: analysis.energy,
      brightness: analysis.brightness,
      duration: savedMeta.duration || Math.round(analysis.duration),
    });
  });

  return savedMeta;
}

