import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import { decodeOrNull, JsonObject, tolerant } from "./decode.ts";
import {
  type Bounds,
  type Design,
  FORMAT_SIDE,
  FORMATS,
  type Format,
  type FormatId,
  FormatSchema,
  ModeSchema,
  PARAM_BOUNDS,
  type Palette,
  type Params,
  ParamsSchema,
} from "./params-schema.ts";
import { bestEffort } from "./safety.ts";

export const PALETTES: Palette[] = [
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
  imageMix: 0,
  imageBlend: "mix",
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

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function clamp(value: number, bounds: Bounds, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  const clamped = Math.min(bounds.max, Math.max(bounds.min, value));
  return bounds.int ? Math.round(clamped) : clamped;
}

export function formatOf(id: FormatId, custom?: { width?: number; height?: number }): Format {
  const known = FORMATS.find((entry) => entry.id === id) ?? FORMATS[0];

  if (id === "custom" && custom) {
    return {
      id,
      width: clamp(custom.width ?? known.width, FORMAT_SIDE, known.width),
      height: clamp(custom.height ?? known.height, FORMAT_SIDE, known.height),
    };
  }

  return { id: known.id, width: known.width, height: known.height };
}

export function sanitize(raw: Partial<Params>, base: Params = DEFAULTS): Params {
  const merged = { ...base, ...raw };
  const numbers = Object.fromEntries(
    Struct.keys(PARAM_BOUNDS).map((key) => [key, clamp(merged[key], PARAM_BOUNDS[key], base[key])]),
  );
  const colors = merged.palette
    .filter((color) => HEX_COLOR.test(color))
    .slice(0, 8)
    .map((color) => color.toLowerCase());
  const palette = colors.length >= 2 ? colors : base.palette;
  const params: Params = { ...merged, ...numbers, palette };

  return {
    ...params,
    shift: params.shift % palette.length,
    background: HEX_COLOR.test(merged.background)
      ? merged.background.toLowerCase()
      : base.background,
  };
}

const SavedParams = ParamsSchema.mapFields(Struct.map(tolerant));

const SavedDesign = Schema.Struct({
  mode: tolerant(ModeSchema),
  avatar: tolerant(SavedParams),
  background: tolerant(SavedParams),
  format: tolerant(
    Schema.Struct({
      id: FormatSchema.fields.id,
      width: tolerant(Schema.Finite),
      height: tolerant(Schema.Finite),
    }),
  ),
});

export function designFrom(raw: unknown, base: Design = DEFAULT_DESIGN): Design {
  const saved: typeof SavedDesign.Type = decodeOrNull(SavedDesign, raw) ?? {};

  return {
    mode: saved.mode ?? base.mode,
    avatar: sanitize(saved.avatar ?? {}, base.avatar),
    background: sanitize(saved.background ?? {}, base.background),
    format: saved.format ? formatOf(saved.format.id, saved.format) : base.format,
  };
}

export function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decode(hash: string): Design | null {
  const text = bestEffort("a design hash may not be base64", () => {
    const binary = atob(hash.replace(/^#/, "").replaceAll("-", "+").replaceAll("_", "/"));
    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  });
  const saved = decodeOrNull(Schema.fromJsonString(JsonObject), text);

  if (!saved) {
    return null;
  }

  return designFrom("mode" in saved ? saved : { avatar: saved });
}
