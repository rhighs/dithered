import {
  CELL_STYLES,
  COLOR_MAPS,
  DITHER_MOTIONS,
  DITHERS,
  FITS,
  hexToRgb,
  IMAGE_BLENDS,
  INTERACTIONS,
  MIRRORS,
  PATTERNS,
  type Params,
  SHAPES,
} from "./params.ts";

export type DesignUniforms = {
  f: Record<string, number>;
  i: Record<string, number>;
  v: Record<string, number[]>;
};

export type Pointer = {
  x: number;
  y: number;
  on: number;
};

export type FrameRect = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

export const NO_POINTER: Pointer = { x: 0, y: 0, on: 0 };

function indexOfId<T extends readonly { id: string }[]>(list: T, id: string): number {
  return Math.max(
    0,
    list.findIndex((entry) => entry.id === id),
  );
}

export function designUniforms(params: Params): DesignUniforms {
  const colors = params.palette.slice(0, 8);
  const palette = new Array<number>(24).fill(0);

  colors.forEach((hex, index) => {
    palette.splice(index * 3, 3, ...hexToRgb(hex));
  });

  return {
    f: {
      uCells: params.cells,
      uSeed: params.seed % 1000,
      uScale: params.scale,
      uWarp: params.warp,
      uRot: (params.rotation * Math.PI) / 180,
      uTwist: params.twist,
      uDetail: params.detail,
      uContrast: params.contrast,
      uBias: params.bias,
      uGamma: params.gamma,
      uVignette: params.vignette,
      uDither: params.ditherMode === "none" ? 0 : params.ditherAmount,
      uShift: params.shift,
      uStretch: params.stretch,
      uGrain: params.grain,
      uGap: params.cellGap,
      uIRadius: params.interactRadius,
      uIStrength: params.interactStrength,
      uDSpeed: params.ditherSpeed,
      uImageMix: params.imageMix,
      uMarkScale: params.logoSize,
      uMarkTone: params.logoTone,
      uMarkMix: params.logoMix,
      uMarkHalo: params.logoHalo,
    },
    i: {
      uPattern: indexOfId(PATTERNS, params.pattern),
      uDitherMode: indexOfId(DITHERS, params.ditherMode),
      uShape: indexOfId(SHAPES, params.shape),
      uCount: Math.max(1, colors.length),
      uInvert: params.invert ? 1 : 0,
      uTransparent: params.transparent ? 1 : 0,
      uFit: indexOfId(FITS, params.fit),
      uColorMap: indexOfId(COLOR_MAPS, params.colorMap),
      uImageBlend: indexOfId(IMAGE_BLENDS, params.imageBlend),
      uMirror: indexOfId(MIRRORS, params.mirror),
      uCellStyle: indexOfId(CELL_STYLES, params.cellStyle),
      uInteract: indexOfId(INTERACTIONS, params.interact),
      uDMotion: indexOfId(DITHER_MOTIONS, params.ditherMotion),
      uMarkOwn: params.logoColors ? 1 : 0,
    },
    v: {
      uPal: palette,
      uBg: hexToRgb(params.background),
      uCenter: [params.centerX, params.centerY],
      uMarkAt: [params.logoX, params.logoY],
    },
  };
}

export function pointerIn(rect: FrameRect, clientX: number, clientY: number): Pointer {
  const half = Math.min(rect.width, rect.height) / 2;
  const x = (clientX - rect.left - rect.width / 2) / half;
  const y = -(clientY - rect.top - rect.height / 2) / half;

  return half > 0 && Number.isFinite(x) && Number.isFinite(y) ? { x, y, on: 1 } : NO_POINTER;
}

export function logoReach(width: number, height: number): { x: number; y: number } {
  const shorter = Math.min(width, height);
  const reach = (side: number): number => Math.min(4, Math.ceil((side * 100) / shorter) / 100);

  return { x: reach(width), y: reach(height) };
}

export const TURN = Math.PI * 2;

export function stepPhase(phase: number, steps: number): number {
  if (steps <= 0) {
    return phase;
  }

  return (Math.floor((phase / TURN) * steps) / steps) * TURN;
}

export function advancePhase(phase: number, travel: number): number {
  const next = (phase + travel) % TURN;
  return next < 0 ? next + TURN : next;
}
