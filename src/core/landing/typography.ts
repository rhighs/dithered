import type { Landing, Tokens } from "./schema.ts";
import { HEX } from "./validators.ts";

export type FontPairing = {
  display: string;
  body: string;
  mono: string;
  weight: number;
  tracking: number;
  caps?: boolean;
  serif?: boolean;
  scale?: number;
};

export const SYSTEM_FONT = "system";

export const SAFE_FONT_FAMILY = /^[a-zA-Z0-9 -]{1,60}$/;

export const FONTS: Record<string, string> = {
  "Space Grotesk": "wght@300..700",
  Inter: "wght@300..800",
  "Instrument Sans": "wght@400..700",
  "DM Sans": "wght@100..1000",
  Manrope: "wght@200..800",
  "Plus Jakarta Sans": "wght@200..800",
  "Work Sans": "wght@100..900",
  "Public Sans": "wght@100..900",
  Figtree: "wght@300..900",
  Outfit: "wght@100..900",
  Onest: "wght@100..900",
  "Source Sans 3": "wght@200..900",
  "Hanken Grotesk": "wght@100..900",
  "Source Serif 4": "wght@200..900",
  Newsreader: "wght@200..800",
  Lora: "wght@400..700",
  "Libre Baskerville": "wght@400;700",
  "Crimson Pro": "wght@200..900",
  "Bodoni Moda": "wght@400..900",
  "Roboto Mono": "wght@100..700",
  Inconsolata: "wght@200..900",
  "Source Code Pro": "wght@200..900",
  "DM Mono": "wght@300;400;500",
  Geist: "wght@300..800",
  "Bricolage Grotesque": "wght@300..800",
  Syne: "wght@400..800",
  Unbounded: "wght@300..800",
  Sora: "wght@300..800",
  "Archivo Black": "",
  "Instrument Serif": "ital@0;1",
  "DM Serif Display": "ital@0;1",
  Fraunces: "wght@300..800",
  "Press Start 2P": "",
  VT323: "",
  Silkscreen: "wght@400;700",
  "Pixelify Sans": "wght@400..700",
  "Major Mono Display": "",
  "Space Mono": "wght@400;700",
  "JetBrains Mono": "wght@300..700",
  "IBM Plex Mono": "wght@300;400;500;700",
  "Geist Mono": "wght@300..700",
};

export const PAIRINGS: FontPairing[] = [
  { display: "Instrument Sans", body: "Inter", mono: "Geist Mono", weight: 600, tracking: -0.04 },
  { display: "Manrope", body: "Public Sans", mono: "Roboto Mono", weight: 600, tracking: -0.035 },
  { display: "Plus Jakarta Sans", body: "DM Sans", mono: "DM Mono", weight: 700, tracking: -0.04 },
  {
    display: "Work Sans",
    body: "Source Sans 3",
    mono: "Source Code Pro",
    weight: 600,
    tracking: -0.035,
  },
  { display: "Figtree", body: "Hanken Grotesk", mono: "Geist Mono", weight: 600, tracking: -0.035 },
  { display: "Outfit", body: "Onest", mono: "Inconsolata", weight: 600, tracking: -0.03 },
  {
    display: "Source Serif 4",
    body: "Source Sans 3",
    mono: "Source Code Pro",
    weight: 600,
    tracking: -0.025,
    serif: true,
  },
  {
    display: "Newsreader",
    body: "DM Sans",
    mono: "DM Mono",
    weight: 500,
    tracking: -0.025,
    serif: true,
    scale: 1.1,
  },
  {
    display: "Lora",
    body: "Public Sans",
    mono: "Roboto Mono",
    weight: 500,
    tracking: -0.02,
    serif: true,
  },
  {
    display: "Libre Baskerville",
    body: "Work Sans",
    mono: "IBM Plex Mono",
    weight: 400,
    tracking: -0.025,
    serif: true,
  },
  {
    display: "Crimson Pro",
    body: "Instrument Sans",
    mono: "Inconsolata",
    weight: 600,
    tracking: -0.02,
    serif: true,
    scale: 1.1,
  },
  {
    display: "Bodoni Moda",
    body: "Manrope",
    mono: "Geist Mono",
    weight: 500,
    tracking: -0.03,
    serif: true,
  },
  { display: "Space Grotesk", body: "Inter", mono: "JetBrains Mono", weight: 500, tracking: -0.05 },
  {
    display: "Sora",
    body: "Instrument Sans",
    mono: "JetBrains Mono",
    weight: 700,
    tracking: -0.045,
  },
  { display: "Syne", body: "Inter", mono: "Space Mono", weight: 700, tracking: -0.03, caps: true },
  {
    display: "Unbounded",
    body: "Inter",
    mono: "JetBrains Mono",
    weight: 600,
    tracking: -0.04,
    scale: 0.85,
  },
  {
    display: "Archivo Black",
    body: "Inter",
    mono: "Space Mono",
    weight: 400,
    tracking: -0.02,
    caps: true,
    scale: 0.9,
  },
  {
    display: "Instrument Serif",
    body: "Inter",
    mono: "IBM Plex Mono",
    weight: 400,
    tracking: -0.02,
    serif: true,
    scale: 1.2,
  },
  {
    display: "DM Serif Display",
    body: "Inter",
    mono: "IBM Plex Mono",
    weight: 400,
    tracking: -0.02,
    serif: true,
    scale: 1.05,
  },
  {
    display: "Fraunces",
    body: "Inter",
    mono: "JetBrains Mono",
    weight: 600,
    tracking: -0.04,
    serif: true,
  },
  {
    display: "Bricolage Grotesque",
    body: "Inter",
    mono: "Geist Mono",
    weight: 700,
    tracking: -0.05,
  },
  { display: "Geist", body: "Geist", mono: "Geist Mono", weight: 600, tracking: -0.05 },
  {
    display: "JetBrains Mono",
    body: "JetBrains Mono",
    mono: "JetBrains Mono",
    weight: 700,
    tracking: -0.06,
    scale: 0.8,
  },
  {
    display: "Press Start 2P",
    body: "Space Mono",
    mono: "VT323",
    weight: 400,
    tracking: 0,
    caps: true,
    scale: 0.55,
  },
  {
    display: "Pixelify Sans",
    body: "Space Mono",
    mono: "Silkscreen",
    weight: 600,
    tracking: -0.02,
    scale: 0.95,
  },
];

export function cleanFontFamily(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();
  if (!trimmed || !SAFE_FONT_FAMILY.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}

export function fontStack(name: string, kind: "display" | "body" | "mono"): string {
  const generic =
    kind === "mono"
      ? 'ui-monospace, "SF Mono", Menlo, monospace'
      : 'ui-sans-serif, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  const trimmed = typeof name === "string" ? name.trim() : "";

  return !trimmed || trimmed === SYSTEM_FONT || !SAFE_FONT_FAMILY.test(trimmed)
    ? generic
    : `"${trimmed}", ${generic}`;
}

export function fontLink(fonts: Landing["fonts"]): string {
  const families = [...new Set([fonts.display, fonts.body, fonts.mono])]
    .map((family) => (typeof family === "string" ? family.trim() : ""))
    .filter((family) => family && family !== SYSTEM_FONT && SAFE_FONT_FAMILY.test(family));

  if (families.length === 0) {
    return "";
  }

  const query = families
    .map((family) => {
      const axes = Object.hasOwn(FONTS, family) ? FONTS[family] : undefined;
      return `family=${encodeURIComponent(family).replace(/%20/g, "+")}${axes ? `:${axes}` : ""}`;
    })
    .join("&");

  return `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${query}&display=swap">`;
}

function rgbChannels(color: string): [number, number, number] {
  return [
    Number.parseInt(color.slice(1, 3), 16) / 255,
    Number.parseInt(color.slice(3, 5), 16) / 255,
    Number.parseInt(color.slice(5, 7), 16) / 255,
  ];
}

export function luminance(color: string): number {
  const [r, g, b] = rgbChannels(color).map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(color: string): number {
  const [r, g, b] = rgbChannels(color);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);

  return max === 0 ? 0 : (max - min) / max;
}

export function mix(a: string, b: string, ratio: number): string {
  const channel = (offset: number): string => {
    const start = Number.parseInt(a.slice(offset, offset + 2), 16);
    const end = Number.parseInt(b.slice(offset, offset + 2), 16);
    return Math.round(start * (1 - ratio) + end * ratio)
      .toString(16)
      .padStart(2, "0");
  };

  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

export function tokensFromPalette(palette: string[]): Partial<Tokens> {
  const sorted = [...palette]
    .filter((color) => HEX.test(color))
    .sort((a, b) => luminance(a) - luminance(b));
  const ink = sorted[0] ?? "#000000";
  const light = sorted.at(-1) ?? "#ffffff";
  const upper = sorted.slice(Math.floor(sorted.length / 2));
  const score = (color: string): number => saturation(color) * Math.sqrt(luminance(color));
  const accent = [...upper].sort((a, b) => score(b) - score(a))[0] ?? light;
  const fg = luminance(light) > 0.6 ? light : "#ffffff";
  const pickedAccent = saturation(accent) < 0.15 ? fg : accent;

  return {
    ink,
    fg,
    muted: mix(fg, ink, 0.32),
    accent: pickedAccent,
    accentFg: luminance(pickedAccent) > 0.35 ? ink : "#ffffff",
  };
}
