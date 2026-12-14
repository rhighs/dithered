import { rng } from "../params.ts";
import { defined } from "../safety.ts";
import { patchLanding } from "./patch.ts";
import {
  type ButtonStyleId,
  type ComponentId,
  LANDING_DEFAULTS,
  LAYOUTS,
  type Landing,
  type LayoutId,
  type Place,
  type ShadeId,
  type WordmarkId,
} from "./schema.ts";
import { PAIRINGS, tokensFromPalette } from "./typography.ts";

const SLOTS: Record<string, Place> = {
  rightTop: { x: 1, y: 0.1, ax: 1, ay: 0 },
  rightMid: { x: 1, y: 0.48, ax: 1, ay: 0.5 },
  rightLow: { x: 1, y: 0.82, ax: 1, ay: 1 },
  leftTop: { x: 0, y: 0.12, ax: 0, ay: 0 },
  centerTop: { x: 0.5, y: 0.1, ax: 0.5, ay: 0 },
};

const FREE_SLOTS: Record<LayoutId, string[]> = {
  left: ["rightTop", "rightMid", "rightLow"],
  right: ["leftTop", "centerTop"],
  inset: ["rightTop", "leftTop"],
  compact: [],
  center: ["rightTop", "leftTop"],
  bottom: ["rightTop", "rightMid", "centerTop"],
  split: ["rightTop", "leftTop", "centerTop"],
  stack: ["rightLow"],
  poster: ["rightTop", "rightMid"],
};

const SHADE_FOR: Record<LayoutId, ShadeId[]> = {
  left: ["side", "side", "bottom"],
  right: ["side", "full"],
  inset: ["vignette", "none"],
  compact: ["side", "full"],
  center: ["vignette", "full"],
  bottom: ["bottom"],
  split: ["bottom", "side"],
  stack: ["bottom", "full"],
  poster: ["bottom"],
};

export function randomLanding(
  current: Landing,
  seed: number,
  backgrounds: { id: string; palette: string[] }[],
): { landing: Landing; background: string | null } {
  const nextRandom = rng(seed);
  const pick = <T>(items: readonly T[]): T =>
    defined(items[Math.floor(nextRandom() * items.length)], "non-empty random selection");
  const chance = (probability: number): boolean => nextRandom() < probability;

  const background = backgrounds.length > 0 ? pick(backgrounds) : null;
  const layout = pick(LAYOUTS).id;
  const typography = pick(PAIRINGS);
  const pixelType =
    typography.display === "Press Start 2P" || typography.display === "Pixelify Sans";
  const buttonStyle: ButtonStyleId = pixelType
    ? "pixel"
    : pick(["solid", "solid", "outline", "glass", "pixel"] as const);
  const wordmark: WordmarkId =
    chance(0.35) && layout !== "stack" ? pick(["scan", "dither", "pixel"] as const) : "none";

  const hidden: ComponentId[] = [];
  if (chance(0.4)) {
    hidden.push("eyebrow");
  }
  if (chance(0.3)) {
    hidden.push("note");
  }
  if (chance(0.35)) {
    hidden.push("nav");
  }
  if (chance(0.2)) {
    hidden.push("socials");
  }
  if (chance(0.15)) {
    hidden.push("sub");
  }
  if (chance(0.6)) {
    hidden.push("corner1");
  }
  if (chance(0.7)) {
    hidden.push("corner2");
  }
  if (wordmark !== "none" && chance(0.5)) {
    hidden.push("footer");
  }

  const place: Partial<Record<ComponentId, Place>> = {};
  const movable = (["note", "eyebrow", "socials"] as const).filter(
    (item) => !hidden.includes(item),
  );
  const slots = [...FREE_SLOTS[layout]];
  if (hidden.includes("nav")) {
    slots.push("rightTop");
  }

  for (const component of movable) {
    if (slots.length === 0 || !chance(0.35)) {
      continue;
    }

    const index = Math.floor(nextRandom() * slots.length);
    const [slot] = slots.splice(index, 1);
    if (slot && SLOTS[slot]) {
      place[component] = SLOTS[slot];
    }
  }

  const palette = background?.palette ?? [];
  const colors = palette.length > 0 ? tokensFromPalette(palette) : {};
  const landing = patchLanding(current, {
    layout,
    hidden,
    place,
    css: "",
    html: "",
    fonts: { display: typography.display, body: typography.body, mono: typography.mono },
    tokens: {
      ...LANDING_DEFAULTS.tokens,
      ...colors,
      shade: pick(SHADE_FOR[layout]),
      shadeStrength: 0.7 + nextRandom() * 0.25,
      radius: buttonStyle === "pixel" ? 0 : pick([0, 4, 8, 12, 24]),
      buttonStyle,
      headlineScale:
        (typography.scale ?? 1) * (wordmark !== "none" ? 0.8 : 0.9 + nextRandom() * 0.25),
      headlineWeight: typography.weight,
      tracking: typography.tracking,
      uppercase: Boolean(typography.caps) && chance(0.6),
      italicAccent: Boolean(typography.serif) && chance(0.7),
      accentStyle: pick(["color", "color", "outline", "gradient"] as const),
      wordmark,
      ambient: false,
    },
  });

  return { landing, background: background?.id ?? null };
}
