import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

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

export const IMAGE_BLENDS = [
  { id: "mix", label: "Mix" },
  { id: "overlay", label: "Overlay" },
  { id: "multiply", label: "Multiply" },
  { id: "screen", label: "Screen" },
  { id: "displace", label: "Displace" },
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

export type FitId = (typeof FITS)[number]["id"];

export type ColorMapId = (typeof COLOR_MAPS)[number]["id"];

export type InteractionId = (typeof INTERACTIONS)[number]["id"];

export type FormatId = (typeof FORMATS)[number]["id"];

export type Palette = {
  name: string;
  colors: string[];
};

export type Bounds = { readonly min: number; readonly max: number; readonly int?: true };

export const PARAM_BOUNDS = {
  seed: { min: 0, max: 999, int: true },
  cells: { min: 4, max: 512, int: true },
  scale: { min: 0.05, max: 12 },
  warp: { min: 0, max: 4 },
  rotation: { min: -360, max: 360 },
  twist: { min: -6, max: 6 },
  detail: { min: 1, max: 8, int: true },
  phase: { min: 0, max: 100 },
  contrast: { min: 0, max: 5 },
  bias: { min: -1, max: 1 },
  gamma: { min: 0.1, max: 5 },
  vignette: { min: 0, max: 1 },
  ditherAmount: { min: 0, max: 4 },
  shift: { min: 0, max: 7, int: true },
  speed: { min: 0, max: 8 },
  imageMix: { min: 0, max: 1 },
  centerX: { min: -3, max: 3 },
  centerY: { min: -3, max: 3 },
  stretch: { min: -2, max: 2 },
  grain: { min: 0, max: 1 },
  cellGap: { min: 0, max: 0.9 },
  interactRadius: { min: 0.05, max: 3 },
  interactStrength: { min: 0, max: 3 },
  interactEase: { min: 0, max: 0.99 },
  ditherSpeed: { min: 1, max: 8, int: true },
  steps: { min: 0, max: 120, int: true },
  logoSize: { min: 0.05, max: 2 },
  logoTone: { min: 0, max: 1 },
  logoMix: { min: 0, max: 1 },
  logoHalo: { min: 0, max: 1 },
  logoX: { min: -4, max: 4 },
  logoY: { min: -4, max: 4 },
} as const satisfies Readonly<Record<string, Bounds>>;

export const FORMAT_SIDE: Bounds = { min: 16, max: 4096, int: true };

export function choiceOf<T extends string>(choices: readonly { readonly id: T }[]) {
  return Schema.Literals(choices.map((choice) => choice.id));
}

export const ParamsSchema = Schema.Struct({
  pattern: choiceOf(PATTERNS),
  seed: Schema.Finite,
  cells: Schema.Finite,
  scale: Schema.Finite,
  warp: Schema.Finite,
  rotation: Schema.Finite,
  twist: Schema.Finite,
  detail: Schema.Finite,
  phase: Schema.Finite,
  contrast: Schema.Finite,
  bias: Schema.Finite,
  gamma: Schema.Finite,
  vignette: Schema.Finite,
  ditherMode: choiceOf(DITHERS),
  ditherAmount: Schema.Finite,
  palette: Schema.mutable(Schema.Array(Schema.String)),
  shift: Schema.Finite,
  invert: Schema.Boolean,
  shape: choiceOf(SHAPES),
  background: Schema.String,
  transparent: Schema.Boolean,
  animate: Schema.Boolean,
  speed: Schema.Finite,
  fit: choiceOf(FITS),
  colorMap: choiceOf(COLOR_MAPS),
  imageMix: Schema.Finite,
  imageBlend: choiceOf(IMAGE_BLENDS),
  centerX: Schema.Finite,
  centerY: Schema.Finite,
  stretch: Schema.Finite,
  mirror: choiceOf(MIRRORS),
  grain: Schema.Finite,
  cellStyle: choiceOf(CELL_STYLES),
  cellGap: Schema.Finite,
  interact: choiceOf(INTERACTIONS),
  interactRadius: Schema.Finite,
  interactStrength: Schema.Finite,
  interactEase: Schema.Finite,
  drive: choiceOf(DRIVES),
  ditherMotion: choiceOf(DITHER_MOTIONS),
  ditherSpeed: Schema.Finite,
  steps: Schema.Finite,
  logo: Schema.Boolean,
  logoSize: Schema.Finite,
  logoTone: Schema.Finite,
  logoMix: Schema.Finite,
  logoHalo: Schema.Finite,
  logoColors: Schema.Boolean,
  logoX: Schema.Finite,
  logoY: Schema.Finite,
});

export type Params = typeof ParamsSchema.Type;

export const ParamsPatchSchema = ParamsSchema.mapFields(Struct.map(Schema.optionalKey));

export const ParamKeySchema = Schema.Literals(Struct.keys(ParamsSchema.fields));

export const ModeSchema = Schema.Literals(["avatar", "background"]);

export type Mode = typeof ModeSchema.Type;

export const FormatSchema = Schema.Struct({
  id: choiceOf(FORMATS),
  width: Schema.Finite,
  height: Schema.Finite,
});

export type Format = typeof FormatSchema.Type;

export const DesignSchema = Schema.Struct({
  mode: ModeSchema,
  avatar: ParamsSchema,
  background: ParamsSchema,
  format: FormatSchema,
});

export type Design = typeof DesignSchema.Type;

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

export const IMAGE_KEYS = ["imageMix", "imageBlend", "fit", "colorMap"] as const;

export function usesImage(params: Params): boolean {
  return params.pattern === "image" || params.imageMix > 0;
}

export function carriedParams(params: Params): Partial<Params> {
  const imageKeys: readonly (keyof Params)[] =
    params.pattern === "image" ? ["fit"] : usesImage(params) ? IMAGE_KEYS : [];

  return Object.fromEntries([...LOGO_KEYS, ...imageKeys].map((key) => [key, params[key]]));
}
