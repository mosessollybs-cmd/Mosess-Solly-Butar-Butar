import type { EQPresetName, Track } from "../types/music";

export interface AudioAnalysisResult {
  bpm: number;
  energy: number; // 0..1
  brightness: number; // 0..1
  duration: number;
}

/**
 * Local Offline Web Audio API BPM & Energy Detector.
 * Decodes up to the first 40s of an audio blob and analyzes onset energy + autocorrelation tempo.
 */
export async function analyzeAudioBlob(blob: Blob): Promise<AudioAnalysisResult | null> {
  let ctx: AudioContext | null = null;
  try {
    const arrayBuf = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));

    const duration = audioBuffer.duration;
    const sampleRate = audioBuffer.sampleRate;
    const channelData = audioBuffer.getChannelData(0);

    // Analyze window: skip first 5s intro if song is long, take up to 35s
    const startSample = duration > 45 ? Math.floor(5 * sampleRate) : 0;
    const maxSamples = Math.min(channelData.length - startSample, Math.floor(35 * sampleRate));
    if (maxSamples < sampleRate * 4) {
      return { bpm: 100, energy: 0.5, brightness: 0.5, duration };
    }

    // 1. RMS Energy & Brightness (Zero-Crossing Rate)
    let sumSq = 0;
    let zeroCrossings = 0;
    let prevSample = channelData[startSample];

    for (let i = 0; i < maxSamples; i++) {
      const s = channelData[startSample + i];
      sumSq += s * s;
      if ((s >= 0 && prevSample < 0) || (s < 0 && prevSample >= 0)) {
        zeroCrossings++;
      }
      prevSample = s;
    }

    const rms = Math.sqrt(sumSq / maxSamples);
    const energy = Math.min(1, Math.max(0.05, rms * 3.1));
    const zcrRate = zeroCrossings / maxSamples;
    const brightness = Math.min(1, Math.max(0.05, zcrRate * 7.5));

    // 2. Energy Envelope for BPM detection (~100 Hz envelope frames)
    const hopSize = Math.floor(sampleRate / 100);
    const numFrames = Math.floor(maxSamples / hopSize);
    const envelope = new Float32Array(numFrames);

    for (let f = 0; f < numFrames; f++) {
      let frameSum = 0;
      const offset = startSample + f * hopSize;
      for (let j = 0; j < hopSize; j++) {
        const v = channelData[offset + j];
        frameSum += v * v;
      }
      envelope[f] = Math.sqrt(frameSum / hopSize);
    }

    // Onset novelty function (positive half-wave rectified difference)
    const novelty = new Float32Array(numFrames);
    for (let f = 1; f < numFrames; f++) {
      const diff = envelope[f] - envelope[f - 1];
      novelty[f] = diff > 0 ? diff : 0;
    }

    // Autocorrelation over musical BPM range (64..176 BPM -> lag in 100Hz frames)
    const minBpm = 64;
    const maxBpm = 176;
    const minLag = Math.floor((60 * 100) / maxBpm);
    const maxLag = Math.floor((60 * 100) / minBpm);

    let bestLag = Math.floor((60 * 100) / 110);
    let bestScore = -1;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      const limit = numFrames - lag;
      for (let i = 0; i < limit; i++) {
        corr += novelty[i] * novelty[i + lag];
      }
      if (corr > bestScore) {
        bestScore = corr;
        bestLag = lag;
      }
    }

    let bpm = Math.round((60 * 100) / bestLag);
    // Normalize half/double time bias gently
    if (bpm < 72 && energy > 0.6) bpm *= 2;
    if (bpm > 165 && energy < 0.4) bpm = Math.round(bpm / 2);

    return {
      bpm: Math.max(60, Math.min(185, bpm)),
      energy: Number(energy.toFixed(2)),
      brightness: Number(brightness.toFixed(2)),
      duration,
    };
  } catch {
    return null;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

export interface OfflineMoodProfile {
  moodLabel: string;
  reply: string;
  targetBpmMin: number;
  targetBpmMax: number;
  targetEnergy: "low" | "medium" | "high";
  eqSuggestion: EQPresetName;
  matchedTracks: Track[];
}

export function runOfflineMoodDJ(query: string, localTracks: Track[]): OfflineMoodProfile {
  const q = query.toLowerCase();

  let moodLabel = "Santai & Seimbang";
  let targetBpmMin = 80;
  let targetBpmMax = 115;
  let targetEnergy: "low" | "medium" | "high" = "medium";
  let eqSuggestion: EQPresetName = "Flat";
  let reply =
    "Mode Offline aktif. Mesin Audio Analyzer lokal sudah memindai BPM & energi lagu di perangkatmu untuk meracik antrean yang pas.";

  if (/(tidur|sleep|begadang|malam|night|adem|tenang|pulang|hujan|calm|chill|santuy|santai|galau|sedih)/.test(q)) {
    moodLabel = "Adem & Malam Tenang";
    targetBpmMin = 60;
    targetBpmMax = 98;
    targetEnergy = "low";
    eqSuggestion = "R&B / Hip-Hop";
    reply =
      "Siap bre, ini racikan lagu bertempo pelan dan energi adem dari koleksi lokalmu—cocok buat santai pulang kerja atau teman begadang malam.";
  } else if (/(lari|olahraga|gym|workout|lari|run|nge-?beat|semangat|party|hype|upbeat|energ)/.test(q)) {
    moodLabel = "Nge-Beat & Energi";
    targetBpmMin = 116;
    targetBpmMax = 180;
    targetEnergy = "high";
    eqSuggestion = "Deep Bass";
    reply =
      "Gas! Audio Analyzer lokal memilih track dengan BPM tinggi dan hentakan energi kuat plus saran EQ Deep Bass buat nemenin gerakmu.";
  } else if (/(fokus|kerja|ngoding|belajar|study|work|deep|reading|baca)/.test(q)) {
    moodLabel = "Fokus Kerja";
    targetBpmMin = 84;
    targetBpmMax = 116;
    targetEnergy = "medium";
    eqSuggestion = "Vocal Clear";
    reply =
      "Fokus maksimal—lagu-lagu dengan ritme stabil dan karakter vokal/instrumen bersih dari penyimpanan lokal sudah disusun ke antrean.";
  } else if (/(mood|balikin|happy|cerah|senang|senyum|morning|pagi|viral|hits)/.test(q)) {
    moodLabel = "Balikin Mood";
    targetBpmMin = 102;
    targetBpmMax = 136;
    targetEnergy = "medium";
    eqSuggestion = "Flat";
    reply =
      "Waktunya balikin mood! Ini pilihan track dengan groove cerah dan ritme pas yang langsung ditemukan dari pustaka lokalmu.";
  }

  const scored = localTracks
    .map((track) => {
      const bpm = track.bpm || 100;
      const energy = track.energy ?? 0.5;
      let score = 0;

      if (bpm >= targetBpmMin && bpm <= targetBpmMax) {
        score += 40;
      } else {
        const dist = bpm < targetBpmMin ? targetBpmMin - bpm : bpm - targetBpmMax;
        score += Math.max(0, 35 - dist);
      }

      const desiredEnergyVal = targetEnergy === "low" ? 0.3 : targetEnergy === "high" ? 0.8 : 0.55;
      score += (1 - Math.abs(energy - desiredEnergyVal)) * 40;

      // Boost if title/artist matches any word in query
      const words = q.split(/\s+/).filter((w) => w.length > 2);
      for (const w of words) {
        if (
          track.title.toLowerCase().includes(w) ||
          track.artist.toLowerCase().includes(w) ||
          track.album.toLowerCase().includes(w)
        ) {
          score += 25;
        }
      }
      return { track, score };
    })
    .sort((a, b) => b.score - a.score);

  const matchedTracks = scored.slice(0, 12).map((s) => s.track);
  if (localTracks.length === 0) {
    reply =
      "Pustaka lokalmu masih kosong. Tambahkan file atau folder musik (.mp3, .flac, .m4a, .wav) dulu agar AI Mood DJ offline bisa menganalisis BPM dan memutarnya tanpa internet.";
  }

  return {
    moodLabel,
    reply,
    targetBpmMin,
    targetBpmMax,
    targetEnergy,
    eqSuggestion,
    matchedTracks,
  };
}
