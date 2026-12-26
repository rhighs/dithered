import {
  type PointerEvent,
  type ReactElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Mode, Params } from "../../core/params.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import { ActivityFeed } from "../components/agent-view.tsx";
import { Ic } from "../components/controls.tsx";
import { fitBox } from "../components/thumb.tsx";
import { NO_POINTER, phaseAt, pointerIn, Renderer } from "../renderer.ts";

export function ArtStage({
  mode,
  params,
  outputSize,
  imageVersion,
  hasImage,
  bridgeStatus,
  bridgeLog,
  onPickImage,
}: {
  mode: Mode;
  params: Params;
  outputSize: { width: number; height: number };
  imageVersion: number;
  hasImage: boolean;
  bridgeStatus: BridgeStatus;
  bridgeLog: Activity[];
  onPickImage: () => void;
}): ReactElement {
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState({ width: 640, height: 480 });
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, on: 0, tx: 0, ty: 0, ton: 0 });
  const scrubRef = useRef(0);
  const dirtyRef = useRef(true);
  const wakeRef = useRef<() => void>(() => {});
  const artTimeRef = useRef(0);
  const interactionTimeRef = useRef(0);

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) {
        return;
      }

      setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const square = Math.max(64, Math.min(480, box.width, box.height));
  const view =
    mode === "avatar"
      ? { width: square, height: square }
      : fitBox(
          outputSize.width,
          outputSize.height,
          Math.max(64, Math.min(box.width, 960)),
          Math.max(64, Math.min(box.height, 640)),
        );

  const showError = useCallback((cause: unknown) => {
    setError(cause instanceof Error ? cause.message : String(cause));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (error || !canvas) {
      return;
    }

    try {
      rendererRef.current = new Renderer(canvas);
    } catch (cause) {
      showError(cause);
      return;
    }

    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [error, showError]);

  useEffect(() => {
    void imageVersion;
    const renderer = rendererRef.current;
    if (error || !renderer) {
      return;
    }

    const { canvas } = renderer;
    const pixelWidth = Math.round(view.width * devicePixelRatio);
    const pixelHeight = Math.round(view.height * devicePixelRatio);
    const interactive = params.interact !== "none";
    const clocked = params.animate && params.drive === "time";
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");

    let visible = true;
    let frame = 0;
    let last = performance.now();
    dirtyRef.current = true;

    const canPaint = (): boolean => visible && !document.hidden;
    const canAnimate = (): boolean => canPaint() && document.hasFocus();

    const tick = (now: number): void => {
      frame = 0;
      if (!canPaint()) {
        return;
      }

      const focused = document.hasFocus();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const pt = pointerRef.current;
      const ease = 1 - params.interactEase ** (dt * 60);

      if (
        focused &&
        interactive &&
        Math.abs(pt.tx - pt.x) + Math.abs(pt.ty - pt.y) + Math.abs(pt.ton - pt.on) > 1e-4
      ) {
        pt.x += (pt.tx - pt.x) * ease;
        pt.y += (pt.ty - pt.y) * ease;
        pt.on += (pt.ton - pt.on) * ease;
        dirtyRef.current = true;
      }

      const movingArt = focused && clocked && !reduced.matches;
      const ripple =
        focused &&
        params.interact === "ripple" &&
        params.interactStrength > 0 &&
        pt.ton > 0 &&
        !reduced.matches;

      if (movingArt) {
        artTimeRef.current += dt;
      }

      if (ripple) {
        interactionTimeRef.current += dt;
      }

      if (movingArt || ripple || dirtyRef.current) {
        dirtyRef.current = false;
        const scrolled =
          params.animate && params.drive === "scroll" && !reduced.matches
            ? scrubRef.current * params.speed
            : 0;

        try {
          renderer.render(
            params,
            pixelWidth,
            pixelHeight,
            phaseAt(params, artTimeRef.current) + scrolled,
            interactive ? pt : NO_POINTER,
            interactionTimeRef.current,
          );
        } catch (cause) {
          showError(cause);
          return;
        }
      }

      const easing =
        focused &&
        interactive &&
        Math.abs(pt.tx - pt.x) + Math.abs(pt.ty - pt.y) + Math.abs(pt.ton - pt.on) > 1e-4;
      if (movingArt || ripple || easing) {
        frame = requestAnimationFrame(tick);
      }
    };

    const schedule = (): void => {
      if (frame || !canPaint()) {
        return;
      }

      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const sync = (): void => {
      if (!canAnimate()) {
        cancelAnimationFrame(frame);
        frame = 0;
        Object.assign(pointerRef.current, { on: 0, ton: 0 });
      }

      dirtyRef.current = true;
      schedule();
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });

    observer.observe(canvas);
    wakeRef.current = schedule;
    canvas.addEventListener("webglcontextrestored", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    reduced.addEventListener("change", sync);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextrestored", sync);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
      reduced.removeEventListener("change", sync);
      wakeRef.current = () => {};
      Object.assign(pointerRef.current, { on: 0, ton: 0 });
    };
  }, [params, view.width, view.height, imageVersion, error, showError]);

  const onPointer = useCallback((event: PointerEvent<HTMLCanvasElement>) => {
    const at = pointerIn(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
    Object.assign(pointerRef.current, { tx: at.x, ty: at.y, ton: at.on });
    dirtyRef.current = true;
    wakeRef.current();
  }, []);

  return (
    <div className={`frame${bridgeStatus === "busy" ? " working" : ""}`} ref={areaRef}>
      {error ? (
        <div className="error" role="alert">
          <span>{error}</span>
          <button type="button" className="go" onClick={() => setError(null)}>
            Retry
          </button>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className={`avatar ${mode}${params.interact !== "none" ? " live" : ""}`}
          style={{ width: view.width, height: view.height }}
          aria-label={`${params.pattern} ${mode}`}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => {
            pointerRef.current.ton = 0;
            dirtyRef.current = true;
            wakeRef.current();
          }}
          onWheel={(event) => {
            if (!params.animate || params.drive !== "scroll") {
              return;
            }

            scrubRef.current += event.deltaY * 0.004;
            dirtyRef.current = true;
            wakeRef.current();
          }}
        />
      )}
      <ActivityFeed log={bridgeLog} />
      {params.pattern === "image" && !hasImage && !error ? (
        <button type="button" className="empty" onClick={onPickImage}>
          <Ic name="upload" size={26} />
          <strong>Drop an image</strong>
          <span>or paste it, or click to choose a file</span>
        </button>
      ) : null}
    </div>
  );
}
