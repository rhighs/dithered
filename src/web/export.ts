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

function releaseCanvas(renderer: Renderer): void {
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
        (blob) => (blob ? resolve(blob) : reject(new Error("png: canvas produced no data"))),
        "image/png",
      );
    });
  } finally {
    releaseCanvas(renderer);
  }
}

export async function renderVideo(
  renderer: Renderer,
  params: Params,
  width: number,
  height: number,
  options: VideoOptions,
  onProgress?: (done: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const evenWidth = width - (width % 2);
  const evenHeight = height - (height % 2);
  const {
    BufferTarget,
    CanvasSource,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    WebMOutputFormat,
    canEncodeVideo,
  } = await import("mediabunny");

  const codec = options.format === "mp4" ? "avc" : "vp9";
  if (!(await canEncodeVideo(codec, { width: evenWidth, height: evenHeight }))) {
    throw new Error(
      `This browser can't encode ${options.format.toUpperCase()} at ${evenWidth}×${evenHeight}. Try WebM or a smaller size.`,
    );
  }

  const output = new Output({
    format:
      options.format === "mp4"
        ? new Mp4OutputFormat({ fastStart: "in-memory" })
        : new WebMOutputFormat(),
    target: new BufferTarget(),
  });

  try {
    renderer.renderExact(params, evenWidth, evenHeight, params.phase);
    renderer.holdMedia(true);

    const source = new CanvasSource(renderer.canvas, {
      codec,
      quality: QUALITY_HIGH,
      keyFrameInterval: 1,
    });

    output.addVideoTrack(source, { frameRate: options.fps });
    await output.start();

    const frames = Math.max(1, Math.round(options.seconds * options.fps));
    const step = 1 / options.fps;

    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) {
        await output.cancel();
        throw new DOMException("Export canceled", "AbortError");
      }

      const phase = params.phase + (Math.PI * 2 * options.cycles * i) / frames;
      renderer.renderExact(params, evenWidth, evenHeight, phase);
      await source.add(i * step, step);
      onProgress?.((i + 1) / frames);
    }

    await output.finalize();
  } finally {
    renderer.holdMedia(false);
    releaseCanvas(renderer);
  }

  const buffer = output.target.buffer;
  if (!buffer) {
    throw new Error("video: encoder produced no data");
  }

  return new Blob([buffer], { type: options.format === "mp4" ? "video/mp4" : "video/webm" });
}

export async function download(blob: Blob, name: string): Promise<boolean> {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  return true;
}

export function fileName(params: Params, width: number, height: number, ext: string): string {
  return `dither-${params.pattern}-${params.seed}-${width}x${height}.${ext}`;
}
