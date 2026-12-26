import * as Schema from "effect/Schema";
import type { FetchImageOptions } from "../core/media.ts";
import { DesignSchema } from "../core/params.ts";
import { DesignResultSchema } from "../core/protocol.ts";
import { StudioMediaSchema } from "../core/studio-model.ts";
import type { StudioBridge } from "./bridge.ts";
import type { ScreenshotOptions } from "./capture.ts";
import { ServerError } from "./errors.ts";
import type { StudioStateStore } from "./state-store.ts";

export type StatusResult = {
  readonly app: "dithered";
  readonly ok: true;
  readonly version: string;
  readonly tabs: number;
  readonly revision: number;
  readonly stateFile: string;
  readonly url: string;
};

export const StateResultSchema = Schema.Struct({
  design: DesignSchema,
  media: StudioMediaSchema,
  revision: Schema.Finite,
});

export type StateResult = typeof StateResultSchema.Type;

export const MediaDesignResultSchema = Schema.Struct({
  ...DesignResultSchema.fields,
  name: Schema.String,
});

export type MediaDesignResult = typeof MediaDesignResultSchema.Type;

export type CaptureFn = (
  html: string,
  width: number,
  height: number,
  scale?: number,
  options?: ScreenshotOptions,
) => Promise<Buffer>;

export type SamplePixelsFn = (dataUrl: string, size?: number) => Promise<Uint8ClampedArray>;

export type DitheredEngineOptions = {
  store: StudioStateStore;
  bridge?: StudioBridge;
  baseUrl?: string;
  version?: string;
  capture?: CaptureFn;
  samplePixels?: SamplePixelsFn;
  fetchOptions?: FetchImageOptions;
};

export function assertRenderDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 8 ||
    height < 8 ||
    width > 4096 ||
    height > 4096
  ) {
    throw new ServerError(
      400,
      "invalid-dimensions",
      "width and height must be integers between 8 and 4096.",
    );
  }
}

export function assertPositiveScale(scale: number): void {
  if (!Number.isFinite(scale) || scale <= 0 || scale > 4) {
    throw new ServerError(400, "invalid-scale", "scale must be a finite number between 0 and 4.");
  }
}
