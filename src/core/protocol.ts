import * as Schema from "effect/Schema";
import { JsonObject } from "./decode.ts";
import { PlacementSchema } from "./embed.ts";
import { type Design, DesignSchema, ModeSchema } from "./params.ts";
import { MediaAssetSchema, StudioMediaSchema } from "./studio-model.ts";

export const VideoFormatSchema = Schema.Literals(["mp4", "webm"]);

export type VideoFormat = typeof VideoFormatSchema.Type;

const VideoOptionsSchema = Schema.Struct({
  format: VideoFormatSchema,
  seconds: Schema.Finite,
  fps: Schema.Finite,
  cycles: Schema.Finite,
});

export type VideoOptions = typeof VideoOptionsSchema.Type;

export const VIDEO_DEFAULTS: VideoOptions = {
  format: "mp4",
  seconds: 6,
  fps: 30,
  cycles: 1,
};

export const MediaKindSchema = Schema.Literals(["image", "logo"]);

export type MediaKind = typeof MediaKindSchema.Type;

export const HealthSchema = Schema.Struct({
  app: Schema.Literal("dithered"),
  ok: Schema.Literal(true),
});

export const DesignResultSchema = Schema.Struct({ design: DesignSchema, url: Schema.String });

export type DesignResult = typeof DesignResultSchema.Type;

export const FileResultSchema = Schema.Struct({
  mime: Schema.String,
  data: Schema.String,
  width: Schema.Finite,
  height: Schema.Finite,
  bytes: Schema.Finite,
});

export type FileResult = typeof FileResultSchema.Type;

export const HtmlResultSchema = Schema.Struct({
  html: Schema.String,
  placement: PlacementSchema,
  width: Schema.Finite,
  height: Schema.Finite,
});

export type HtmlResult = typeof HtmlResultSchema.Type;

const RenderVideoRequestSchema = Schema.Struct({
  type: Schema.Literal("render_video"),
  mode: ModeSchema,
  width: Schema.Finite,
  height: Schema.Finite,
  ...VideoOptionsSchema.fields,
});

export type RenderVideoRequest = typeof RenderVideoRequestSchema.Type;

const EnvelopeSchema = Schema.Struct({
  id: Schema.Finite,
  request: RenderVideoRequestSchema,
  note: Schema.optionalKey(Schema.String),
});

export type Envelope = typeof EnvelopeSchema.Type;

const NoticeSchema = Schema.Struct({
  notice: Schema.String,
  level: Schema.Literals(["ok", "error"]),
});

export type Notice = typeof NoticeSchema.Type;

const StateSyncSchema = Schema.Struct({
  type: Schema.Literal("state_sync"),
  revision: Schema.Finite,
  design: DesignSchema,
  media: StudioMediaSchema,
  note: Schema.optionalKey(Schema.String),
});

export type StateSyncMessage = typeof StateSyncSchema.Type;

export const ServerMessageSchema = Schema.Union([EnvelopeSchema, NoticeSchema, StateSyncSchema]);

export type ServerToTabMessage = typeof ServerMessageSchema.Type;

export const StatePushSchema = Schema.Struct({
  type: Schema.Literal("state_push"),
  design: Schema.optionalKey(JsonObject),
  media: Schema.optionalKey(
    Schema.Struct({
      image: Schema.optionalKey(Schema.NullOr(MediaAssetSchema)),
      logo: Schema.optionalKey(Schema.NullOr(MediaAssetSchema)),
    }),
  ),
});

export type StatePush = typeof StatePushSchema.Type;

export type StatePushMessage = StatePush & { readonly design?: Design };

export const ReplySchema = Schema.Union([
  Schema.Struct({ id: Schema.Finite, ok: Schema.Literal(true), result: FileResultSchema }),
  Schema.Struct({ id: Schema.Finite, ok: Schema.Literal(false), error: Schema.String }),
]);

export type Reply = typeof ReplySchema.Type;

export type Hello = { readonly hello: "dither"; readonly url: string };
