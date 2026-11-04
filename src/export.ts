import { desktop, saveFile } from "./desktop.ts";
import type { Params } from "./params.ts";
import type { Renderer } from "./shader.ts";

/* Exports draw on whatever renderer they are given, at the exact output size,
   so the file never depends on how big the preview happens to be. */

export type VideoFormat = "mp4" | "webm";

export type VideoOptions = {
  format: VideoFormat;
  seconds: number;
  fps: number;
  /** How many full animation cycles the clip holds. Whole numbers loop seamlessly. */
  cycles: number;
};

export const VIDEO_DEFAULTS: VideoOptions = { format: "mp4", seconds: 6, fps: 30, cycles: 1 };

export async function renderPng(r: Renderer, params: Params, width: number, height: number, phase: number): Promise<Blob> {
  r.render(params, width, height, phase);
  return new Promise((resolve, reject) => {
    r.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png: canvas produced no data"))), "image/png");
  });
}

/**
 * Encode a seamless loop: frame `i` sits at phase `phase + 2π·cycles·i/frames`,
 * so the frame after the last is the first again. Frames are encoded one by
 * one with WebCodecs, never in real time, so a 4K clip just takes longer.
 */
export async function renderVideo(
  r: Renderer,
  params: Params,
  width: number,
  height: number,
  options: VideoOptions,
  onProgress?: (done: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  // H.264 and VP9 both want even sides.
  const w = width - (width % 2);
  const h = height - (height % 2);
  // The encoder is the bulk of the bundle; most sessions never export video.
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, canEncodeVideo } = await import("mediabunny");
  const codec = options.format === "mp4" ? "avc" : "vp9";
  if (!(await canEncodeVideo(codec, { width: w, height: h }))) {
    throw new Error(`This browser can't encode ${options.format.toUpperCase()} at ${w}×${h}. Try WebM or a smaller size.`);
  }

  const output = new Output({
    format: options.format === "mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  // Painting the first frame sizes the canvas before the source reads it.
  r.render(params, w, h, params.phase);
  const source = new CanvasSource(r.canvas, { codec, quality: QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: options.fps });
  await output.start();

  const frames = Math.max(1, Math.round(options.seconds * options.fps));
  const step = 1 / options.fps;
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) {
      await output.cancel();
      throw new DOMException("Export canceled", "AbortError");
    }
    r.render(params, w, h, params.phase + (Math.PI * 2 * options.cycles * i) / frames);
    await source.add(i * step, step);
    onProgress?.((i + 1) / frames);
  }
  await output.finalize();

  const buffer = output.target.buffer;
  if (!buffer) throw new Error("video: encoder produced no data");
  return new Blob([buffer], { type: options.format === "mp4" ? "video/mp4" : "video/webm" });
}

/** Save a file: a download in the browser, the native dialog on the desktop. False if the person cancelled. */
export async function download(blob: Blob, name: string): Promise<boolean> {
  if (desktop) return saveFile(blob, name);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

export function fileName(params: Params, width: number, height: number, ext: string): string {
  return `dither-${params.pattern}-${params.seed}-${width}x${height}.${ext}`;
}
