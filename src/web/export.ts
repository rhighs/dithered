import { EncodeError, errorMessage, RenderError } from "../core/errors.ts";
import type { Params } from "../core/params.ts";
import { VIDEO_DEFAULTS, type VideoFormat, type VideoOptions } from "../core/protocol.ts";
import { Renderer } from "./renderer.ts";

export { VIDEO_DEFAULTS, type VideoFormat, type VideoOptions };

let sharedExporter: Renderer | null = null;

export function exportRenderer(): Renderer {
  sharedExporter ??= new Renderer(document.createElement("canvas"));
  return sharedExporter;
}

let renderQueue: Promise<unknown> = Promise.resolve();

export function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = renderQueue.then(job, job);
  renderQueue = run.catch(() => undefined);
  return run;
}

function releaseCanvas(renderer: Pick<Renderer, "canvas">): void {
  renderer.canvas.width = 1;
  renderer.canvas.height = 1;
}

export async function renderPng(
  renderer: Renderer,
  params: Params,
  width: number,
  height: number,
  phase: number,
): Promise<Blob> {
  try {
    renderer.renderExact(params, width, height, phase);

    return await new Promise((resolve, reject) => {
      renderer.canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new RenderError({ message: "png: canvas produced no data" })),
        "image/png",
      );
    });
  } finally {
    releaseCanvas(renderer);
  }
}

export type RenderedFile = { blob: Blob; width: number; height: number };

export function videoSize(width: number, height: number): { width: number; height: number } {
  return { width: width - (width % 2), height: height - (height % 2) };
}

async function encodeVideo(
  renderer: Pick<Renderer, "canvas" | "renderExact" | "holdMedia">,
  params: Params,
  requestedWidth: number,
  requestedHeight: number,
  options: VideoOptions,
  onProgress?: (done: number) => void,
  signal?: AbortSignal,
): Promise<RenderedFile> {
  if (typeof VideoEncoder === "undefined") {
    throw new EncodeError({
      message:
        "Video export needs WebCodecs, which is not available here. Open the studio over HTTPS or on localhost in a current browser.",
    });
  }

  const { width, height } = videoSize(requestedWidth, requestedHeight);
  const {
    BufferTarget,
    CanvasSource,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    WebMOutputFormat,
    canEncodeVideo,
  } = await import("mediabunny");

  const { format, fps } = options;
  const codec = format === "mp4" ? "avc" : "vp9";
  const encoding = { width, height, quality: QUALITY_HIGH, frameRate: fps };
  if (!(await canEncodeVideo(codec, encoding))) {
    throw new EncodeError({
      message: `This browser can't encode ${format.toUpperCase()} at ${width}×${height} and ${fps} fps. Try ${format === "mp4" ? "WebM or " : ""}a smaller size.`,
    });
  }

  const output = new Output({
    format:
      format === "mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });

  try {
    const source = new CanvasSource(renderer.canvas, {
      codec,
      quality: QUALITY_HIGH,
      keyFrameInterval: 1,
    });

    output.addVideoTrack(source, { frameRate: fps });
    await output.start();

    const frames = Math.max(1, Math.round(options.seconds * fps));
    const step = 1 / fps;

    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();
      const phase = params.phase + (Math.PI * 2 * options.cycles * i) / frames;
      renderer.renderExact(params, width, height, phase);
      renderer.holdMedia(true);
      await source.add(i * step, step);
      onProgress?.((i + 1) / frames);
    }

    signal?.throwIfAborted();
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  } finally {
    renderer.holdMedia(false);
    releaseCanvas(renderer);
  }

  signal?.throwIfAborted();
  const { buffer } = output.target;
  if (!buffer) {
    throw new EncodeError({ message: "video: encoder produced no data" });
  }

  const type = format === "mp4" ? "video/mp4" : "video/webm";
  return { blob: new Blob([buffer], { type }), width, height };
}

export async function renderVideo(
  renderer: Pick<Renderer, "canvas" | "renderExact" | "holdMedia">,
  params: Params,
  width: number,
  height: number,
  options: VideoOptions,
  onProgress?: (done: number) => void,
  signal?: AbortSignal,
): Promise<RenderedFile> {
  try {
    return await encodeVideo(renderer, params, width, height, options, onProgress, signal);
  } catch (error) {
    if (signal?.aborted || error instanceof EncodeError || error instanceof RenderError) {
      throw error;
    }

    throw new EncodeError({
      message: `Could not encode the video: ${errorMessage(error)}`,
      cause: error,
    });
  }
}

const DOWNLOAD_URL_MS = 60_000;

export function download(blob: Blob, name: string): void {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), DOWNLOAD_URL_MS);
}

export function fileName(params: Params, width: number, height: number, ext: string): string {
  return `dither-${params.pattern}-${params.seed}-${width}x${height}.${ext}`;
}
