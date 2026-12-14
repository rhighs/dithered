import {
  LANDING_DEFAULTS,
  type Landing,
  type LandingPatch,
  patchLanding,
} from "../core/landing/index.ts";
import {
  DEFAULT_DESIGN,
  type Design,
  decode,
  encode,
  type Mode,
  PATTERNS,
  type Params,
  type PatternId,
  randomize,
  rng,
} from "../core/params.ts";
import { bestEffort } from "../core/safety.ts";

export const DESIGN_KEY = "dither.design";

export const LANDING_KEY = "dither.landing";

export const LOGO_KEY = "dither.logo";

export const AVATAR_SIZES = ["native", "256", "512", "1024", "2048"] as const;

export type AvatarSize = (typeof AVATAR_SIZES)[number];

export function hasInitialDesignHash(): boolean {
  return (
    typeof location !== "undefined" && location.hash.length > 1 && decode(location.hash) !== null
  );
}

export function initialDesign(): Design {
  const fromHash = location.hash.length > 1 ? decode(location.hash) : null;
  if (fromHash) {
    return fromHash;
  }

  const stored = bestEffort("design storage may be blocked", () =>
    localStorage.getItem(DESIGN_KEY),
  );
  return (stored ? decode(stored) : null) ?? DEFAULT_DESIGN;
}

export function savedLanding(): Landing {
  const parsed = bestEffort("landing storage may be blocked or corrupt", () => {
    const raw = localStorage.getItem(LANDING_KEY);
    return raw ? (JSON.parse(raw) as LandingPatch) : null;
  });

  if (parsed && typeof parsed === "object") {
    return patchLanding(LANDING_DEFAULTS, parsed);
  }

  return LANDING_DEFAULTS;
}

export function persistDesign(design: Design): void {
  const hash = encode(design);
  bestEffort("history replaceState may be restricted", () => {
    window.history.replaceState(null, "", `#${hash}`);
  });
  bestEffort("design storage may be blocked", () => {
    localStorage.setItem(DESIGN_KEY, hash);
  });
}

export function readStoredLogo(): { name: string; url: string } | null {
  const raw = bestEffort("logo storage may be blocked", () => {
    const text = localStorage.getItem(LOGO_KEY);
    return text ? (JSON.parse(text) as { name?: unknown; url?: unknown }) : null;
  });

  if (!raw || typeof raw.url !== "string") {
    return null;
  }

  return {
    name: typeof raw.name === "string" ? raw.name : "logo",
    url: raw.url,
  };
}

export function saveStoredLogo(name: string, url: string): void {
  bestEffort("logo storage may exceed quota", () => {
    localStorage.setItem(LOGO_KEY, JSON.stringify({ name, url }));
  });
}

export function clearStoredLogo(): void {
  bestEffort("logo storage may be blocked", () => {
    localStorage.removeItem(LOGO_KEY);
  });
}

export function nativeAvatarSide(params: Params): number {
  return params.cellStyle === "ascii"
    ? Math.min(4096, Math.ceil((params.cells * 8) / (1 - params.cellGap)))
    : params.cells;
}

export function outputSizeFor(
  design: Design,
  avatarSize: AvatarSize,
): { width: number; height: number } {
  if (design.mode === "background") {
    return { width: design.format.width, height: design.format.height };
  }

  const side = avatarSize === "native" ? nativeAvatarSide(design.avatar) : Number(avatarSize);
  return { width: side, height: side };
}

export function shareUrl(design: Design): string {
  return `${location.origin}${location.pathname}#${encode(design)}`;
}

const INTERACTIVE_TARGET_SELECTOR =
  'button, a[href], summary, [role="switch"], [role="option"], [role="menuitem"], [role="tab"], [role="radio"], [role="checkbox"], [role="slider"], .ctxmenu';

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (typeof document !== "undefined" && document.querySelector(".ctxmenu") !== null) {
    return true;
  }

  return target instanceof Element && target.closest(INTERACTIVE_TARGET_SELECTOR) !== null;
}

const VARIATION_COUNT = 8;

export function buildPatternTiles(
  params: Params,
): { id: PatternId; label: string; params: Params }[] {
  return [...PATTERNS]
    .sort((a, b) => Number(b.id === "image") - Number(a.id === "image"))
    .map((entry) => ({
      id: entry.id as PatternId,
      label: entry.label,
      params: {
        ...params,
        pattern: entry.id as PatternId,
        shape: "square" as const,
        cells: Math.min(params.cells, 32),
      },
    }));
}

export function isDeepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }

    return left.every((item, index) => isDeepEqual(item, right[index]));
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).filter((key) => leftRecord[key] !== undefined);
  const rightKeys = Object.keys(rightRecord).filter((key) => rightRecord[key] !== undefined);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every(
    (key) => Object.hasOwn(rightRecord, key) && isDeepEqual(leftRecord[key], rightRecord[key]),
  );
}

export function buildVariations(params: Params, mode: Mode, variationSeed: number): Params[] {
  const random = rng(variationSeed * 7919 + params.seed);
  return Array.from({ length: VARIATION_COUNT }, () =>
    randomize(
      Math.floor(random() * 2 ** 31),
      {
        palette: params.palette,
        ditherMode: params.ditherMode,
        ditherAmount: params.ditherAmount,
        shape: params.shape,
        background: params.background,
        transparent: params.transparent,
        cells: params.cells,
        ...(random() < 0.5 ? { pattern: params.pattern } : {}),
      },
      mode,
    ),
  );
}
