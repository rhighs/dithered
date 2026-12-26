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

export const INTERACTIONS = [
  { id: "none", label: "None" },
  { id: "lens", label: "Lens" },
  { id: "push", label: "Push" },
  { id: "swirl", label: "Swirl" },
  { id: "spotlight", label: "Spotlight" },
  { id: "ripple", label: "Ripple" },
] as const;

export const DITHER_MOTIONS = [
  { id: "locked", label: "Locked", hint: "Pinned to the screen; the pattern moves through it" },
  { id: "flow", label: "Flow", hint: "The dither grid drifts diagonally" },
  { id: "shimmer", label: "Shimmer", hint: "Each pixel's threshold cycles in place" },
  { id: "sparkle", label: "Sparkle", hint: "The dither grid jumps to a new offset in steps" },
] as const;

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

export type FormatId = (typeof FORMATS)[number]["id"];

export type Format = {
  id: FormatId;
  width: number;
  height: number;
};

export type Mode = "avatar" | "background";

export type PalettePreset = {
  name: string;
  colors: string[];
};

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
  fit: FitId;
  colorMap: ColorMapId;
  centerX: number;
  centerY: number;
  stretch: number;
  mirror: MirrorId;
  grain: number;
  cellStyle: CellStyleId;
  cellGap: number;
  interact: InteractionId;
  interactRadius: number;
  interactStrength: number;
  interactEase: number;
  drive: DriveId;
  ditherMotion: DitherMotionId;
  ditherSpeed: number;
  steps: number;
  logo: boolean;
  logoSize: number;
  logoTone: number;
  logoMix: number;
  logoHalo: number;
  logoColors: boolean;
  logoX: number;
  logoY: number;
};

const LOGO_KEYS = [
  "logo",
  "logoSize",
  "logoTone",
  "logoMix",
  "logoHalo",
  "logoColors",
  "logoX",
  "logoY",
] as const;

export function carriedParams(params: Params): Partial<Params> {
  const keys: readonly (keyof Params)[] =
    params.pattern === "image" ? [...LOGO_KEYS, "fit"] : LOGO_KEYS;

  return Object.fromEntries(keys.map((key) => [key, params[key]]));
}

export type Design = {
  mode: Mode;
  avatar: Params;
  background: Params;
  format: Format;
};
