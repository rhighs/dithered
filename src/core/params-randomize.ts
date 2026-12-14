import { BACKGROUND_DEFAULTS, DEFAULTS, IMAGE_NEUTRAL, PALETTES } from "./params-defaults.ts";
import {
  COLOR_MAPS,
  DITHER_MOTIONS,
  INTERACTIONS,
  type Mode,
  PATTERNS,
  type Params,
} from "./params-schema.ts";
import { defined } from "./safety.ts";

export function rng(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(nextRandom: () => number, list: readonly T[]): T {
  const index = Math.floor(nextRandom() * list.length);
  return defined(list[index], "non-empty list item");
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function hexToRgb(hex: string): [number, number, number] {
  const numeric = Number.parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [((numeric >> 16) & 255) / 255, ((numeric >> 8) & 255) / 255, (numeric & 255) / 255];
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const chroma = saturation * Math.min(lightness, 1 - lightness);

  const channel = (offset: number): string => {
    const k = (offset + hue / 30) % 12;
    const component = lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(component * 255)
      .toString(16)
      .padStart(2, "0");
  };

  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function randomPalette(nextRandom: () => number, count?: number): string[] {
  const length = count ?? 3 + Math.floor(nextRandom() * 5);
  const hue = nextRandom() * 360;
  const drift = pick(nextRandom, [30, 60, 120, 150, 180, -40, -90]);
  const saturation = 0.55 + nextRandom() * 0.4;

  return Array.from({ length }, (_, index) => {
    const position = length === 1 ? 0 : index / (length - 1);
    return hslToHex(
      (hue + drift * position + 360) % 360,
      saturation * (0.75 + 0.25 * Math.sin(position * Math.PI)),
      0.08 + position * 0.82,
    );
  });
}

const RANDOM_AVATAR_CELLS = [16, 24, 32, 32, 48, 48, 64, 64, 96, 128] as const;

const RANDOM_BACKGROUND_CELLS = [72, 96, 120, 160, 180, 240, 320] as const;

const RANDOM_DITHERS = [
  "bayer2",
  "bayer4",
  "bayer4",
  "bayer8",
  "bayer8",
  "ign",
  "halftone",
  "lines",
  "cross",
  "white",
] as const;

export function randomize(seed: number, keep: Partial<Params> = {}, mode: Mode = "avatar"): Params {
  const nextRandom = rng(seed);
  const usePreset = nextRandom() < 0.6;
  const base = mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS;
  const cells =
    mode === "avatar"
      ? pick(nextRandom, RANDOM_AVATAR_CELLS)
      : pick(nextRandom, RANDOM_BACKGROUND_CELLS);

  const rolled: Params = {
    ...base,
    pattern: pick(nextRandom, PATTERNS).id,
    seed: Math.floor(nextRandom() * 1000),
    cells,
    scale: roundTo(0.6 + nextRandom() * 2.6, 0.05),
    warp: roundTo(nextRandom() < 0.5 ? 0 : nextRandom() * 1.2, 0.05),
    rotation: roundTo(nextRandom() < 0.6 ? 0 : nextRandom() * 360 - 180, 1),
    twist: roundTo(nextRandom() < 0.75 ? 0 : nextRandom() * 3 - 1.5, 0.05),
    detail: 1 + Math.floor(nextRandom() * 6),
    phase: roundTo(nextRandom() * Math.PI * 2, 0.01),
    contrast: roundTo(0.9 + nextRandom() * 0.8, 0.05),
    bias: roundTo(nextRandom() * 0.2 - 0.1, 0.01),
    gamma: roundTo(0.8 + nextRandom() * 0.5, 0.05),
    vignette: roundTo(nextRandom() * 0.5, 0.05),
    ditherMode: pick(nextRandom, RANDOM_DITHERS),
    ditherAmount: roundTo(0.6 + nextRandom() * 0.8, 0.05),
    palette: usePreset ? pick(nextRandom, PALETTES).colors : randomPalette(nextRandom),
    shift: 0,
    invert: nextRandom() < 0.15,
    shape: "square",
    speed: mode === "avatar" ? 1 : 0.5,
    ditherMotion: pick(nextRandom, DITHER_MOTIONS).id,
    ditherSpeed: pick(nextRandom, [1, 1, 2, 3]),
    ...(mode === "background"
      ? { interact: pick(nextRandom, INTERACTIONS.slice(1)).id, animate: true }
      : {}),
    ...keep,
  };

  if (keep.pattern === "image") {
    return {
      ...rolled,
      ...IMAGE_NEUTRAL,
      ...keep,
      colorMap: keep.colorMap ?? pick(nextRandom, COLOR_MAPS).id,
    };
  }

  if (rolled.pattern === "image") {
    rolled.pattern = "warp";
  }

  return rolled;
}

type RgbPoint = [number, number, number];

function rgbToHex(color: RgbPoint): string {
  return `#${color.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function squaredDistance(a: RgbPoint, b: RgbPoint): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function rgbLuminance(color: RgbPoint): number {
  return 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
}

export function extractPalette(pixels: Uint8ClampedArray, count: number): string[] {
  const points: RgbPoint[] = [];

  for (let index = 0; index < pixels.length; index += 4) {
    if ((pixels[index + 3] ?? 0) > 127) {
      points.push([pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0]);
    }
  }

  if (points.length === 0) {
    return [];
  }

  const nextRandom = rng(points.length);
  const firstIndex = Math.floor(nextRandom() * points.length);
  const centers: RgbPoint[] = [defined(points[firstIndex], "initial k-means center")];

  while (centers.length < count) {
    const distances = points.map((point) =>
      Math.min(...centers.map((center) => squaredDistance(point, center))),
    );
    const total = distances.reduce((sum, distance) => sum + distance, 0);

    if (total === 0) {
      break;
    }

    let threshold = nextRandom() * total;
    const chosenIndex = distances.findIndex((distance) => {
      threshold -= distance;
      return threshold <= 0;
    });
    const fallbackIndex = chosenIndex < 0 ? points.length - 1 : chosenIndex;
    centers.push(defined(points[fallbackIndex], "weighted k-means center"));
  }

  for (let iteration = 0; iteration < 10; iteration++) {
    const buckets: [number, number, number, number][] = centers.map(() => [0, 0, 0, 0]);

    for (const point of points) {
      let bestIndex = 0;
      let bestDistance = squaredDistance(point, defined(centers[0], "first k-means center"));

      for (let centerIndex = 1; centerIndex < centers.length; centerIndex++) {
        const candidate = defined(centers[centerIndex], "candidate k-means center");
        const distance = squaredDistance(point, candidate);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = centerIndex;
        }
      }

      const bucket = defined(buckets[bestIndex], "k-means bucket");
      bucket[0] += point[0];
      bucket[1] += point[1];
      bucket[2] += point[2];
      bucket[3] += 1;
    }

    for (let centerIndex = 0; centerIndex < buckets.length; centerIndex++) {
      const bucket = defined(buckets[centerIndex], "k-means bucket update");
      if (bucket[3] > 0) {
        centers[centerIndex] = [
          bucket[0] / bucket[3],
          bucket[1] / bucket[3],
          bucket[2] / bucket[3],
        ];
      }
    }
  }

  const ordered = centers.sort((a, b) => rgbLuminance(a) - rgbLuminance(b)).map(rgbToHex);
  return [...new Set(ordered)];
}
