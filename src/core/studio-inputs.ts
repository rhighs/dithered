import * as Schema from "effect/Schema";
import { PlacementSchema } from "./embed.ts";
import {
  FORMAT_SIDE,
  FormatSchema,
  ModeSchema,
  ParamKeySchema,
  ParamsPatchSchema,
  ParamsSchema,
} from "./params.ts";
import { VideoFormatSchema } from "./protocol.ts";

const mode = Schema.optionalKey(ModeSchema);

const text = Schema.optionalKey(Schema.String);

const number = Schema.optionalKey(Schema.Finite);

const flag = Schema.optionalKey(Schema.Boolean);

const formatSide = Schema.optionalKey(
  Schema.Finite.check(Schema.isBetween({ minimum: FORMAT_SIDE.min, maximum: FORMAT_SIDE.max })),
);

const mediaSource = { path: text, dataUrl: text, data: text, mime: text, name: text };

export const SetDesignSchema = Schema.Struct({
  mode,
  params: Schema.optionalKey(ParamsPatchSchema),
  reset: flag,
  format: Schema.optionalKey(
    Schema.Struct({ id: FormatSchema.fields.id, width: formatSide, height: formatSide }),
  ),
  note: text,
});

export type SetDesignInput = typeof SetDesignSchema.Type;

export const RandomizeSchema = Schema.Struct({
  mode,
  seed: number,
  keep: Schema.optionalKey(Schema.Array(ParamKeySchema)),
  note: text,
});

export type RandomizeInput = typeof RandomizeSchema.Type;

export const LoadImageSchema = Schema.Struct({
  ...mediaSource,
  mode,
  extractPalette: number,
  fit: Schema.optionalKey(ParamsSchema.fields.fit),
  colorMap: Schema.optionalKey(ParamsSchema.fields.colorMap),
  imageMix: number,
  imageBlend: Schema.optionalKey(ParamsSchema.fields.imageBlend),
  note: text,
});

export type LoadImageInput = typeof LoadImageSchema.Type;

export const LoadLogoSchema = Schema.Struct({
  ...mediaSource,
  mode,
  size: number,
  tone: number,
  patch: Schema.optionalKey(ParamsPatchSchema),
  note: text,
});

export type LoadLogoInput = typeof LoadLogoSchema.Type;

export const UndoSchema = Schema.Struct({
  steps: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(1))),
  note: text,
});

export type UndoInput = typeof UndoSchema.Type;

export const ExportHtmlSchema = Schema.Struct({
  mode,
  placement: Schema.optionalKey(PlacementSchema),
  page: flag,
  width: number,
  height: number,
});

export type ExportHtmlInput = typeof ExportHtmlSchema.Type;

export const RenderImageSchema = Schema.Struct({
  mode,
  width: number,
  height: number,
  scale: number,
});

export type RenderImageInput = typeof RenderImageSchema.Type;

export const RenderVideoSchema = Schema.Struct({
  mode,
  width: number,
  height: number,
  format: Schema.optionalKey(VideoFormatSchema),
  seconds: number,
  fps: number,
  cycles: number,
  note: text,
});

export type RenderVideoInput = typeof RenderVideoSchema.Type;
