import { existsSync, lstatSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, resolve, sep } from "node:path";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import { InvalidInput } from "../core/errors.ts";
import {
  type Bounds,
  FORMAT_SIDE,
  FormatSchema,
  ModeSchema,
  PARAM_BOUNDS,
  ParamsSchema,
} from "../core/params.ts";
import type { DesignResult } from "../core/protocol.ts";

export function numberIn({ min, max, int }: Bounds): Schema.Codec<number> {
  const bounds = Schema.isBetween({ minimum: min, maximum: max });
  return int ? Schema.Int.check(bounds) : Schema.Finite.check(bounds);
}

const bounded = (key: keyof typeof PARAM_BOUNDS) => numberIn(PARAM_BOUNDS[key]);

export const modeSchema = Schema.optionalKey(
  ModeSchema.annotate({
    description: "Which tab to act on. Defaults to the current design mode.",
  }),
);

export const noteSchema = Schema.optionalKey(
  Schema.String.check(Schema.isMaxLength(200)).annotate({
    description:
      "One short line on what you are going for, shown live in connected browser tabs beside this step.",
  }),
);

const hexSchema = Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/u));

const { fields } = ParamsSchema;

export const paramsSchema = Schema.Struct({
  pattern: fields.pattern,
  seed: bounded("seed").annotate({ description: "Varies noise, cell layout and light direction" }),
  cells: bounded("cells").annotate({
    description:
      "Cells across the shorter output side; ASCII needs roughly 8 output pixels per cell, so use at most shortSide/8 cells for legibility",
  }),
  scale: bounded("scale").annotate({ description: "Zoom of the pattern; higher = busier" }),
  warp: bounded("warp").annotate({ description: "Noise distortion of the domain" }),
  rotation: bounded("rotation").annotate({ description: "Degrees" }),
  twist: bounded("twist").annotate({ description: "Swirl that grows with distance from centre" }),
  detail: bounded("detail").annotate({ description: "Octaves / ring count / arm count" }),
  phase: bounded("phase").annotate({
    description: "Animation phase in radians; 2pi is one full loop",
  }),
  contrast: bounded("contrast"),
  bias: bounded("bias").annotate({
    description: "Shifts tone toward the dark (-) or light (+) end",
  }),
  gamma: bounded("gamma"),
  vignette: bounded("vignette"),
  ditherMode: fields.ditherMode,
  ditherAmount: bounded("ditherAmount").annotate({
    description: "Spread of dither between palette steps",
  }),
  palette: Schema.mutable(
    Schema.Array(hexSchema).check(Schema.isMinLength(2), Schema.isMaxLength(8)),
  ).annotate({ description: "Ordered dark to light colour ramp" }),
  shift: bounded("shift").annotate({ description: "Rotates palette assignment" }),
  invert: Schema.Boolean,
  shape: fields.shape.annotate({ description: "Avatar mask; backgrounds ignore it" }),
  background: hexSchema.annotate({
    description: "Colour outside the avatar and in pixel or ASCII gaps",
  }),
  transparent: Schema.Boolean.annotate({
    description: "Transparent outside the avatar and in pixel or ASCII gaps",
  }),
  animate: Schema.Boolean.annotate({ description: "Animate the live preview" }),
  speed: bounded("speed").annotate({ description: "Preview animation speed" }),
  fit: fields.fit.annotate({
    description: "Loaded image: cover crops to fill the frame, contain shows all of it",
  }),
  colorMap: fields.colorMap.annotate({
    description:
      "Loaded image: nearest = image in the closest palette colours, ramp = brightness along the palette",
  }),
  imageMix: bounded("imageMix").annotate({
    description:
      "Weight of the loaded image over a procedural pattern: 0 pattern only, 1 full strength; with imageBlend mix, 1 shows the image alone",
  }),
  imageBlend: fields.imageBlend.annotate({
    description: "How the loaded image combines with a procedural pattern",
  }),
  centerX: bounded("centerX").annotate({ description: "Pattern centre offset, frame units" }),
  centerY: bounded("centerY"),
  stretch: bounded("stretch").annotate({
    description: "Anisotropic squash: negative widens, positive heightens",
  }),
  mirror: fields.mirror.annotate({ description: "Fold the pattern for symmetry" }),
  grain: bounded("grain").annotate({ description: "Per-pixel noise before the palette snap" }),
  cellStyle: fields.cellStyle.annotate({
    description: "Square, round dots, diamond, or ASCII characters",
  }),
  cellGap: bounded("cellGap").annotate({
    description: "Inset within each pixel or character cell",
  }),
  interact: fields.interact.annotate({
    description: "Pointer effect in live preview and HTML embed",
  }),
  interactRadius: bounded("interactRadius").annotate({
    description: "Pointer effect radius, frame units",
  }),
  interactStrength: bounded("interactStrength"),
  interactEase: bounded("interactEase").annotate({
    description: "Pointer smoothing: 0 sticks, ~0.9 trails",
  }),
  drive: fields.drive.annotate({
    description: "What drives animation in the embed: time loop or scroll",
  }),
  ditherMotion: fields.ditherMotion.annotate({
    description: "How the dither moves while animating",
  }),
  ditherSpeed: bounded("ditherSpeed").annotate({ description: "Dither motion cycles per loop" }),
  steps: bounded("steps").annotate({
    description: "Hold frames: 0 smooth, 6-16 choppy sprite feel",
  }),
  logo: Schema.Boolean.annotate({
    description: "Show the logo loaded with load_logo, dithered into the pattern",
  }),
  logoSize: bounded("logoSize").annotate({
    description: "Logo longer side as share of frame short side",
  }),
  logoTone: bounded("logoTone").annotate({
    description:
      "Logo position on palette ramp: 0 darkest, 1 lightest; scales own shading when logoColors is on",
  }),
  logoMix: bounded("logoMix").annotate({
    description: "Logo solidity; below 1 the pattern dithers through",
  }),
  logoHalo: bounded("logoHalo").annotate({ description: "Ring of opposite tone around the logo" }),
  logoColors: Schema.Boolean.annotate({
    description: "Keep the logo's own light and dark instead of flat tone",
  }),
  logoX: bounded("logoX").annotate({ description: "Logo centre X, frame units" }),
  logoY: bounded("logoY").annotate({ description: "Logo centre Y, frame units" }),
}).mapFields(Struct.map(Schema.optionalKey));

const formatSide = Schema.optionalKey(
  numberIn(FORMAT_SIDE).annotate({ description: "Only for id 'custom'" }),
);

export const formatInputSchema = Schema.optionalKey(
  Schema.Struct({ id: FormatSchema.fields.id, width: formatSide, height: formatSide }).annotate({
    description:
      "Output dimensions in background mode; choose custom for badges, icons, loading loops and component art",
  }),
);

const side = Schema.optionalKey(numberIn({ min: 8, max: 4096, int: true }));

export const sizeSchema = { width: side, height: side };

export function defaultOutDir(override?: string): string {
  return (
    override ??
    process.env["DITHERED_OUT_DIR"] ??
    process.env["DITHER_OUT_DIR"] ??
    resolve(homedir(), "Downloads")
  );
}

function isInside(dir: string, path: string): boolean {
  return path !== dir && path.startsWith(dir.endsWith(sep) ? dir : dir + sep);
}

export function resolveOutPath(
  path: string | undefined,
  fallback: string,
  outDir: string,
  options: { confineToOutDir?: boolean } = {},
): string {
  const raw = path ?? fallback;
  if (raw.includes("\0")) {
    throw new InvalidInput({ message: "Output path cannot contain null bytes." });
  }

  const root = resolve(outDir.replace(/^~(?=\/)/, homedir()));
  const expanded = raw.replace(/^~(?=\/)/, homedir());
  const target = isAbsolute(expanded) ? resolve(expanded) : resolve(root, expanded);

  if ((options.confineToOutDir || !isAbsolute(expanded)) && !isInside(root, target)) {
    throw new InvalidInput({ message: `Output path must stay inside ${root}.` });
  }

  if (options.confineToOutDir) {
    if (existsSync(root)) {
      const realRoot = realpathSync(root);
      let cursor = dirname(target);

      while (!existsSync(cursor)) {
        const parent = dirname(cursor);
        if (parent === cursor) {
          break;
        }

        cursor = parent;
      }

      if (existsSync(cursor)) {
        const realCursor = realpathSync(cursor);
        if (realCursor !== realRoot && !isInside(realRoot, realCursor)) {
          throw new InvalidInput({ message: `Output path must stay inside ${root}.` });
        }
      }

      if (existsSync(target) && lstatSync(target).isSymbolicLink()) {
        throw new InvalidInput({
          message: `Output path cannot overwrite a symbolic link inside ${root}.`,
        });
      }
    }
  }

  return target;
}

export function designSummary(result: DesignResult): string {
  const params = result.design[result.design.mode];
  const where =
    result.design.mode === "background"
      ? ` at ${result.design.format.width}x${result.design.format.height} (${result.design.format.id})`
      : "";

  return `${result.design.mode}${where}: ${params.pattern}, seed ${params.seed}, ${params.cells} cells, ${params.ditherMode}, palette ${params.palette.join(" ")}\nOpen: ${result.url}`;
}
