import type { Landing } from "../core/landing/index.ts";
import type { FetchImageOptions } from "../core/media.ts";
import {
  BACKGROUND_DEFAULTS,
  type ColorMapId,
  DEFAULTS,
  type Design,
  type FitId,
  FORMATS,
  formatOf,
  type Mode,
  type Params,
  sanitize,
} from "../core/params.ts";
import type { DesignResult, VideoFormat } from "../core/protocol.ts";
import type { StudioState } from "../core/studio-state.ts";
import type { StudioBridge } from "./bridge.ts";
import type { ScreenshotOptions } from "./capture.ts";
import { ServerError } from "./errors.ts";
import type { StudioStateStore } from "./state-store.ts";

export const LANDING_DEVICES = {
  desktop: [1440, 900],
  laptop: [1280, 720],
  mobile: [390, 844],
} as const;

export type LandingDevice = keyof typeof LANDING_DEVICES;

export type StatusResult = {
  readonly app: "dithered";
  readonly ok: true;
  readonly version: string;
  readonly tabs: number;
  readonly revision: number;
  readonly stateFile: string;
  readonly url: string;
};

export type StateResult = {
  readonly design: Design;
  readonly landing: Landing;
  readonly media: StudioState["media"];
  readonly revision: number;
};

export type MediaSourceSpec =
  | { path: string; data?: undefined; mime?: undefined; dataUrl?: undefined; name?: string }
  | { data: string; mime: string; name?: string; path?: undefined; dataUrl?: undefined }
  | { dataUrl: string; name?: string; path?: undefined; data?: undefined; mime?: undefined };

export type LoadImageInput = MediaSourceSpec & {
  mode?: Mode;
  extractPalette?: number;
  fit?: FitId;
  colorMap?: ColorMapId;
  note?: string;
};

export type LoadLogoInput = MediaSourceSpec & {
  mode?: Mode;
  size?: number;
  tone?: number;
  patch?: Partial<Params>;
  note?: string;
};

export type MediaDesignResult = DesignResult & { readonly name: string };

export type RenderImageInput = {
  mode?: Mode;
  width?: number;
  height?: number;
  scale?: number;
};

export type RenderVideoInput = {
  mode?: Mode;
  width?: number;
  height?: number;
  format?: VideoFormat;
  seconds?: number;
  fps?: number;
  cycles?: number;
  note?: string;
};

export type RenderLandingInput = {
  device?: LandingDevice;
  devices?: readonly LandingDevice[];
  width?: number;
  height?: number;
  scale?: number;
  fullPage?: boolean;
  section?: string;
};

export type RenderedLandingImage = {
  readonly device?: LandingDevice;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly fullPage: boolean;
  readonly section?: string;
  readonly mime: "image/png";
  readonly data: string;
  readonly bytes: number;
};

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

export function sanitizePushedDesign(current: Design, incoming: Design): Design {
  const matched = FORMATS.find((entry) => entry.id === incoming.format.id);
  const format = matched ? formatOf(matched.id, incoming.format) : current.format;

  return {
    mode: incoming.mode === "background" ? "background" : "avatar",
    avatar: sanitize(incoming.avatar, DEFAULTS),
    background: sanitize(incoming.background, BACKGROUND_DEFAULTS),
    format,
  };
}
