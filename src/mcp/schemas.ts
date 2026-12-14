import { existsSync, lstatSync, realpathSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, resolve, sep } from "node:path";
import { z } from "zod";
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
  PATTERNS,
  SHAPES,
} from "../core/params.ts";
import type { DesignResult, FileResult, LandingResult } from "../core/protocol.ts";

export function ids<T extends readonly { id: string }[]>(
  list: T,
): [T[number]["id"], ...T[number]["id"][]] {
  return list.map((item) => item.id) as [T[number]["id"], ...T[number]["id"][]];
}

export function exactPartial<S extends Record<string, z.ZodType>>(
  shape: S,
): z.ZodObject<{ [K in keyof S]: z.ZodExactOptional<S[K]> }> {
  const entries = Object.entries(shape).map(([key, schema]) => [key, z.exactOptional(schema)]);
  return z.object(Object.fromEntries(entries) as { [K in keyof S]: z.ZodExactOptional<S[K]> });
}

export type DefinedProperties<T> = {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
} & {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K];
};

export function omitUndefined<T extends Record<string, unknown>>(obj: T): DefinedProperties<T> {
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }

  return out as DefinedProperties<T>;
}

export const modeSchema = z
  .enum(["avatar", "background"])
  .exactOptional()
  .describe("Which tab to act on. Defaults to the current design mode.");

export const noteSchema = z
  .string()
  .max(200)
  .exactOptional()
  .describe(
    "One short line on what you are going for, shown live in connected browser tabs beside this step.",
  );

export const hexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a #rrggbb colour");

export const paramsSchema = exactPartial({
  pattern: z.enum(ids(PATTERNS)),
  seed: z.number().int().min(0).max(999).describe("Varies noise, cell layout and light direction"),
  cells: z
    .number()
    .int()
    .min(4)
    .max(512)
    .describe(
      "Cells across the shorter output side; ASCII needs roughly 8 output pixels per cell, so use at most shortSide/8 cells for legibility",
    ),
  scale: z.number().min(0.05).max(12).describe("Zoom of the pattern; higher = busier"),
  warp: z.number().min(0).max(4).describe("Noise distortion of the domain"),
  rotation: z.number().min(-360).max(360).describe("Degrees"),
  twist: z.number().min(-6).max(6).describe("Swirl that grows with distance from centre"),
  detail: z.number().int().min(1).max(8).describe("Octaves / ring count / arm count"),
  phase: z.number().min(0).max(100).describe("Animation phase in radians; 2pi is one full loop"),
  contrast: z.number().min(0).max(5),
  bias: z.number().min(-1).max(1).describe("Shifts tone toward the dark (-) or light (+) end"),
  gamma: z.number().min(0.1).max(5),
  vignette: z.number().min(0).max(1),
  ditherMode: z.enum(ids(DITHERS)),
  ditherAmount: z.number().min(0).max(4).describe("Spread of dither between palette steps"),
  palette: z.array(hexSchema).min(2).max(8).describe("Ordered dark to light colour ramp"),
  shift: z.number().int().min(0).max(7).describe("Rotates palette assignment"),
  invert: z.boolean(),
  shape: z.enum(ids(SHAPES)).describe("Avatar mask; backgrounds ignore it"),
  background: hexSchema.describe("Colour outside the avatar and in pixel or ASCII gaps"),
  transparent: z.boolean().describe("Transparent outside the avatar and in pixel or ASCII gaps"),
  animate: z.boolean().describe("Animate the live preview"),
  speed: z.number().min(0).max(8).describe("Preview animation speed"),
  fit: z.enum(ids(FITS)).describe("Image pattern: cover crops to fill, contain letterboxes"),
  colorMap: z
    .enum(ids(COLOR_MAPS))
    .describe("Image pattern: nearest = photo in palette colours, ramp = luminance gradient map"),
  centerX: z.number().min(-3).max(3).describe("Pattern centre offset, frame units"),
  centerY: z.number().min(-3).max(3),
  stretch: z
    .number()
    .min(-2)
    .max(2)
    .describe("Anisotropic squash: negative widens, positive heightens"),
  mirror: z.enum(ids(MIRRORS)).describe("Fold the pattern for symmetry"),
  grain: z.number().min(0).max(1).describe("Per-pixel noise before the palette snap"),
  cellStyle: z.enum(ids(CELL_STYLES)).describe("Square, round dots, diamond, or ASCII characters"),
  cellGap: z.number().min(0).max(0.9).describe("Inset within each pixel or character cell"),
  interact: z.enum(ids(INTERACTIONS)).describe("Pointer effect in live preview and HTML embed"),
  interactRadius: z.number().min(0.05).max(3).describe("Pointer effect radius, frame units"),
  interactStrength: z.number().min(0).max(3),
  interactEase: z.number().min(0).max(0.99).describe("Pointer smoothing: 0 sticks, ~0.9 trails"),
  drive: z.enum(ids(DRIVES)).describe("What drives animation in the embed: time loop or scroll"),
  ditherMotion: z.enum(ids(DITHER_MOTIONS)).describe("How the dither moves while animating"),
  ditherSpeed: z.number().int().min(1).max(8).describe("Dither motion cycles per loop"),
  steps: z
    .number()
    .int()
    .min(0)
    .max(120)
    .describe("Hold frames: 0 smooth, 6-16 choppy sprite feel"),
  logo: z.boolean().describe("Show the logo loaded with load_logo, dithered into the pattern"),
  logoSize: z.number().min(0.05).max(2).describe("Logo longer side as share of frame short side"),
  logoTone: z
    .number()
    .min(0)
    .max(1)
    .describe("Logo position on palette ramp: 0 darkest, 1 lightest"),
  logoMix: z.number().min(0).max(1).describe("Logo solidity; below 1 the pattern dithers through"),
  logoHalo: z.number().min(0).max(1).describe("Ring of opposite tone around the logo"),
  logoColors: z.boolean().describe("Keep the logo's own light and dark instead of flat tone"),
  logoX: z.number().min(-2).max(2).describe("Logo centre X, frame units"),
  logoY: z.number().min(-2).max(2).describe("Logo centre Y, frame units"),
});

export const formatInputSchema = z
  .object({
    id: z.enum(ids(FORMATS)),
    width: z.number().int().min(16).max(4096).exactOptional().describe("Only for id 'custom'"),
    height: z.number().int().min(16).max(4096).exactOptional().describe("Only for id 'custom'"),
  })
  .exactOptional()
  .describe(
    "Output dimensions in background mode; choose custom for badges, icons, loading loops and component art",
  );

export const sizeSchema = {
  width: z.number().int().min(8).max(4096).exactOptional(),
  height: z.number().int().min(8).max(4096).exactOptional(),
};

export function defaultOutDir(override?: string): string {
  return (
    override ??
    process.env["DITHERED_OUT_DIR"] ??
    process.env["DITHER_OUT_DIR"] ??
    resolve(homedir(), "Downloads")
  );
}

export function resolveOutPath(
  path: string | undefined,
  fallback: string,
  outDir: string,
  options: { confineToOutDir?: boolean } = {},
): string {
  const raw = path ?? fallback;
  if (raw.includes("\0")) {
    throw new Error("Output path cannot contain null bytes.");
  }

  const root = resolve(outDir.replace(/^~(?=\/)/, homedir()));
  const expanded = raw.replace(/^~(?=\/)/, homedir());
  const target = isAbsolute(expanded) ? resolve(expanded) : resolve(root, expanded);

  if (options.confineToOutDir) {
    if (!target.startsWith(root + sep)) {
      throw new Error(`Output path must stay inside ${root}.`);
    }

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
        if (realCursor !== realRoot && !realCursor.startsWith(realRoot + sep)) {
          throw new Error(`Output path must stay inside ${root}.`);
        }
      }

      if (existsSync(target) && lstatSync(target).isSymbolicLink()) {
        throw new Error(`Output path cannot overwrite a symbolic link inside ${root}.`);
      }
    }
  }

  return target;
}

export async function saveBase64File(path: string, file: FileResult): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(file.data, "base64"));
}

export function jsonToolResult(value: unknown): {
  content: [{ type: "text"; text: string }];
} {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

export function designSummary(result: DesignResult): string {
  const params = result.design[result.design.mode];
  const where =
    result.design.mode === "background"
      ? ` at ${result.design.format.width}x${result.design.format.height} (${result.design.format.id})`
      : "";

  return `${result.design.mode}${where}: ${params.pattern}, seed ${params.seed}, ${params.cells} cells, ${params.ditherMode}, palette ${params.palette.join(" ")}\nOpen: ${result.url}`;
}

export function landingSummary(result: LandingResult): string {
  const landing = result.landing;
  const roots = [
    "page:header",
    "page:hero",
    "page:footer",
    "page:wordmark",
    "page:corner1",
    "page:corner2",
    ...landing.sections.map((section) => section.id),
  ];

  return [
    `Landing page: ${landing.layout} layout over the ${result.background.pattern} background (${result.background.width}x${result.background.height}).`,
    `Headline: ${JSON.stringify(landing.headline)} | fonts ${landing.fonts.display} / ${landing.fonts.body} / ${landing.fonts.mono} | accent ${landing.tokens.accent} | buttons ${landing.tokens.buttonStyle} | shade ${landing.tokens.shade} ${landing.tokens.shadeStrength}`,
    ...landing.sections.map(
      (section, index) =>
        `Section ${index}: ${section.id} | ${section.layout}${section.composition !== undefined ? " | custom composition" : ""}${section.variant ? ` | variant ${section.variant}` : ""} | ${JSON.stringify(section.headline)}`,
    ),
    `Editable roots: ${roots.join(", ")}. Use get_landing section:<id> for canonical HTML/CSS/revision and node IDs.`,
    `Reusable variants: ${landing.sectionVariants.length > 0 ? landing.sectionVariants.map((variant) => variant.id).join(", ") : "none"}.`,
  ].join("\n");
}
