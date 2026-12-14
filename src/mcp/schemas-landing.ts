import { z } from "zod";
import {
  ACCENTS,
  BUTTON_STYLES,
  COMPONENTS,
  LAYOUTS,
  SECTION_LAYOUTS,
  SHADES,
  SOCIALS,
  WORDMARKS,
} from "../core/landing/index.ts";
import { exactPartial, hexSchema, ids } from "./schemas.ts";

const linkSchema = z.object({ label: z.string().max(60), href: z.string().max(500) }).strict();

export const sectionIdSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9_-]+$/);

export const rootIdSchema = z.union([
  sectionIdSchema,
  z.enum([
    "page:header",
    "page:hero",
    "page:footer",
    "page:wordmark",
    "page:corner1",
    "page:corner2",
  ]),
]);

const markupSchema = z.string().max(16_000_000);

const localCssSchema = z
  .string()
  .max(40_000)
  .describe(
    "Local CSS scoped to this root; :scope targets its wrapper. Inherits page fonts/tokens (--fg, --muted, --accent, --display, --body, --mono) unless explicitly overridden. Global rules and escaping selectors are rejected.",
  );

const compositionSchema = z.object({ html: markupSchema, css: localCssSchema }).strict();

export const sectionVariantSchema = z
  .object({
    id: sectionIdSchema,
    name: z.string().min(1).max(120),
    html: markupSchema
      .exactOptional()
      .describe(
        "Omit for a CSS-only layout; include a component template for insertion or a layout with data-content-key slots to preserve existing copy/media.",
      ),
    css: localCssSchema,
  })
  .strict();

export const variantOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), variant: sectionVariantSchema }).strict(),
  z.object({ op: z.literal("remove"), id: sectionIdSchema }).strict(),
]);

const elementValuesSchema = z.record(
  z.string().min(1).max(200),
  z.string().max(16_000_000).nullable(),
);

const elementStylesSchema = z.record(z.string().min(1).max(200), z.string().max(40_000).nullable());

const insertionSchema = z.enum(["before", "after", "start", "end"]);

const elementChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), value: markupSchema }).strict(),
  z.object({ kind: z.literal("html"), html: markupSchema }).strict(),
  z.object({ kind: z.literal("attributes"), values: elementValuesSchema }).strict(),
  z.object({ kind: z.literal("style"), values: elementStylesSchema }).strict(),
  z.object({ kind: z.literal("remove") }).strict(),
  z.object({ kind: z.literal("insert"), where: insertionSchema, html: markupSchema }).strict(),
]);

const sectionFieldShape = {
  layout: z.enum(ids(SECTION_LAYOUTS)),
  headline: z.string().max(240),
  body: z.string().max(6000),
  image: z
    .string()
    .max(16_000_000)
    .describe(
      "Image URL, data URL, or local file path; empty keeps the section copy-only. Composition HTML can contain any number of images.",
    ),
  alt: z.string().max(500),
  items: z
    .array(z.object({ headline: z.string().max(240), body: z.string().max(3000) }).strict())
    .max(12),
  composition: compositionSchema
    .exactOptional()
    .describe(
      "Canonical custom HTML/CSS, including html:'' for an intentionally empty root. Generated fields no longer compete with it.",
    ),
  variant: sectionIdSchema.exactOptional(),
};

const sectionFieldsSchema = z.object(sectionFieldShape);

const sectionPatchSchema = exactPartial(sectionFieldShape).strict();

export const sectionOperationSchema = z.discriminatedUnion("op", [
  z
    .object({
      op: z.literal("add"),
      layout: z.enum(ids(SECTION_LAYOUTS)),
      after: sectionIdSchema.exactOptional(),
      patch: sectionPatchSchema.exactOptional(),
    })
    .strict(),
  z.object({ op: z.literal("edit"), id: sectionIdSchema, patch: sectionPatchSchema }).strict(),
  z.object({ op: z.literal("duplicate"), id: sectionIdSchema }).strict(),
  z.object({ op: z.literal("remove"), id: sectionIdSchema }).strict(),
  z
    .object({ op: z.literal("move"), id: sectionIdSchema, to: z.number().int().min(0).max(63) })
    .strict(),
  z
    .object({
      op: z.literal("compose"),
      id: rootIdSchema,
      html: markupSchema,
      css: localCssSchema.exactOptional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("element"),
      id: rootIdSchema,
      node: z.string().min(1).max(200),
      change: elementChangeSchema,
    })
    .strict(),
  z.object({ op: z.literal("apply-variant"), id: rootIdSchema, variant: sectionIdSchema }).strict(),
  z
    .object({
      op: z.literal("insert-variant"),
      id: rootIdSchema,
      node: z.string().min(1).max(200).exactOptional(),
      variant: sectionIdSchema,
      where: insertionSchema.exactOptional(),
    })
    .strict(),
]);

export const landingPatchSchema = exactPartial({
  layout: z
    .enum(ids(LAYOUTS))
    .describe(LAYOUTS.map((entry) => `${entry.id}: ${entry.hint}`).join("; ")),
  brand: z.string().max(60),
  mark: z
    .string()
    .max(4_000_000)
    .describe(
      "Logo: inline <svg> markup, HTTP(S) image URL or image data URL; '' uses the default pixel mark, 'none' removes it",
    ),
  nav: z.array(linkSchema).max(4).describe("Pill links top-right"),
  eyebrow: z.string().max(120).describe("Small mono label above the headline"),
  headline: z
    .string()
    .max(240)
    .describe("Wrap words in *stars* for the accent colour; newline breaks the line."),
  sub: z.string().max(600).describe("One or two sentences under the headline"),
  ctas: z
    .array(linkSchema.extend({ kind: z.enum(["primary", "secondary"]) }))
    .max(3)
    .describe("Buttons; one primary is usual"),
  note: z.string().max(120).describe("Status line beside the buttons"),
  socials: z
    .array(z.object({ kind: z.enum(ids(SOCIALS)), href: z.string().max(500) }).strict())
    .max(8),
  footer: z.string().max(200),
  corners: z
    .tuple([z.string().max(80), z.string().max(80)])
    .describe("Two mono corner labels, top-right and bottom-right; '' hides one"),
  sections: z
    .array(sectionFieldsSchema.extend({ id: sectionIdSchema }).strict())
    .max(64)
    .describe("Whole section-list replacement. Prefer sections operations by stable ID."),
  regions: z
    .object({
      header: compositionSchema.exactOptional(),
      hero: compositionSchema.exactOptional(),
      footer: compositionSchema.exactOptional(),
      wordmark: compositionSchema.exactOptional(),
      corner1: compositionSchema.exactOptional(),
      corner2: compositionSchema.exactOptional(),
    })
    .strict()
    .describe("Explicit canonical content for virtual page regions."),
  sectionVariants: z.array(sectionVariantSchema).max(128),
  fonts: exactPartial({
    display: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-zA-Z0-9 -]+$/),
    body: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-zA-Z0-9 -]+$/),
    mono: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-zA-Z0-9 -]+$/),
  })
    .strict()
    .describe("Google Fonts family names, or 'system'"),
  tokens: exactPartial({
    fg: hexSchema,
    muted: hexSchema,
    accent: hexSchema,
    accentFg: hexSchema.describe("Text on accent-coloured buttons"),
    ink: hexSchema.describe("Shade and page colour"),
    shade: z.enum(ids(SHADES)).describe("Scrim over the art so copy reads"),
    shadeStrength: z.number().min(0).max(1),
    radius: z.number().min(0).max(40),
    buttonStyle: z.enum(ids(BUTTON_STYLES)),
    headlineScale: z.number().min(0.5).max(2),
    headlineWeight: z.number().min(100).max(900),
    tracking: z.number().min(-0.12).max(0.3),
    uppercase: z.boolean(),
    italicAccent: z.boolean(),
    accentStyle: z
      .enum(ids(ACCENTS))
      .describe(ACCENTS.map((entry) => `${entry.id}: ${entry.hint}`).join("; ")),
    wordmark: z
      .enum(ids(WORDMARKS))
      .describe(WORDMARKS.map((entry) => `${entry.id}: ${entry.hint}`).join("; ")),
    ambient: z.boolean().describe("Opt-in drifting geometric marks; off by default"),
  }).strict(),
  css: z.string().max(40_000).describe("Extra CSS after the generated styles"),
  html: z
    .string()
    .max(16_000_000)
    .describe("Custom page HTML replacing generated hero and sections"),
  hidden: z.array(z.enum(ids(COMPONENTS))),
  place: z.partialRecord(
    z.enum(ids(COMPONENTS)),
    z
      .object({
        x: z.number().min(-0.2).max(1.2),
        y: z.number().min(-0.2).max(1.2),
        ax: z.number().min(0).max(1),
        ay: z.number().min(0).max(1),
        w: z.number().min(0.05).max(1).exactOptional(),
      })
      .strict(),
  ),
  title: z.string().max(120),
  description: z.string().max(300),
}).strict();
