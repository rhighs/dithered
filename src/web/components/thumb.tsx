import { type ReactElement, useEffect, useRef } from "react";
import { encode, type Params } from "../../core/params.ts";
import { Renderer } from "../renderer.ts";

let sharedRenderer: Renderer | null = null;

const pendingThumbJobs = new Map<HTMLCanvasElement, () => void>();

let thumbFrameId = 0;

const THUMBS_PER_FRAME = 4;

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

  for (const [canvas, paint] of pendingThumbJobs) {
    pendingThumbJobs.delete(canvas);
    paint();
    rendered++;

    if (rendered >= THUMBS_PER_FRAME) {
      break;
    }
  }

  if (pendingThumbJobs.size > 0) {
    requestThumbFlush();
  }
}

function scheduleThumbPaint(canvas: HTMLCanvasElement, paint: () => void): () => void {
  pendingThumbJobs.set(canvas, paint);
  requestThumbFlush();

  return () => {
    pendingThumbJobs.delete(canvas);
    if (pendingThumbJobs.size === 0 && thumbFrameId !== 0) {
      window.cancelAnimationFrame(thumbFrameId);
      thumbFrameId = 0;
    }
  };
}

export function Thumb({
  params,
  width,
  height,
  version,
}: {
  params: Params;
  width: number;
  height: number;
  version: number;
}): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const latestParams = useRef(params);
  latestParams.current = params;
  const key = encode(params);

  useEffect(() => {
    void key;
    void version;
    const canvas = ref.current;
    if (!canvas) {
      return;
    }

    return scheduleThumbPaint(canvas, () => {
      if (!canvas.isConnected) {
        return;
      }

      const pixelWidth = Math.round(width * devicePixelRatio);
      const pixelHeight = Math.round(height * devicePixelRatio);
      const current = latestParams.current;
      let renderer: Renderer;
      try {
        renderer = thumbRenderer();
        renderer.render(current, pixelWidth, pixelHeight, current.phase);
      } catch (error) {
        console.error(error);
        return;
      }

      canvas.width = pixelWidth;
      canvas.height = pixelHeight;

      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, pixelWidth, pixelHeight);
      ctx?.drawImage(renderer.canvas, 0, 0);
    });
  }, [key, width, height, version]);

  return <canvas ref={ref} className="thumb" style={{ width, height }} />;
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
