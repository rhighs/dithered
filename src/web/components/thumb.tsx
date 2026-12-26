import { type ReactElement, useEffect, useRef } from "react";
import type { Params } from "../../core/params.ts";
import { Renderer } from "../renderer.ts";
import { sameStill } from "../studio-persistence.ts";

type ThumbJob = { visible: boolean; paint: (() => void) | null };

let sharedRenderer: Renderer | null = null;

const thumbQueue = new Set<ThumbJob>();

let thumbFrameId = 0;

const THUMBS_PER_FRAME = 4;

const VISIBLE_RATIO = 0.01;

function thumbRenderer(): Renderer {
  if (!sharedRenderer) {
    const canvas = document.createElement("canvas");
    canvas.addEventListener("webglcontextrestored", requestThumbFlush);
    sharedRenderer = new Renderer(canvas);
  }

  return sharedRenderer;
}

function requestThumbFlush(): void {
  if (thumbFrameId === 0) {
    thumbFrameId = window.requestAnimationFrame(flushThumbQueue);
  }
}

function flushThumbQueue(): void {
  thumbFrameId = 0;
  if (sharedRenderer?.lost) {
    return;
  }

  let rendered = 0;

  for (const job of thumbQueue) {
    thumbQueue.delete(job);
    if (!job.visible || !job.paint) {
      continue;
    }

    const { paint } = job;
    job.paint = null;
    paint();
    rendered++;

    if (rendered >= THUMBS_PER_FRAME) {
      break;
    }
  }

  if (thumbQueue.size > 0) {
    requestThumbFlush();
  }
}

function queueThumb(job: ThumbJob): void {
  if (job.visible && job.paint) {
    thumbQueue.add(job);
    requestThumbFlush();
  }
}

function paintThumb(
  canvas: HTMLCanvasElement,
  params: Params,
  width: number,
  height: number,
): void {
  const pixelWidth = Math.round(width * devicePixelRatio);
  const pixelHeight = Math.round(height * devicePixelRatio);
  let renderer: Renderer;
  try {
    renderer = thumbRenderer();
    renderer.render(params, pixelWidth, pixelHeight, params.phase);
  } catch (error) {
    console.error(error);
    return;
  }

  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  const ctx = canvas.getContext("2d");
  ctx?.clearRect(0, 0, pixelWidth, pixelHeight);
  ctx?.drawImage(renderer.canvas, 0, 0);
}

export function useStill(params: Params): Params {
  const ref = useRef(params);
  if (!sameStill(ref.current, params)) {
    ref.current = params;
  }

  return ref.current;
}

export function Thumb({
  params,
  width,
  height,
  version,
  className = "",
}: {
  params: Params;
  width: number;
  height: number;
  version: number;
  className?: string;
}): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const jobRef = useRef<ThumbJob>({ visible: false, paint: null });
  const still = useStill(params);

  useEffect(() => {
    const canvas = ref.current;
    const job = jobRef.current;
    if (!canvas) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        job.visible = (entries.at(-1)?.intersectionRatio ?? 0) >= VISIBLE_RATIO;
        queueThumb(job);
      },
      { threshold: VISIBLE_RATIO },
    );

    observer.observe(canvas);
    return () => {
      observer.disconnect();
      thumbQueue.delete(job);
    };
  }, []);

  useEffect(() => {
    void version;
    const canvas = ref.current;
    if (!canvas) {
      return;
    }

    jobRef.current.paint = () => paintThumb(canvas, still, width, height);
    queueThumb(jobRef.current);
  }, [still, width, height, version]);

  return (
    <canvas
      ref={ref}
      className={`pixelated block max-w-full rounded-sm bg-sunken ${className}`}
      style={{ width, aspectRatio: `${width} / ${height}` }}
    />
  );
}

export function fitBox(
  width: number,
  height: number,
  boxWidth: number,
  boxHeight: number,
): { width: number; height: number } {
  const scale = Math.min(boxWidth / width, boxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
