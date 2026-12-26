import { buildRenderPage } from "../core/embed.ts";
import { type FileResult, VIDEO_DEFAULTS } from "../core/protocol.ts";
import { DEFAULT_AVATAR_EXPORT_SIZE, type StudioState } from "../core/studio-state.ts";
import { assertMode } from "../core/studio-validation.ts";
import type { StudioBridge } from "./bridge.ts";
import {
  assertPositiveScale,
  assertRenderDimensions,
  type CaptureFn,
  type RenderImageInput,
  type RenderVideoInput,
} from "./engine-contract.ts";
import { ServerError } from "./errors.ts";

const VIDEO_TIMEOUT_MS = 15 * 60_000;

export async function renderDesignImage(
  state: StudioState,
  capture: CaptureFn,
  input: RenderImageInput = {},
): Promise<FileResult> {
  if (input.mode !== undefined) {
    assertMode(input.mode);
  }

  if (
    (input.width !== undefined &&
      (typeof input.width !== "number" || !Number.isFinite(input.width))) ||
    (input.height !== undefined &&
      (typeof input.height !== "number" || !Number.isFinite(input.height)))
  ) {
    throw new ServerError(400, "invalid-dimensions", "width and height must be finite numbers.");
  }

  if (input.scale !== undefined && typeof input.scale !== "number") {
    throw new ServerError(400, "invalid-scale", "scale must be a number.");
  }

  const targetMode = input.mode ?? state.design.mode;
  const defaultWidth =
    targetMode === "background" ? state.design.format.width : DEFAULT_AVATAR_EXPORT_SIZE;
  const defaultHeight =
    targetMode === "background" ? state.design.format.height : (input.width ?? defaultWidth);
  const width = Math.round(input.width ?? defaultWidth);
  const height = Math.round(input.height ?? defaultHeight);
  const scale = input.scale ?? 1;

  assertRenderDimensions(width, height);
  assertPositiveScale(scale);

  const params = state.design[targetMode];
  const html = buildRenderPage(params, {
    width,
    height,
    image: params.pattern === "image" ? (state.media.image?.dataUrl ?? null) : null,
    logo: params.logo ? (state.media.logo?.dataUrl ?? null) : null,
  });

  const png = await capture(html, width, height, scale, {
    transparent: params.transparent,
  });

  return {
    mime: "image/png",
    data: png.toString("base64"),
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    bytes: png.byteLength,
  };
}

export async function renderDesignVideo(
  state: StudioState,
  bridge: StudioBridge | undefined,
  baseUrl: string,
  input: RenderVideoInput = {},
): Promise<FileResult> {
  if (!bridge) {
    throw new ServerError(
      409,
      "no-browser-tab",
      `Video rendering requires a connected browser tab for WebCodecs encoding. Start \`dithered serve\` and run \`dithered open\` (or open ${baseUrl} in a browser), then retry.`,
    );
  }

  if (input.mode !== undefined) {
    assertMode(input.mode);
  }

  if (
    (input.width !== undefined &&
      (typeof input.width !== "number" || !Number.isFinite(input.width))) ||
    (input.height !== undefined &&
      (typeof input.height !== "number" || !Number.isFinite(input.height)))
  ) {
    throw new ServerError(400, "invalid-dimensions", "width and height must be finite numbers.");
  }

  const targetMode = input.mode ?? state.design.mode;
  const defaultWidth =
    targetMode === "background" ? state.design.format.width : DEFAULT_AVATAR_EXPORT_SIZE;
  const defaultHeight =
    targetMode === "background" ? state.design.format.height : (input.width ?? defaultWidth);
  const width = Math.round(input.width ?? defaultWidth);
  const height = Math.round(input.height ?? defaultHeight);
  const format = input.format ?? VIDEO_DEFAULTS.format;
  const seconds = input.seconds ?? VIDEO_DEFAULTS.seconds;
  const fps = Math.round(input.fps ?? VIDEO_DEFAULTS.fps);
  const cycles = Math.round(input.cycles ?? VIDEO_DEFAULTS.cycles);

  assertRenderDimensions(width, height);

  if (format !== "mp4" && format !== "webm") {
    throw new ServerError(400, "invalid-format", 'format must be "mp4" or "webm".');
  }

  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 60) {
    throw new ServerError(400, "invalid-seconds", "seconds must be between 1 and 60.");
  }

  if (!Number.isInteger(fps) || fps < 12 || fps > 60) {
    throw new ServerError(400, "invalid-fps", "fps must be an integer between 12 and 60.");
  }

  if (!Number.isInteger(cycles) || cycles < 1 || cycles > 16) {
    throw new ServerError(400, "invalid-cycles", "cycles must be an integer between 1 and 16.");
  }

  return await bridge.requestTab<FileResult>(
    {
      type: "render_video",
      mode: targetMode,
      width,
      height,
      format,
      seconds,
      fps,
      cycles,
    },
    {
      timeoutMs: VIDEO_TIMEOUT_MS,
      ...(input.note !== undefined ? { note: input.note } : {}),
    },
  );
}
