import type { Track } from "../types/music";

export interface ArtistProfileSeed {
  name: string;
  aliases?: string[];
  verified: boolean;
  monthlyListeners: string;
  accentColor: string;
  genreLabel: string;
  bio?: string;
  popularPlayCounts?: Record<string, string>;
}

const FOLLOWED_ARTISTS_KEY = "spitifi_followed_artists_v1";

const COMPOUND_BAND_NAMES = new Set([
  "andra & the backbone",
  "sheila on 7",
  "efek rumah kaca",
  "cigarettes after sex",
  "men i trust",
  "silk sonic",
  "fred again..",
  "fred again",
  "florence + the machine",
  "of monsters and men",
]);

/**
 * Splits multi-artist collaboration strings (e.g. "Kendrick Lamar & SZA",
 * "Drake, Wizkid & Kyla") into clickable individual artist names while preserving
 * band names that legitimately contain "&" (e.g. "Andra & The Backbone").
 */
export function splitArtistCredits(rawArtist: string): string[] {
  const clean = (rawArtist || "").trim();
  if (!clean) return ["Unknown Artist"];
  if (COMPOUND_BAND_NAMES.has(clean.toLowerCase())) {
    return [clean];
  }

  const parts = clean
    .split(/\s*(?:,|&|feat\.?|ft\.?|with|\bx\b)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);

  // Re-join accidental split of a known compound band name
  if (parts.length === 0) return [clean];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const k = p.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(p);
    }
  }
  return unique;
}

export function normalizeArtistKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export const ARTIST_PROFILE_DIRECTORY: ArtistProfileSeed[] = [
  {
    name: "sombr",
    verified: true,
    monthlyListeners: "55.2M monthly listeners",
    accentColor: "#6B2D3E",
    genreLabel: "Indie Pop · Alternative Rock",
    popularPlayCounts: {
      backtofriends: "2,422,732,636",
      undressed: "842,190,412",
      "12to12": "619,482,115",
      weneverdated: "312,844,901",
    },
  },
  {
    name: "GERXMVP",
    aliases: ["ANGEL GERXMVP"],
    verified: true,
    monthlyListeners: "18.6M monthly listeners",
    accentColor: "#5A1228",
    genreLabel: "Electronic · Phonk · Sigil",
    popularPlayCounts: {
      angel: "684,912,340",
      angelspedup: "492,310,128",
      angelslowed: "375,840,910",
      sigilkrush: "294,118,520",
      vortexx: "218,409,771",
      amnesia: "189,642,005",
    },
  },
  {
    name: "The Weeknd",
    verified: true,
    monthlyListeners: "118.4M monthly listeners",
    accentColor: "#7F1D1D",
    genreLabel: "R&B · Synth-Pop",
    popularPlayCounts: {
      blindinglights: "4,612,840,120",
      starboy: "3,541,920,400",
      saveyourtears: "2,189,450,772",
      timeless: "892,140,633",
    },
  },
  {
    name: "Travis Scott",
    verified: true,
    monthlyListeners: "74.9M monthly listeners",
    accentColor: "#4A2C1D",
    genreLabel: "Hip-Hop · Trap",
    popularPlayCounts: {
      goosebumps: "2,748,190,441",
      fen: "1,412,688,210",
      fein: "1,412,688,210",
    },
  },
  {
    name: "Billie Eilish",
    verified: true,
    monthlyListeners: "102.7M monthly listeners",
    accentColor: "#143D59",
    genreLabel: "Alternative Pop",
    popularPlayCounts: {
      birdsofafeather: "2,190,445,890",
      wildflower: "1,124,730,218",
    },
  },
  {
    name: "Frank Ocean",
    verified: true,
    monthlyListeners: "38.4M monthly listeners",
    accentColor: "#234E52",
    genreLabel: "Alternative R&B",
    popularPlayCounts: {
      pinkwhite: "1,648,390,112",
      nights: "1,412,004,987",
      ivy: "1,298,440,521",
    },
  },
  {
    name: "Arctic Monkeys",
    verified: true,
    monthlyListeners: "52.6M monthly listeners",
    accentColor: "#2D3748",
    genreLabel: "Indie Rock · Alternative",
    popularPlayCounts: {
      doiwannaknow: "2,380,112,940",
      iwannabeyours: "2,690,418,200",
      "505": "1,945,771,320",
    },
  },
  {
    name: "NIKI",
    verified: true,
    monthlyListeners: "21.3M monthly listeners",
    accentColor: "#5B3256",
    genreLabel: "R&B · Indie Pop",
    popularPlayCounts: {
      lowkey: "792,410,334",
      everysummertime: "614,228,900",
      highschoolinjakarta: "389,140,812",
      lalalostyou: "312,090,445",
    },
  },
  {
    name: "A$AP Rocky",
    aliases: ["ASAP Rocky"],
    verified: true,
    monthlyListeners: "41.8M monthly listeners",
    accentColor: "#3B2F2F",
    genreLabel: "Hip-Hop · Psychedelic Rap",
    popularPlayCounts: {
      praisethelorddashine: "1,520,884,119",
      sundress: "942,310,448",
      ld: "684,920,104",
    },
  },
  {
    name: "Mac DeMarco",
    verified: true,
    monthlyListeners: "24.5M monthly listeners",
    accentColor: "#1E3A2F",
    genreLabel: "Indie Pop · Slacker Rock",
    popularPlayCounts: {
      chamberofreflection: "1,084,229,410",
      hearttoheart: "742,188,920",
      mykindofwoman: "618,440,120",
    },
  },
  {
    name: "PHNKRR",
    verified: true,
    monthlyListeners: "6.4M monthly listeners",
    accentColor: "#4A1228",
    genreLabel: "Phonk · Electronic",
    popularPlayCounts: {
      silentknight: "148,920,411",
      velocidad: "112,480,990",
    },
  },
  {
    name: "SZA",
    verified: true,
    monthlyListeners: "82.1M monthly listeners",
    accentColor: "#1E3264",
    genreLabel: "R&B · Soul",
    popularPlayCounts: {
      killbill: "2,240,812,490",
      snooze: "1,688,401,220",
      luther: "980,440,112",
      allthestars: "1,920,334,810",
    },
  },
  {
    name: "Kendrick Lamar",
    verified: true,
    monthlyListeners: "94.5M monthly listeners",
    accentColor: "#3F1D2B",
    genreLabel: "Hip-Hop",
    popularPlayCounts: {
      allthestars: "1,920,334,810",
      luther: "980,440,112",
    },
  },
  {
    name: "Sabrina Carpenter",
    verified: true,
    monthlyListeners: "78.3M monthly listeners",
    accentColor: "#7A1F4B",
    genreLabel: "Pop",
    popularPlayCounts: {
      espresso: "1,940,881,200",
    },
  },
  {
    name: "Bruno Mars",
    verified: true,
    monthlyListeners: "136.2M monthly listeners",
    accentColor: "#6B2737",
    genreLabel: "Pop · Funk · R&B",
    popularPlayCounts: {
      diewithasmile: "2,110,492,884",
      "24kmagic": "1,640,120,330",
      leavethedooropen: "1,488,920,104",
    },
  },
  {
    name: "Tulus",
    verified: true,
    monthlyListeners: "14.8M monthly listeners",
    accentColor: "#283618",
    genreLabel: "Indonesian Pop",
    popularPlayCounts: {
      hatihatidijalan: "584,920,114",
      monokrom: "412,330,900",
      tukarjiwa: "198,440,210",
    },
  },
  {
    name: "Pamungkas",
    verified: true,
    monthlyListeners: "9.6M monthly listeners",
    accentColor: "#3D2B1F",
    genreLabel: "Indonesian Indie Pop",
    popularPlayCounts: {
      tothebone: "642,881,920",
      kenanganmanis: "312,440,102",
    },
  },
  {
    name: "Hindia",
    verified: true,
    monthlyListeners: "11.2M monthly listeners",
    accentColor: "#1F2937",
    genreLabel: "Indonesian Alternative",
    popularPlayCounts: {
      evaluasi: "418,920,114",
      rumahkerumah: "392,140,882",
    },
  },
  {
    name: "Bernadya",
    verified: true,
    monthlyListeners: "16.4M monthly listeners",
    accentColor: "#2C2C34",
    genreLabel: "Indonesian Pop",
    popularPlayCounts: {
      satubulan: "498,210,445",
      untungnyahidupharustetapberjalan: "412,880,190",
    },
  },
  {
    name: "Disclosure",
    verified: true,
    monthlyListeners: "22.4M monthly listeners",
    accentColor: "#0D4F5C",
    genreLabel: "Deep House · Electronic",
    popularPlayCounts: {
      latch: "1,310,492,110",
    },
  },
  {
    name: "Fred again..",
    verified: true,
    monthlyListeners: "20.1M monthly listeners",
    accentColor: "#1B3B4B",
    genreLabel: "House · UK Electronic",
    popularPlayCounts: {
      delilahpullmeoutofthis: "348,920,410",
    },
  },
  {
    name: "Calvin Harris",
    verified: true,
    monthlyListeners: "68.5M monthly listeners",
    accentColor: "#1E3A5F",
    genreLabel: "House · Dance Pop",
    popularPlayCounts: {
      summer: "1,642,910,884",
    },
  },
  {
    name: "Tiësto",
    aliases: ["Tiesto"],
    verified: true,
    monthlyListeners: "44.1M monthly listeners",
    accentColor: "#311B47",
    genreLabel: "Slap House · EDM",
    popularPlayCounts: {
      thebusiness: "1,192,440,332",
    },
  },
  {
    name: "MEDUZA",
    verified: true,
    monthlyListeners: "25.7M monthly listeners",
    accentColor: "#0F3D3E",
    genreLabel: "Deep House",
    popularPlayCounts: {
      pieceofyourheart: "1,084,220,910",
    },
  },
  {
    name: "Kygo",
    verified: true,
    monthlyListeners: "34.2M monthly listeners",
    accentColor: "#0E4D64",
    genreLabel: "Tropical House",
    popularPlayCounts: {
      firestone: "1,148,920,441",
    },
  },
  {
    name: "FISHER",
    verified: true,
    monthlyListeners: "19.8M monthly listeners",
    accentColor: "#5C1E2E",
    genreLabel: "Tech House",
    popularPlayCounts: {
      losingit: "742,110,980",
    },
  },
];

export function resolveArtistSeed(artistName: string): ArtistProfileSeed | undefined {
  const targetKey = normalizeArtistKey(artistName);
  if (!targetKey) return undefined;
  return ARTIST_PROFILE_DIRECTORY.find((entry) => {
    if (normalizeArtistKey(entry.name) === targetKey) return true;
    return entry.aliases?.some((a) => normalizeArtistKey(a) === targetKey);
  });
}

export function formatTrackPlayCount(
  artistName: string,
  trackTitle: string,
  rankIndex: number
): string {
  const seed = resolveArtistSeed(artistName);
  const titleKey = trackTitle.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (seed?.popularPlayCounts?.[titleKey]) {
    return seed.popularPlayCounts[titleKey];
  }
  // Deterministic realistic play count decreasing by rank
  let hash = 0;
  const combo = `${artistName}_${trackTitle}`.toLowerCase();
  for (let i = 0; i < combo.length; i++) {
    hash = (hash * 31 + combo.charCodeAt(i)) | 0;
  }
  const base = seed ? 380_000_000 : 84_000_000;
  const decay = Math.pow(0.76, Math.min(rankIndex, 8));
  const jitter = (Math.abs(hash) % 45_000_000) + 12_000_000;
  const total = Math.max(1_250_000, Math.round(base * decay + jitter));
  return total.toLocaleString("en-US");
}

export function getArtistMonthlyListeners(artistName: string, tracks: Track[]): string {
  const seed = resolveArtistSeed(artistName);
  if (seed) return seed.monthlyListeners;
  let hash = 0;
  const norm = artistName.toLowerCase();
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) | 0;
  }
  const boost = Math.min(18, tracks.length * 1.1);
  const millions = ((Math.abs(hash) % 240) / 10 + 4.2 + boost).toFixed(1);
  return `${millions}M monthly listeners`;
}

export function getArtistAccentColor(artistName: string): string {
  const seed = resolveArtistSeed(artistName);
  if (seed) return seed.accentColor;
  const palette = ["#5A1228", "#1E3264", "#234E52", "#4A2C1D", "#3E183C", "#1F2937"];
  let hash = 0;
  for (let i = 0; i < artistName.length; i++) {
    hash = (hash * 31 + artistName.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

export function getFollowedArtists(): string[] {
  try {
    const raw = localStorage.getItem(FOLLOWED_ARTISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function isArtistFollowed(artistName: string): boolean {
  const key = normalizeArtistKey(artistName);
  if (!key) return false;
  return getFollowedArtists().some((item) => normalizeArtistKey(item) === key);
}

export function toggleFollowArtist(artistName: string): boolean {
  const clean = artistName.trim();
  const key = normalizeArtistKey(clean);
  if (!key) return false;
  const existing = getFollowedArtists();
  const already = existing.some((item) => normalizeArtistKey(item) === key);
  const next = already
    ? existing.filter((item) => normalizeArtistKey(item) !== key)
    : [clean, ...existing];
  try {
    localStorage.setItem(FOLLOWED_ARTISTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return !already;
}
