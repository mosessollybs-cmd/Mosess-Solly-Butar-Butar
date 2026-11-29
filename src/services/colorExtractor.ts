const DEFAULT_AMBIENT = "#0F1E24";

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Clamps extracted color to a calm, deep nocturnal ambient shade
function calmClampColor(r: number, g: number, b: number): string {
  // Mix 68% deep slate (#0B0F14) + 32% sampled hue, keeping luminance calm
  const maxChannel = Math.max(r, g, b, 1);
  const scale = maxChannel > 155 ? 155 / maxChannel : 1;
  const cr = r * scale * 0.42 + 11 * 0.58;
  const cg = g * scale * 0.45 + 22 * 0.55;
  const cb = b * scale * 0.45 + 28 * 0.55;
  return rgbToHex(cr, cg, cb);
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
