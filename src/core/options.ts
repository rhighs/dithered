import { PLACEMENTS } from "./embed.ts";
import {
  ACCENTS,
  BUTTON_STYLES,
  FONTS,
  type FontPairing,
  LANDING_PRESETS,
  LAYOUTS,
  type LandingPreset,
  PAIRINGS,
  REGION_IDS,
  SECTION_LAYOUTS,
  SHADES,
  SOCIALS,
  WORDMARKS,
} from "./landing/index.ts";
import {
  CELL_STYLES,
  COLOR_MAPS,
  DITHER_MOTIONS,
  DITHERS,
  DRIVES,
  FITS,
  FORMATS,
  INTERACTIONS,
  MIRRORS,
  PALETTES,
  PATTERNS,
  type PalettePreset,
  type Params,
  SHAPES,
} from "./params.ts";
import { PRESETS, type Preset } from "./presets.ts";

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
  fit: "Image pattern: cover crops to fill, contain letterboxes",
  colorMap: "Image pattern: nearest = photo in palette colours, ramp = brightness gradient map",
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
  logoTone: "Where the logo lands on the palette ramp: 0 darkest, 1 lightest",
  logoMix: "How solid the logo is; below 1 the pattern dithers through it",
  logoHalo: "A ring of the opposite tone around the logo, for legibility",
  logoColors: "Keep the logo's own light and dark instead of one flat tone",
  logoX: "Logo centre, frame units (short side = 2)",
  logoY: "Logo vertical centre, frame units (short side = 2)",
};

export type DescribeOptionsContext = {
  appConnected?: boolean;
  appUrl?: string;
};

export type StudioOptions = {
  patterns: typeof PATTERNS;
  dithers: typeof DITHERS;
  shapes: typeof SHAPES;
  fits: typeof FITS;
  presets: Preset[];
  interactions: typeof INTERACTIONS;
  drives: typeof DRIVES;
  ditherMotions: typeof DITHER_MOTIONS;
  mirrors: typeof MIRRORS;
  cellStyles: typeof CELL_STYLES;
  placements: typeof PLACEMENTS;
  componentWorkflow: {
    source: string;
    dimensions: string;
    grid: string;
    transparency: string;
    embed: string;
    accessibility: string;
    assets: string;
    examples: readonly { tool: string; arguments: Record<string, unknown> }[];
  };
  landing: {
    layouts: typeof LAYOUTS;
    sectionLayouts: typeof SECTION_LAYOUTS;
    editableRoots: readonly string[];
    authoring: {
      operations: readonly string[];
      elementChanges: readonly string[];
      discovery: string;
      styling: string;
      variants: string;
      assets: string;
    };
    buttonStyles: typeof BUTTON_STYLES;
    shades: typeof SHADES;
    accents: typeof ACCENTS;
    wordmarks: typeof WORDMARKS;
    presets: {
      id: string;
      name: string;
      background: string;
      layout: LandingPreset["style"]["layout"];
      fonts: LandingPreset["style"]["fonts"];
    }[];
    socials: { id: (typeof SOCIALS)[number]["id"]; label: string }[];
    fonts: string[];
    fontPairings: FontPairing[];
    note: string;
  };
  colorMaps: typeof COLOR_MAPS;
  palettes: PalettePreset[];
  formats: typeof FORMATS;
  params: Readonly<Record<keyof Params, string>>;
  appConnected?: boolean;
  appUrl?: string;
};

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
        preset: "badge-grid",
        format: { id: "custom", width: 96, height: 96 },
        params: { transparent: true, cells: 12 },
        note: "compact neutral badge art",
      },
    },
    {
      tool: "set_design",
      arguments: {
        mode: "background",
        reset: true,
        preset: "loading-loop",
        format: { id: "custom", width: 128, height: 128 },
        params: { transparent: true, cells: 16 },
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
    presets: PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      params: preset.params,
    })),
    interactions: INTERACTIONS,
    drives: DRIVES,
    ditherMotions: DITHER_MOTIONS,
    mirrors: MIRRORS,
    cellStyles: CELL_STYLES,
    placements: PLACEMENTS,
    componentWorkflow: COMPONENT_WORKFLOW,
    landing: {
      layouts: LAYOUTS,
      sectionLayouts: SECTION_LAYOUTS,
      editableRoots: REGION_IDS.map((region) => `page:${region}`),
      authoring: {
        operations: [
          "add",
          "edit",
          "duplicate",
          "remove",
          "move",
          "compose",
          "element",
          "apply-variant",
          "insert-variant",
        ],
        elementChanges: ["text", "html", "attributes", "style", "remove", "insert"],
        discovery:
          "get_landing section:<ordinary section ID or virtual root ID> returns canonical html/css/revision with data-node-id on every element; node:'root' targets wrapper children.",
        styling:
          "Custom HTML is inert; CSS is local to one root, supports :scope/media/grid/flex, and inherits shared typography/tokens. Global rules and selectors escaping a root are rejected.",
        variants:
          "Save named reusable CSS-only layouts or HTML/CSS component templates via variants operations. Library updates do not rewrite existing instances. Full layout application preserves data-content-key content/media slots or fails rather than discarding copy; insertion adds a new component.",
        assets:
          "Composition/variant HTML and CSS, inserted HTML, image src attributes and local style url() values can reference local image files; MCP embeds them before the atomic page update.",
      },
      buttonStyles: BUTTON_STYLES,
      shades: SHADES,
      accents: ACCENTS,
      wordmarks: WORDMARKS,
      presets: LANDING_PRESETS.map((preset) => ({
        id: preset.id,
        name: preset.name,
        background: preset.background,
        layout: preset.style.layout,
        fonts: preset.style.fonts,
      })),
      socials: SOCIALS.map((social) => ({ id: social.id, label: social.label })),
      fonts: Object.keys(FONTS),
      fontPairings: PAIRINGS,
      note: "Listed Google Fonts families use their supported axes/weights; arbitrary family names load regular weight. 'system' uses the platform font. Ambient geometric marks are opt-in (tokens.ambient). All modes use the art recipe's Params.interact as the single pointer control; 'none' disables it.",
    },
    colorMaps: COLOR_MAPS,
    palettes: PALETTES,
    formats: FORMATS,
    params: PARAM_DESCRIPTIONS,
    ...(context.appConnected !== undefined ? { appConnected: context.appConnected } : {}),
    ...(context.appUrl !== undefined ? { appUrl: context.appUrl } : {}),
  };
}
