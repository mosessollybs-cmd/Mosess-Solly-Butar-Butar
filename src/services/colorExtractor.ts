const DEFAULT_AMBIENT = "#0F1E24";

export interface AmbientPalette {
  primary: string;
  secondary: string;
  tertiary: string;
}

export const DEFAULT_AMBIENT_PALETTE: AmbientPalette = {
  primary: "#5A1228",
  secondary: "#1F2A4D",
  tertiary: "#3E183C",
};

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Clamps extracted color to a calm, deep nocturnal ambient shade
function calmClampColor(r: number, g: number, b: number): string {
  const maxChannel = Math.max(r, g, b, 1);
  const scale = maxChannel > 155 ? 155 / maxChannel : 1;
  const cr = r * scale * 0.42 + 11 * 0.58;
  const cg = g * scale * 0.45 + 22 * 0.55;
  const cb = b * scale * 0.45 + 28 * 0.55;
  return rgbToHex(cr, cg, cb);
}

// Richer mood-balanced clamp for animated Apple Music lyrics blobs
function vividMoodClamp(r: number, g: number, b: number, boost = 1.15): string {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
  const avg = (r + g + b) / 3;
  // Gently boost saturation so dark album covers still produce atmospheric glow
  const nr = avg + (r - avg) * (1 + (1 - sat) * 0.45) * boost;
  const ng = avg + (g - avg) * (1 + (1 - sat) * 0.45) * boost;
  const nb = avg + (b - avg) * (1 + (1 - sat) * 0.45) * boost;

  const peak = Math.max(nr, ng, nb, 1);
  const targetMax = 168;
  const scale = peak > targetMax ? targetMax / peak : peak < 72 ? 82 / peak : 1;

  return rgbToHex(
    Math.max(18, nr * scale * 0.78 + 16),
    Math.max(14, ng * scale * 0.78 + 12),
    Math.max(22, nb * scale * 0.78 + 20)
  );
}

function deterministicFallbackPalette(seedText: string): AmbientPalette {
  const presets: AmbientPalette[] = [
    { primary: "#6D1B3B", secondary: "#1D3557", tertiary: "#432359" },
    { primary: "#1B4332", secondary: "#12263A", tertiary: "#522546" },
    { primary: "#5F0F40", secondary: "#0F4C5C", tertiary: "#3C1642" },
    { primary: "#7A1F4B", secondary: "#1E3264", tertiary: "#2B193D" },
    { primary: "#0D5C63", secondary: "#4E1B2B", tertiary: "#1E293B" },
  ];
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) | 0;
  }
  return presets[Math.abs(hash) % presets.length];
}

export async function extractDominantColor(imageSrc: string): Promise<string> {
  if (!imageSrc) return DEFAULT_AMBIENT;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = setTimeout(() => resolve(DEFAULT_AMBIENT), 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(DEFAULT_AMBIENT);
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < 18 || lum > 235) continue;
          rSum += r;
          gSum += g;
          bSum += b;
          count++;
        }
        if (count === 0) {
          resolve(DEFAULT_AMBIENT);
          return;
        }
        resolve(calmClampColor(rSum / count, gSum / count, bSum / count));
      } catch {
        resolve(DEFAULT_AMBIENT);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(DEFAULT_AMBIENT);
    };

    img.src = imageSrc;
  });
}

/**
 * Extracts a 3-color harmonious nocturnal palette from album artwork
 * for Apple Music-style slow-drifting ambient lyrics backdrops.
 */
export async function extractAmbientPalette(
  imageSrc: string,
  fallbackSeed = ""
): Promise<AmbientPalette> {
  const fallback = deterministicFallbackPalette(fallbackSeed || imageSrc || "spitifi");
  if (!imageSrc) return fallback;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = setTimeout(() => resolve(fallback), 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Sample 3 spatial zones (top-left, center-right, bottom) for natural color separation
        const zones = [
          { r: 0, g: 0, b: 0, n: 0 },
          { r: 0, g: 0, b: 0, n: 0 },
          { r: 0, g: 0, b: 0, n: 0 },
        ];

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (a < 128) continue;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lum < 14 || lum > 240) continue;

            const zIdx = y < 9 ? 0 : x >= 12 ? 1 : 2;
            zones[zIdx].r += r;
            zones[zIdx].g += g;
            zones[zIdx].b += b;
            zones[zIdx].n++;
          }
        }

        const totalSamples = zones[0].n + zones[1].n + zones[2].n;
        if (totalSamples < 8) {
          resolve(fallback);
          return;
        }

        const z0 = zones[0].n > 0 ? zones[0] : zones[1].n > 0 ? zones[1] : zones[2];
        const z1 = zones[1].n > 0 ? zones[1] : z0;
        const z2 = zones[2].n > 0 ? zones[2] : z0;

        resolve({
          primary: vividMoodClamp(z0.r / z0.n, z0.g / z0.n, z0.b / z0.n, 1.22),
          secondary: vividMoodClamp(z1.r / z1.n, z1.g / z1.n, z1.b / z1.n, 1.05),
          tertiary: vividMoodClamp(z2.r / z2.n, z2.g / z2.n, z2.b / z2.n, 0.95),
        });
      } catch {
        resolve(fallback);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(fallback);
    };

    img.src = imageSrc;
  });
}
