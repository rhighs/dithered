import {
  CELL_STYLES,
  COLOR_MAPS,
  type Design,
  DITHER_MOTIONS,
  DITHERS,
  DRIVES,
  FITS,
  FORMATS,
  type Format,
  type FormatId,
  INTERACTIONS,
  MIRRORS,
  PATTERNS,
  type PalettePreset,
  type Params,
  SHAPES,
} from "./params-schema.ts";
import { bestEffort, isPlainRecord } from "./safety.ts";

export const PALETTES: PalettePreset[] = [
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

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(max, Math.max(min, value));
  }

  return fallback;
}

export function formatOf(id: FormatId, custom?: { width?: number; height?: number }): Format {
  const preset = FORMATS.find((entry) => entry.id === id) ?? FORMATS[0];

  if (id === "custom" && custom) {
    return {
      id,
      width: Math.round(clampNumber(custom.width, 16, 4096, preset.width)),
      height: Math.round(clampNumber(custom.height, 16, 4096, preset.height)),
    };
  }

  return { id: preset.id, width: preset.width, height: preset.height };
}

export function sanitize(raw: Partial<Params>, base: Params = DEFAULTS): Params {
  const merged = { ...base, ...raw };
  const colors = Array.isArray(merged.palette)
    ? merged.palette
        .filter((color) => typeof color === "string" && HEX_COLOR.test(color))
        .slice(0, 8)
        .map((color) => color.toLowerCase())
    : [];
  const palette = colors.length >= 2 ? colors : base.palette;

  return {
    ...merged,
    pattern: PATTERNS.some((item) => item.id === merged.pattern) ? merged.pattern : base.pattern,
    ditherMode: DITHERS.some((item) => item.id === merged.ditherMode)
      ? merged.ditherMode
      : base.ditherMode,
    shape: SHAPES.some((item) => item.id === merged.shape) ? merged.shape : base.shape,
    fit: FITS.some((item) => item.id === merged.fit) ? merged.fit : base.fit,
    colorMap: COLOR_MAPS.some((item) => item.id === merged.colorMap)
      ? merged.colorMap
      : base.colorMap,
    mirror: MIRRORS.some((item) => item.id === merged.mirror) ? merged.mirror : base.mirror,
    cellStyle: CELL_STYLES.some((item) => item.id === merged.cellStyle)
      ? merged.cellStyle
      : base.cellStyle,
    interact: INTERACTIONS.some((item) => item.id === merged.interact)
      ? merged.interact
      : base.interact,
    drive: DRIVES.some((item) => item.id === merged.drive) ? merged.drive : base.drive,
    ditherMotion: DITHER_MOTIONS.some((item) => item.id === merged.ditherMotion)
      ? merged.ditherMotion
      : base.ditherMotion,
    ditherSpeed: Math.round(clampNumber(merged.ditherSpeed, 1, 8, base.ditherSpeed)),
    steps: Math.round(clampNumber(merged.steps, 0, 120, base.steps)),
    centerX: clampNumber(merged.centerX, -3, 3, base.centerX),
    centerY: clampNumber(merged.centerY, -3, 3, base.centerY),
    stretch: clampNumber(merged.stretch, -2, 2, base.stretch),
    grain: clampNumber(merged.grain, 0, 1, base.grain),
    cellGap: clampNumber(merged.cellGap, 0, 0.9, base.cellGap),
    interactRadius: clampNumber(merged.interactRadius, 0.05, 3, base.interactRadius),
    interactStrength: clampNumber(merged.interactStrength, 0, 3, base.interactStrength),
    interactEase: clampNumber(merged.interactEase, 0, 0.99, base.interactEase),
    seed: Math.round(clampNumber(merged.seed, 0, 999, base.seed)),
    cells: Math.round(clampNumber(merged.cells, 4, 512, base.cells)),
    scale: clampNumber(merged.scale, 0.05, 12, base.scale),
    warp: clampNumber(merged.warp, 0, 4, base.warp),
    rotation: clampNumber(merged.rotation, -360, 360, base.rotation),
    twist: clampNumber(merged.twist, -6, 6, base.twist),
    detail: Math.round(clampNumber(merged.detail, 1, 8, base.detail)),
    phase: clampNumber(merged.phase, 0, 100, base.phase),
    contrast: clampNumber(merged.contrast, 0, 5, base.contrast),
    bias: clampNumber(merged.bias, -1, 1, base.bias),
    gamma: clampNumber(merged.gamma, 0.1, 5, base.gamma),
    vignette: clampNumber(merged.vignette, 0, 1, base.vignette),
    ditherAmount: clampNumber(merged.ditherAmount, 0, 4, base.ditherAmount),
    palette,
    shift: Math.round(clampNumber(merged.shift, 0, 7, base.shift)) % palette.length,
    speed: clampNumber(merged.speed, 0, 8, base.speed),
    invert: Boolean(merged.invert),
    transparent: Boolean(merged.transparent),
    animate: Boolean(merged.animate),
    logo: Boolean(merged.logo),
    logoSize: clampNumber(merged.logoSize, 0.05, 2, base.logoSize),
    logoTone: clampNumber(merged.logoTone, 0, 1, base.logoTone),
    logoMix: clampNumber(merged.logoMix, 0, 1, base.logoMix),
    logoHalo: clampNumber(merged.logoHalo, 0, 1, base.logoHalo),
    logoColors: Boolean(merged.logoColors),
    logoX: clampNumber(merged.logoX, -4, 4, base.logoX),
    logoY: clampNumber(merged.logoY, -4, 4, base.logoY),
    background:
      typeof merged.background === "string" && HEX_COLOR.test(merged.background)
        ? merged.background.toLowerCase()
        : base.background,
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
  const parsed = bestEffort("decode base64 JSON design hash", () => {
    const binary = atob(hash.replace(/^#/, "").replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const value: unknown = JSON.parse(decoded);
    return isPlainRecord(value) ? (value as Partial<Design> & Partial<Params>) : null;
  });

  if (!parsed) {
    return null;
  }

  if (!parsed.mode) {
    return { ...DEFAULT_DESIGN, avatar: sanitize(parsed) };
  }

  const candidate = parsed.format;
  const format =
    candidate && FORMATS.some((item) => item.id === candidate.id)
      ? formatOf(candidate.id, candidate)
      : DEFAULT_DESIGN.format;

  return {
    mode: parsed.mode === "background" ? "background" : "avatar",
    avatar: sanitize(isPlainRecord(parsed.avatar) ? parsed.avatar : {}),
    background: sanitize(
      isPlainRecord(parsed.background) ? parsed.background : {},
      BACKGROUND_DEFAULTS,
    ),
    format,
  };
}
