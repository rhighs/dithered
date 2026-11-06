/* Everything an avatar is made of. A `Params` value is the whole recipe: the
   URL hash carries it, the renderer reads it, and randomize writes it. */

export const PATTERNS = [
  { id: "linear", label: "Linear" },
  { id: "radial", label: "Radial" },
  { id: "conic", label: "Conic" },
  { id: "noise", label: "Noise" },
  { id: "warp", label: "Domain warp" },
  { id: "cells", label: "Cells" },
  { id: "cracks", label: "Cracks" },
  { id: "waves", label: "Waves" },
  { id: "plasma", label: "Plasma" },
  { id: "rings", label: "Rings" },
  { id: "spiral", label: "Spiral" },
  { id: "truchet", label: "Truchet" },
  { id: "blobs", label: "Metaballs" },
  { id: "marble", label: "Marble" },
  { id: "orb", label: "Orb" },
  { id: "diamond", label: "Diamond" },
  { id: "ridges", label: "Ridges" },
  { id: "aurora", label: "Aurora" },
  { id: "kaleido", label: "Kaleidoscope" },
  { id: "checker", label: "Checker" },
  // From here on, new patterns are appended, so the shader's indices stay put.
  { id: "image", label: "Image" },
  { id: "folds", label: "Folds" },
  { id: "galaxy", label: "Galaxy" },
  { id: "horizon", label: "Horizon" },
] as const;

export const FITS = [
  { id: "cover", label: "Cover" },
  { id: "contain", label: "Contain" },
] as const;

export const MIRRORS = [
  { id: "none", label: "None" },
  { id: "x", label: "Left–right" },
  { id: "y", label: "Top–bottom" },
  { id: "xy", label: "Both" },
] as const;

export const CELL_STYLES = [
  { id: "square", label: "Square" },
  { id: "round", label: "Dot" },
  { id: "diamond", label: "Diamond" },
  { id: "ascii", label: "ASCII" },
] as const;

/** What the pointer does to sampled art and logos. Cells, gaps and frame masks stay fixed. */
export const INTERACTIONS = [
  { id: "none", label: "None" },
  { id: "lens", label: "Lens" },
  { id: "push", label: "Push" },
  { id: "swirl", label: "Swirl" },
  { id: "spotlight", label: "Spotlight" },
  { id: "ripple", label: "Ripple" },
] as const;

/** How the dither itself moves while animating. Every mode completes whole cycles per loop, so clips still loop. */
export const DITHER_MOTIONS = [
  { id: "locked", label: "Locked", hint: "Pinned to the screen; the pattern moves through it" },
  { id: "flow", label: "Flow", hint: "The dither grid drifts diagonally" },
  { id: "shimmer", label: "Shimmer", hint: "Each pixel's threshold cycles in place" },
  { id: "sparkle", label: "Sparkle", hint: "The dither grid jumps to a new offset in steps" },
] as const;

/** What moves the animation: the clock, or the page's scroll position. */
export const DRIVES = [
  { id: "time", label: "Time" },
  { id: "scroll", label: "Scroll" },
] as const;

export const COLOR_MAPS = [
  { id: "nearest", label: "Nearest colour" },
  { id: "ramp", label: "Luminance ramp" },
] as const;

export const DITHERS = [
  { id: "none", label: "None" },
  { id: "bayer2", label: "Bayer 2×2" },
  { id: "bayer4", label: "Bayer 4×4" },
  { id: "bayer8", label: "Bayer 8×8" },
  { id: "bayer16", label: "Bayer 16×16" },
  { id: "ign", label: "Interleaved gradient" },
  { id: "white", label: "White noise" },
  { id: "halftone", label: "Halftone" },
  { id: "lines", label: "Lines" },
  { id: "cross", label: "Crosshatch" },
] as const;

export const SHAPES = [
  { id: "square", label: "Square" },
  { id: "circle", label: "Circle" },
  { id: "squircle", label: "Squircle" },
  { id: "hexagon", label: "Hexagon" },
  { id: "diamond", label: "Diamond" },
] as const;

export type PatternId = (typeof PATTERNS)[number]["id"];
export type DitherId = (typeof DITHERS)[number]["id"];
export type ShapeId = (typeof SHAPES)[number]["id"];
export type FitId = (typeof FITS)[number]["id"];
export type ColorMapId = (typeof COLOR_MAPS)[number]["id"];
export type MirrorId = (typeof MIRRORS)[number]["id"];
export type CellStyleId = (typeof CELL_STYLES)[number]["id"];
export type InteractionId = (typeof INTERACTIONS)[number]["id"];
export type DriveId = (typeof DRIVES)[number]["id"];
export type DitherMotionId = (typeof DITHER_MOTIONS)[number]["id"];

export type Params = {
  pattern: PatternId;
  seed: number;
  cells: number;
  scale: number;
  warp: number;
  rotation: number;
  twist: number;
  detail: number;
  phase: number;
  contrast: number;
  bias: number;
  gamma: number;
  vignette: number;
  ditherMode: DitherId;
  ditherAmount: number;
  palette: string[];
  shift: number;
  invert: boolean;
  shape: ShapeId;
  background: string;
  transparent: boolean;
  animate: boolean;
  speed: number;
  /** How a dropped image sits in the frame. */
  fit: FitId;
  /** Image only: snap each pixel to the closest palette colour, or map its brightness along the palette. */
  colorMap: ColorMapId;
  /** Advanced: where the pattern is centred, in frame units (short side = 2). */
  centerX: number;
  centerY: number;
  /** Advanced: squash or stretch the pattern; negative widens, positive heightens. */
  stretch: number;
  mirror: MirrorId;
  /** Advanced: per-pixel noise added before the palette snap. */
  grain: number;
  cellStyle: CellStyleId;
  /** Space between pixels, as a share of the cell, painted in `background`. */
  cellGap: number;
  interact: InteractionId;
  interactRadius: number;
  interactStrength: number;
  /** How lazily the effect follows the pointer: 0 sticks to it, near 1 trails far behind. */
  interactEase: number;
  drive: DriveId;
  ditherMotion: DitherMotionId;
  /** Dither cycles per animation loop. */
  ditherSpeed: number;
  /** Hold each frame for 1/steps of a loop, for a choppy sprite feel; 0 is smooth. */
  steps: number;
  /** A dropped logo, dithered into the pattern: shown or not (the logo itself lives with the app, like the image). */
  logo: boolean;
  /** The logo's longer side, as a share of the frame's short side. */
  logoSize: number;
  /** Where the logo lands on the palette ramp: 0 the darkest colour, 1 the lightest. */
  logoTone: number;
  /** How solid the logo is: below 1 the pattern shows through it, dithered. */
  logoMix: number;
  /** How wide a ring of the opposite tone runs round the logo, so it reads on a busy pattern; 0 is none. */
  logoHalo: number;
  /** Keep the logo's own light and dark (its detail) instead of one flat tone. */
  logoColors: boolean;
  /** Where the logo sits, in frame units (short side = 2). */
  logoX: number;
  logoY: number;
};

/** The logo settings, kept as they are when a design is randomized. */
export const LOGO_KEYS = ["logo", "logoSize", "logoTone", "logoMix", "logoHalo", "logoColors", "logoX", "logoY"] as const;

export const PALETTES: { name: string; colors: string[] }[] = [
  { name: "Midnight", colors: ["#071a22", "#0c1885", "#840ded", "#f271de", "#f7d4dc"] },
  { name: "Pitch", colors: ["#000000", "#ffffff"] },
  { name: "Sunset", colors: ["#1a0b2e", "#5b1e5f", "#b5306b", "#f2665a", "#ffb35c", "#ffe9a8"] },
  { name: "Vapor", colors: ["#120458", "#7a04eb", "#ff00a0", "#fe75fe", "#00d4ff", "#e0fffd"] },
  { name: "Lagoon", colors: ["#03142b", "#0b3c5d", "#11698e", "#19a7ce", "#7fe7dc", "#f6f7d7"] },
  { name: "Moss", colors: ["#0f1a0d", "#22371b", "#3f6a2b", "#7ea84a", "#c9dd7a", "#f4f1c9"] },
  { name: "Candy", colors: ["#ff5fa2", "#ffa3c7", "#ffd6e5", "#a0e7e5", "#5ec9e0", "#3a5bd9"] },
  { name: "Handheld", colors: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"] },
  { name: "Ember", colors: ["#0b0507", "#3d0c11", "#8a1c14", "#d9480f", "#fa9a2a", "#ffe066"] },
  { name: "Glacier", colors: ["#0b132b", "#1c2541", "#3a506b", "#5bc0be", "#b8f3ff", "#ffffff"] },
  { name: "Neon", colors: ["#0d0221", "#261447", "#2de2e6", "#f6019d", "#ff6c11", "#f9c80e"] },
  { name: "Pastel", colors: ["#f8b4c4", "#fcd5ce", "#fae1a0", "#c5e8b7", "#a8d8f0", "#c3b1e1"] },
  { name: "Ink", colors: ["#0e0e10", "#3a3a40", "#8c8c94", "#e8e8ea"] },
  { name: "Sepia", colors: ["#2b1d14", "#5c4033", "#8b6b4a", "#c9a27e", "#efdcc0"] },
  { name: "Citrus", colors: ["#1b4332", "#2d6a4f", "#95d5b2", "#ffd60a", "#ff9f1c", "#ff595e"] },
  { name: "Berry", colors: ["#1d0b2e", "#4a1259", "#8f2d56", "#d81159", "#ff8fab", "#ffd1dc"] },
  { name: "Primary", colors: ["#111111", "#e63946", "#f1c40f", "#1d4ed8", "#f5f5f5"] },
  { name: "Lichen", colors: ["#2a2d34", "#009ddc", "#f26430", "#6761a8", "#009b72", "#eee5e9"] },
];

export const DEFAULTS: Params = {
  pattern: "warp",
  seed: 42,
  cells: 48,
  scale: 1.6,
  warp: 0.2,
  rotation: 0,
  twist: 0,
  detail: 4,
  phase: 0,
  contrast: 1.2,
  bias: 0,
  gamma: 1,
  vignette: 0.2,
  ditherMode: "bayer4",
  ditherAmount: 1,
  palette: PALETTES[0]?.colors ?? ["#000000", "#ffffff"],
  shift: 0,
  invert: false,
  shape: "square",
  background: "#0d0d0f",
  transparent: false,
  animate: false,
  speed: 1,
  fit: "cover",
  colorMap: "nearest",
  centerX: 0,
  centerY: 0,
  stretch: 0,
  mirror: "none",
  grain: 0,
  cellStyle: "square",
  cellGap: 0,
  interact: "none",
  interactRadius: 0.6,
  interactStrength: 1,
  interactEase: 0.85,
  drive: "time",
  ditherMotion: "locked",
  ditherSpeed: 1,
  steps: 0,
  logo: false,
  logoSize: 0.55,
  logoTone: 1,
  logoMix: 1,
  logoHalo: 0.5,
  logoColors: false,
  logoX: 0,
  logoY: 0,
};

/** Mulberry32: a tiny seeded generator, so "randomize" can be replayed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, list: readonly T[]): T {
  return list[Math.floor(r() * list.length)] as T;
}

const round = (n: number, step: number): number => Math.round(n / step) * step;

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): string => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** A generated palette: a dark-to-light ramp whose hue drifts by a harmony. */
export function randomPalette(r: () => number, count?: number): string[] {
  const n = count ?? 3 + Math.floor(r() * 5);
  const hue = r() * 360;
  const drift = pick(r, [30, 60, 120, 150, 180, -40, -90]);
  const sat = 0.55 + r() * 0.4;
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : i / (n - 1);
    return hslToHex((hue + drift * t + 360) % 360, sat * (0.75 + 0.25 * Math.sin(t * Math.PI)), 0.08 + t * 0.82);
  });
}

/** A whole new avatar from one seed. Every parameter is drawn from a range that looks good on its own. */
export function randomize(seed: number, keep: Partial<Params> = {}, mode: "avatar" | "background" = "avatar"): Params {
  const r = rng(seed);
  const usePreset = r() < 0.6;
  const rolled: Params = {
    ...(mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS),
    pattern: pick(r, PATTERNS).id,
    seed: Math.floor(r() * 1000),
    cells: mode === "avatar" ? pick(r, [16, 24, 32, 32, 48, 48, 64, 64, 96, 128]) : pick(r, [72, 96, 120, 160, 180, 240, 320]),
    scale: round(0.6 + r() * 2.6, 0.05),
    warp: round(r() < 0.5 ? 0 : r() * 1.2, 0.05),
    rotation: round(r() < 0.6 ? 0 : r() * 360 - 180, 1),
    twist: round(r() < 0.75 ? 0 : r() * 3 - 1.5, 0.05),
    detail: 1 + Math.floor(r() * 6),
    phase: round(r() * Math.PI * 2, 0.01),
    contrast: round(0.9 + r() * 0.8, 0.05),
    bias: round(r() * 0.2 - 0.1, 0.01),
    gamma: round(0.8 + r() * 0.5, 0.05),
    vignette: round(r() * 0.5, 0.05),
    ditherMode: pick(r, ["bayer2", "bayer4", "bayer4", "bayer8", "bayer8", "ign", "halftone", "lines", "cross", "white"] as const),
    ditherAmount: round(0.6 + r() * 0.8, 0.05),
    palette: usePreset ? pick(r, PALETTES).colors : randomPalette(r),
    shift: 0,
    invert: r() < 0.15,
    shape: "square",
    speed: mode === "avatar" ? 1 : 0.5,
    ditherMotion: pick(r, DITHER_MOTIONS).id,
    ditherSpeed: pick(r, [1, 1, 2, 3]),
    ...(mode === "background" ? { interact: pick(r, INTERACTIONS.slice(1)).id, animate: true } : {}),
    ...keep,
  };
  // A random pattern never lands on the image; a kept image stays undistorted.
  if (keep.pattern === "image") return { ...rolled, ...IMAGE_NEUTRAL, ...keep, colorMap: keep.colorMap ?? pick(r, COLOR_MAPS).id };
  if (rolled.pattern === "image") rolled.pattern = "warp";
  return rolled;
}

/** Geometry that shows a dropped image as it is: no zoom, warp, swirl or vignette. */
export const IMAGE_NEUTRAL: Partial<Params> = {
  pattern: "image",
  scale: 1,
  warp: 0,
  twist: 0,
  rotation: 0,
  vignette: 0,
  contrast: 1,
  bias: 0,
  gamma: 1,
};

/* Background formats: the canvas sizes people actually ship backgrounds at. */

export const FORMATS = [
  { id: "desktop-hd", group: "Desktop", label: "Full HD", width: 1920, height: 1080 },
  { id: "desktop-qhd", group: "Desktop", label: "QHD", width: 2560, height: 1440 },
  { id: "desktop-4k", group: "Desktop", label: "4K", width: 3840, height: 2160 },
  { id: "macbook", group: "Desktop", label: "MacBook 16:10", width: 2880, height: 1800 },
  { id: "ultrawide", group: "Desktop", label: "Ultrawide 21:9", width: 3440, height: 1440 },
  { id: "iphone", group: "Mobile", label: "iPhone", width: 1179, height: 2556 },
  { id: "android", group: "Mobile", label: "Android", width: 1080, height: 2400 },
  { id: "tablet", group: "Mobile", label: "iPad", width: 2048, height: 2732 },
  { id: "reel", group: "Social", label: "Reel / Story / TikTok", width: 1080, height: 1920 },
  { id: "post-square", group: "Social", label: "Post 1:1", width: 1080, height: 1080 },
  { id: "post-portrait", group: "Social", label: "Post 4:5", width: 1080, height: 1350 },
  { id: "youtube", group: "Social", label: "YouTube 16:9", width: 1920, height: 1080 },
  { id: "x-header", group: "Social", label: "X header", width: 1500, height: 500 },
  { id: "linkedin", group: "Social", label: "LinkedIn banner", width: 1584, height: 396 },
  { id: "hero", group: "Web", label: "Hero 12:5", width: 2400, height: 1000 },
  { id: "og", group: "Web", label: "Open Graph", width: 1200, height: 630 },
  { id: "section", group: "Web", label: "Section 3:1", width: 2400, height: 800 },
  { id: "custom", group: "Custom", label: "Custom", width: 1600, height: 900 },
] as const;

export type FormatId = (typeof FORMATS)[number]["id"];

export type Format = { id: FormatId; width: number; height: number };

export type Mode = "avatar" | "background";

/** The whole app state worth keeping: one recipe per tab, plus the background's size. */
export type Design = {
  mode: Mode;
  avatar: Params;
  background: Params;
  format: Format;
};

export const BACKGROUND_DEFAULTS: Params = {
  ...DEFAULTS,
  pattern: "aurora",
  cells: 180,
  scale: 1.1,
  warp: 0.35,
  vignette: 0.1,
  ditherMode: "bayer8",
  palette: PALETTES[1]?.colors ?? DEFAULTS.palette,
  speed: 0.5,
  animate: true,
  interact: "lens",
  background: "#050507",
  ditherMotion: "flow",
  ditherSpeed: 1,
};

export const DEFAULT_DESIGN: Design = {
  mode: "avatar",
  avatar: DEFAULTS,
  background: BACKGROUND_DEFAULTS,
  format: { id: "desktop-hd", width: 1920, height: 1080 },
};

export function formatOf(id: FormatId, custom?: { width: number; height: number }): Format {
  const f = FORMATS.find((x) => x.id === id) ?? FORMATS[0];
  const side = (n: number): number => Math.round(Math.min(4096, Math.max(16, n)));
  if (id === "custom" && custom) return { id, width: side(custom.width), height: side(custom.height) };
  return { id: f.id, width: f.width, height: f.height };
}

/** Clamp and fill a partial recipe, so anything an agent or a link sends renders. */
export function sanitize(raw: Partial<Params>, base: Params = DEFAULTS): Params {
  const p = { ...base, ...raw };
  const num = (v: unknown, lo: number, hi: number, d: number): number =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  const palette = Array.isArray(p.palette) ? p.palette.filter((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8) : [];
  return {
    ...p,
    pattern: PATTERNS.some((x) => x.id === p.pattern) ? p.pattern : base.pattern,
    ditherMode: DITHERS.some((x) => x.id === p.ditherMode) ? p.ditherMode : base.ditherMode,
    shape: SHAPES.some((x) => x.id === p.shape) ? p.shape : base.shape,
    fit: FITS.some((x) => x.id === p.fit) ? p.fit : base.fit,
    colorMap: COLOR_MAPS.some((x) => x.id === p.colorMap) ? p.colorMap : base.colorMap,
    mirror: MIRRORS.some((x) => x.id === p.mirror) ? p.mirror : base.mirror,
    cellStyle: CELL_STYLES.some((x) => x.id === p.cellStyle) ? p.cellStyle : base.cellStyle,
    interact: INTERACTIONS.some((x) => x.id === p.interact) ? p.interact : base.interact,
    drive: DRIVES.some((x) => x.id === p.drive) ? p.drive : base.drive,
    ditherMotion: DITHER_MOTIONS.some((x) => x.id === p.ditherMotion) ? p.ditherMotion : base.ditherMotion,
    ditherSpeed: Math.round(num(p.ditherSpeed, 1, 8, base.ditherSpeed)),
    steps: Math.round(num(p.steps, 0, 120, base.steps)),
    centerX: num(p.centerX, -3, 3, base.centerX),
    centerY: num(p.centerY, -3, 3, base.centerY),
    stretch: num(p.stretch, -2, 2, base.stretch),
    grain: num(p.grain, 0, 1, base.grain),
    cellGap: num(p.cellGap, 0, 0.9, base.cellGap),
    interactRadius: num(p.interactRadius, 0.05, 3, base.interactRadius),
    interactStrength: num(p.interactStrength, 0, 3, base.interactStrength),
    interactEase: num(p.interactEase, 0, 0.99, base.interactEase),
    seed: Math.round(num(p.seed, 0, 999, base.seed)),
    cells: Math.round(num(p.cells, 4, 512, base.cells)),
    scale: num(p.scale, 0.05, 12, base.scale),
    warp: num(p.warp, 0, 4, base.warp),
    rotation: num(p.rotation, -360, 360, base.rotation),
    twist: num(p.twist, -6, 6, base.twist),
    detail: Math.round(num(p.detail, 1, 8, base.detail)),
    phase: num(p.phase, 0, 100, base.phase),
    contrast: num(p.contrast, 0, 5, base.contrast),
    bias: num(p.bias, -1, 1, base.bias),
    gamma: num(p.gamma, 0.1, 5, base.gamma),
    vignette: num(p.vignette, 0, 1, base.vignette),
    ditherAmount: num(p.ditherAmount, 0, 4, base.ditherAmount),
    palette: palette.length >= 2 ? palette : base.palette,
    shift: Math.round(num(p.shift, 0, 7, base.shift)),
    speed: num(p.speed, 0, 8, base.speed),
    invert: Boolean(p.invert),
    transparent: Boolean(p.transparent),
    animate: Boolean(p.animate),
    logo: Boolean(p.logo),
    logoSize: num(p.logoSize, 0.05, 2, base.logoSize),
    logoTone: num(p.logoTone, 0, 1, base.logoTone),
    logoMix: num(p.logoMix, 0, 1, base.logoMix),
    logoHalo: num(p.logoHalo, 0, 1, base.logoHalo),
    logoColors: Boolean(p.logoColors),
    logoX: num(p.logoX, -2, 2, base.logoX),
    logoY: num(p.logoY, -2, 2, base.logoY),
    background: typeof p.background === "string" && /^#[0-9a-f]{6}$/i.test(p.background) ? p.background : base.background,
  };
}

/* The URL hash carries the design as base64 JSON, so a link reproduces it. */

export function encode(value: unknown): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(value)))).replace(/=+$/, "");
}

export function decode(hash: string): Design | null {
  try {
    const raw = JSON.parse(decodeURIComponent(escape(atob(hash.replace(/^#/, ""))))) as Partial<Design> & Partial<Params>;
    // Links from before the background tab carried a bare avatar recipe.
    if (!raw.mode) return { ...DEFAULT_DESIGN, avatar: sanitize(raw) };
    const f = raw.format;
    return {
      mode: raw.mode === "background" ? "background" : "avatar",
      avatar: sanitize(raw.avatar ?? {}),
      background: sanitize(raw.background ?? {}, BACKGROUND_DEFAULTS),
      format: f && FORMATS.some((x) => x.id === f.id) ? formatOf(f.id, f) : DEFAULT_DESIGN.format,
    };
  } catch {
    return null;
  }
}

const toHex = (c: number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/**
 * The `count` dominant colours of an image, dark to light: k-means over a
 * 64×64 thumbnail, seeded k-means++ style so the same image gives the same
 * palette every time.
 */
export function extractPalette(pixels: Uint8ClampedArray, count: number): string[] {
  const pts: number[][] = [];
  for (let i = 0; i < pixels.length; i += 4) if ((pixels[i + 3] ?? 0) > 127) pts.push([pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0]);
  if (pts.length === 0) return [];
  const dist = (a: number[], b: number[]): number => ((a[0] ?? 0) - (b[0] ?? 0)) ** 2 + ((a[1] ?? 0) - (b[1] ?? 0)) ** 2 + ((a[2] ?? 0) - (b[2] ?? 0)) ** 2;
  const r = rng(pts.length);
  const centres = [pts[Math.floor(r() * pts.length)] as number[]];
  while (centres.length < count) {
    const d = pts.map((p) => Math.min(...centres.map((c) => dist(p, c))));
    const total = d.reduce((a, b) => a + b, 0);
    if (total === 0) break;
    let pickAt = r() * total;
    const i = d.findIndex((x) => (pickAt -= x) <= 0);
    centres.push(pts[i < 0 ? pts.length - 1 : i] as number[]);
  }
  for (let iter = 0; iter < 10; iter++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let best = 0;
      for (let c = 1; c < centres.length; c++) if (dist(p, centres[c] as number[]) < dist(p, centres[best] as number[])) best = c;
      const s = sums[best] as number[];
      s[0] = (s[0] ?? 0) + (p[0] ?? 0);
      s[1] = (s[1] ?? 0) + (p[1] ?? 0);
      s[2] = (s[2] ?? 0) + (p[2] ?? 0);
      s[3] = (s[3] ?? 0) + 1;
    }
    sums.forEach((s, c) => {
      if (s[3]) centres[c] = [(s[0] ?? 0) / (s[3] ?? 1), (s[1] ?? 0) / (s[3] ?? 1), (s[2] ?? 0) / (s[3] ?? 1)];
    });
  }
  const luma = (c: number[]): number => 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
  return [...new Set(centres.sort((a, b) => luma(a) - luma(b)).map(toHex))];
}
