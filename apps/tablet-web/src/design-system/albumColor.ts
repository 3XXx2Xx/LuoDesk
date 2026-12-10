import type { DynamicPalette } from "./tokens";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mixRgb(a: Rgb, b: Rgb, ratio: number): Rgb {
  const t = clamp(ratio, 0, 1);
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function saturation(rgb: Rgb): number {
  const max = Math.max(rgb.r, rgb.g, rgb.b) / 255;
  const min = Math.min(rgb.r, rgb.g, rgb.b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

function luminance(rgb: Rgb): number {
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

/**
 * Extract dominant & accent colors from raw RGBA pixels via quantized color buckets.
 * Pure function suitable for unit testing and real HTMLCanvasElement sampling.
 */
export function buildPaletteFromPixels(pixels: Uint8ClampedArray): DynamicPalette {
  const buckets = new Map<number, { r: number; g: number; b: number; weight: number }>();

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    const a = pixels[i + 3] ?? 255;
    if (a < 140) continue;

    const lum = luminance({ r, g, b });
    if (lum < 0.05 || lum > 0.96) continue;

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const sat = saturation({ r, g, b });
    const weight = 0.35 + sat * 1.65;

    const existing = buckets.get(key);
    if (existing) {
      existing.r += r * weight;
      existing.g += g * weight;
      existing.b += b * weight;
      existing.weight += weight;
    } else {
      buckets.set(key, { r: r * weight, g: g * weight, b: b * weight, weight });
    }
  }

  const ranked = Array.from(buckets.values())
    .sort((a, b) => b.weight - a.weight)
    .map((entry) => ({
      r: entry.r / entry.weight,
      g: entry.g / entry.weight,
      b: entry.b / entry.weight,
    }));

  const primary = ranked[0] ?? { r: 88, g: 180, b: 232 };
  const secondary =
    ranked.find((c) => {
      const dist = Math.hypot(c.r - primary.r, c.g - primary.g, c.b - primary.b);
      return dist > 55;
    }) ?? mixRgb(primary, { r: 122, g: 204, b: 192 }, 0.45);

  const tertiary = mixRgb(primary, { r: 230, g: 245, b: 255 }, 0.35);
  const bgDeep = mixRgb(primary, { r: 6, g: 11, b: 18 }, 0.86);
  const bgMid = mixRgb(secondary, { r: 12, g: 22, b: 34 }, 0.72);
  const accent = mixRgb(primary, { r: 255, g: 255, b: 255 }, luminance(primary) < 0.42 ? 0.28 : 0.08);
  const accentText = mixRgb(accent, { r: 255, g: 255, b: 255 }, 0.62);

  return {
    bgDeep: rgbToHex(bgDeep),
    bgMid: rgbToHex(bgMid),
    orbPrimary: rgbToHex(primary),
    orbSecondary: rgbToHex(secondary),
    orbTertiary: rgbToHex(tertiary),
    accent: rgbToHex(accent),
    accentSoft: `rgba(${Math.round(accent.r)}, ${Math.round(accent.g)}, ${Math.round(accent.b)}, 0.24)`,
    accentText: rgbToHex(accentText),
    isLight: false,
  };
}

/**
 * Sample an album cover URL on an offscreen 32x32 canvas to derive an adaptive palette.
 */
export async function extractAlbumPalette(imageUrl: string): Promise<DynamicPalette | null> {
  if (typeof document === "undefined" || !imageUrl) {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const imageData = ctx.getImageData(0, 0, size, size);
        resolve(buildPaletteFromPixels(imageData.data));
      } catch {
        // Cross-origin tainted canvas gracefully degrades to theme fallback
        resolve(null);
      }
    };

    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
