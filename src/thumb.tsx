import { type ReactElement, useEffect, useRef } from "react";
import { encode, type Params } from "./core/params.ts";
import { Renderer } from "./shader.ts";

let shared: Renderer | null = null;
function thumbRenderer(): Renderer {
  shared ??= new Renderer(document.createElement("canvas"));
  return shared;
}

export function Thumb({ params, width, height, version }: { params: Params; width: number; height: number; version: number }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = encode(params);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const w = Math.round(width * devicePixelRatio);
    const h = Math.round(height * devicePixelRatio);
    let r: Renderer;
    try {
      r = thumbRenderer();
    } catch (error) {
      console.error(error);
      return;
    }
    r.render(params, w, h, params.phase);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, w, h);
    ctx?.drawImage(r.canvas, 0, 0);
  }, [key, width, height, version]);
  return <canvas ref={ref} className="thumb" style={{ width, height }} />;
}

export function fit(w: number, h: number, boxW: number, boxH: number): { width: number; height: number } {
  const k = Math.min(boxW / w, boxH / h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}
