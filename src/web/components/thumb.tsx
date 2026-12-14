import { type ReactElement, useEffect, useRef } from "react";
import { encode, type Params } from "../../core/params.ts";
import { Renderer } from "../renderer.ts";

let sharedRenderer: Renderer | null = null;

function thumbRenderer(): Renderer {
  sharedRenderer ??= new Renderer(document.createElement("canvas"));
  return sharedRenderer;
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

    const pixelWidth = Math.round(width * devicePixelRatio);
    const pixelHeight = Math.round(height * devicePixelRatio);
    let renderer: Renderer;
    try {
      renderer = thumbRenderer();
    } catch (error) {
      console.error(error);
      return;
    }

    const current = latestParams.current;
    renderer.render(current, pixelWidth, pixelHeight, current.phase);
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;

    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx?.drawImage(renderer.canvas, 0, 0);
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
