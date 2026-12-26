import * as Schema from "effect/Schema";
import { JsonObject } from "./decode.ts";
import { PLACEMENTS } from "./embed.ts";
import {
  CELL_STYLES,
  COLOR_MAPS,
  DITHER_MOTIONS,
  DITHERS,
  DRIVES,
  FITS,
  FORMATS,
  IMAGE_BLENDS,
  INTERACTIONS,
  MIRRORS,
  PALETTES,
  PATTERNS,
  ParamKeySchema,
  type Params,
  SHAPES,
} from "./params.ts";

export const PARAM_DESCRIPTIONS: Readonly<Record<keyof Params, string>> = {
  pattern: "Procedural pattern or uploaded image source",
  seed: "Varies noise, cell layout and light direction",
  cells:
    "Cells across the shorter output side; ASCII needs roughly 8 output pixels per cell, so use at most shortSide/8 cells for legibility",
  scale: "Zoom of the pattern; higher = busier",
  warp: "Noise distortion of the domain",
  rotation: "Degrees",
  twist: "Swirl that grows with distance from centre",
  detail: "Octaves / ring count / arm count, depending on pattern",
  phase: "Animation phase in radians; 2π is one full loop",
  contrast: "Contrast multiplier around midpoint luminance",
  bias: "Shifts the image toward the dark (-) or light (+) end of the palette",
  gamma: "Gamma exponent applied after contrast and bias",
  vignette: "Edge darkening strength from centre to corners",
  ditherMode: "Ordered, noise, halftone, line, or crosshatch dither threshold",
  ditherAmount: "How far the dither spreads between palette steps; ~1 is classic",
  palette: "Ordered dark to light usually; values map along this ramp",
  shift: "Rotates which colour each value lands on",
  invert: "Invert sampled values before logo overlay and dithering",
  shape: "Avatar mask; backgrounds ignore it",
  background: "Colour outside the avatar and in pixel gaps or empty ASCII glyph pixels",
  transparent: "Transparent outside the avatar and in pixel gaps or empty ASCII glyph pixels",
  animate: "Animate the live preview in the app",
  speed: "Preview animation speed",
  fit: "Loaded image: cover crops to fill the frame, contain shows all of it",
  colorMap:
    "Loaded image: nearest = image in the closest palette colours, ramp = brightness along the palette",
  imageMix:
    "Weight of the loaded image over a procedural pattern: 0 pattern only, 1 full strength. With imageBlend mix, 1 shows the image alone. The image pattern ignores it",
  imageBlend:
    "How the loaded image combines with a procedural pattern: mix, overlay, multiply, screen, or displace (the pattern bends the image)",
  centerX: "Pattern centre offset, frame units (short side spans -1..1)",
  centerY: "Pattern vertical centre offset, frame units (short side spans -1..1)",
  stretch: "Anisotropic squash: negative widens, positive heightens",
  mirror: "Fold the pattern for symmetry",
  grain: "Per-pixel noise before the palette snap; 0.05–0.2 reads as film grain",
  cellStyle:
    "Treatment: square, round LED dots, diamond, or real ASCII characters. Works with any pattern/image and existing animation",
  cellGap: "Inset within each pixel/character cell, painted in background or transparent",
  interact: "What the pointer does in the live preview and HTML embed",
  interactRadius: "Pointer effect radius, frame units",
  interactStrength: "Pointer effect intensity",
  interactEase: "Pointer smoothing: 0 sticks to the cursor, ~0.9 trails",
  drive: "What moves the animation in the embed: time loop, or page scroll",
  ditherMotion:
    "How the dither moves while animating: locked to screen, flow (drifts), shimmer (thresholds cycle), sparkle (jumps)",
  ditherSpeed: "Dither motion cycles per animation loop",
  steps: "Hold frames: 0 smooth, 6–16 gives a choppy sprite feel",
  logo: "Show the logo loaded with load_logo, dithered into the pattern",
  logoSize: "Logo's longer side as a share of the frame's short side",
  logoTone:
    "Where the logo lands on the palette ramp: 0 darkest, 1 lightest. With logoColors it scales the logo's own shading from half to full",
  logoMix: "How solid the logo is; below 1 the pattern dithers through it",
  logoHalo: "A ring of the opposite tone around the logo, for legibility",
  logoColors: "Keep the logo's own light and dark instead of one flat tone",
  logoX: "Logo centre, frame units from -4 to 4 (short side spans -1..1)",
  logoY: "Logo vertical centre, frame units from -4 to 4 (short side spans -1..1)",
};

export type DescribeOptionsContext = {
  appConnected?: boolean;
  appUrl?: string;
};

const ChoicesSchema = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    label: Schema.String,
    hint: Schema.optionalKey(Schema.String),
  }),
);

export const StudioOptionsSchema = Schema.Struct({
  patterns: ChoicesSchema,
  dithers: ChoicesSchema,
  shapes: ChoicesSchema,
  fits: ChoicesSchema,
  interactions: ChoicesSchema,
  drives: ChoicesSchema,
  ditherMotions: ChoicesSchema,
  mirrors: ChoicesSchema,
  cellStyles: ChoicesSchema,
  placements: ChoicesSchema,
  componentWorkflow: Schema.Struct({
    source: Schema.String,
    dimensions: Schema.String,
    grid: Schema.String,
    transparency: Schema.String,
    embed: Schema.String,
    accessibility: Schema.String,
    assets: Schema.String,
    examples: Schema.Array(Schema.Struct({ tool: Schema.String, arguments: JsonObject })),
  }),
  colorMaps: ChoicesSchema,
  imageBlends: ChoicesSchema,
  palettes: Schema.Array(
    Schema.Struct({ name: Schema.String, colors: Schema.Array(Schema.String) }),
  ),
  formats: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      group: Schema.String,
      label: Schema.String,
      width: Schema.Finite,
      height: Schema.Finite,
    }),
  ),
  params: Schema.Record(ParamKeySchema, Schema.String),
  appConnected: Schema.optionalKey(Schema.Boolean),
  appUrl: Schema.optionalKey(Schema.String),
});

export type StudioOptions = typeof StudioOptionsSchema.Type;

const COMPONENT_WORKFLOW: StudioOptions["componentWorkflow"] = {
  source:
    "Prefer supplied images/logos or abstract primitives (checker, rings, linear, folds); choose a semantic scene only when requested.",
  dimensions:
    "Use set_design mode:'background', format:{id:'custom',width,height} for component dimensions; render_image/render_video also accept explicit dimensions.",
  grid: "cells counts the shorter side. ASCII needs roughly 8 output pixels per cell; at 128×128 use cells:16 or fewer.",
  transparency:
    "transparent:true clears mask exterior, pixel gaps and empty ASCII glyph pixels, not every dark palette colour.",
  embed:
    "export_html placement:'inline' preserves aspect; placement:'fill' needs a position:relative host with explicit nonzero dimensions.",
  accessibility:
    "Host supplies an accessible label for meaningful art or aria-hidden for decoration. Loading status/state and reduced-motion alternatives belong to the host, not a dedicated loader API.",
  assets:
    "load_image/load_logo path accepts local files or explicit HTTP(S) URLs. Server URL imports validate MIME/size and embed bytes; browser UI URL imports require CORS. A failed import preserves the accepted asset.",
  examples: [
    {
      tool: "set_design",
      arguments: {
        mode: "background",
        reset: true,
        format: { id: "custom", width: 96, height: 96 },
        params: {
          pattern: "checker",
          palette: ["#253047", "#8eacc5", "#eef2ed"],
          transparent: true,
          cells: 12,
          scale: 1.5,
          warp: 0,
          vignette: 0,
          ditherMode: "bayer4",
          cellStyle: "round",
          cellGap: 0.24,
          interact: "spotlight",
          interactRadius: 0.6,
          speed: 0.2,
        },
        note: "compact neutral badge art",
      },
    },
    {
      tool: "set_design",
      arguments: {
        mode: "background",
        reset: true,
        format: { id: "custom", width: 128, height: 128 },
        params: {
          pattern: "rings",
          palette: ["#182132", "#687eaa", "#ecf0f5"],
          transparent: true,
          cells: 16,
          scale: 1.2,
          detail: 2,
          warp: 0,
          twist: 0.3,
          vignette: 0,
          ditherMode: "bayer4",
          ditherMotion: "locked",
          cellStyle: "round",
          cellGap: 0.18,
          interact: "none",
          steps: 12,
          speed: 0.6,
        },
        note: "abstract loading-loop artwork",
      },
    },
    {
      tool: "export_html",
      arguments: { mode: "background", placement: "inline", page: false },
    },
    {
      tool: "render_video",
      arguments: {
        mode: "background",
        width: 128,
        height: 128,
        seconds: 2,
        cycles: 1,
        format: "webm",
      },
    },
  ],
};

export function describeOptions(context: DescribeOptionsContext = {}): StudioOptions {
  return {
    patterns: PATTERNS,
    dithers: DITHERS,
    shapes: SHAPES,
    fits: FITS,
    interactions: INTERACTIONS,
    drives: DRIVES,
    ditherMotions: DITHER_MOTIONS,
    mirrors: MIRRORS,
    cellStyles: CELL_STYLES,
    placements: PLACEMENTS,
    componentWorkflow: COMPONENT_WORKFLOW,
    colorMaps: COLOR_MAPS,
    imageBlends: IMAGE_BLENDS,
    palettes: PALETTES,
    formats: FORMATS,
    params: PARAM_DESCRIPTIONS,
    ...(context.appConnected !== undefined ? { appConnected: context.appConnected } : {}),
    ...(context.appUrl !== undefined ? { appUrl: context.appUrl } : {}),
  };
}
