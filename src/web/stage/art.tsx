import {
  type PointerEvent,
  type ReactElement,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Mode, Params } from "../../core/params.ts";
import { TURN } from "../../core/shader-uniforms.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import { ActivityFeed } from "../components/agent-view.tsx";
import { Button } from "../components/button.tsx";
import { Ic, Slider } from "../components/controls.tsx";
import { fitBox } from "../components/thumb.tsx";
import { advancePhase, NO_POINTER, pointerIn, Renderer } from "../renderer.ts";
import { REDUCED_MOTION, useScrollPreview } from "../use-media-query.ts";

export function ArtStage({
  mode,
  params,
  phaseOffsetRef,
  outputSize,
  imageVersion,
  hasImage,
  bridgeStatus,
  bridgeLog,
  onPickImage,
}: {
  mode: Mode;
  params: Params;
  phaseOffsetRef: RefObject<number>;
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
  const dirtyRef = useRef(true);
  const wakeRef = useRef<() => void>(() => {});
  const lastFrameRef = useRef<number | null>(null);
  const interactionTimeRef = useRef(0);
  const hasScrollPreview = useScrollPreview(params);
  const [scrolled, setScrolled] = useState(0);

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

  const square = Math.min(box.width, box.height);
  const view =
    mode === "avatar"
      ? { width: square, height: square }
      : fitBox(outputSize.width, outputSize.height, box.width, box.height);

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
    if (!params.animate) {
      phaseOffsetRef.current = 0;
    }
    setScrolled(phaseOffsetRef.current);

    const renderer = rendererRef.current;
    if (error || !renderer) {
      return;
    }

    const { canvas } = renderer;
    const pixelWidth = Math.round(view.width * devicePixelRatio);
    const pixelHeight = Math.round(view.height * devicePixelRatio);
    const interactive = params.interact !== "none";
    const clocked = params.animate && params.drive === "time";
    const reduced = matchMedia(REDUCED_MOTION);

    let visible = true;
    let frame = 0;
    dirtyRef.current = true;

    const canPaint = (): boolean => visible && !document.hidden;
    const canAnimate = (): boolean => canPaint() && document.hasFocus();

    const tick = (now: number): void => {
      const lastFrame = lastFrameRef.current ?? now;
      lastFrameRef.current = null;
      frame = 0;
      if (!canPaint()) {
        return;
      }

      const focused = document.hasFocus();
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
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
        phaseOffsetRef.current = advancePhase(phaseOffsetRef.current, dt * params.speed);
      }

      if (ripple) {
        interactionTimeRef.current += dt;
      }

      if (movingArt || ripple || dirtyRef.current) {
        dirtyRef.current = false;
        try {
          renderer.render(
            params,
            pixelWidth,
            pixelHeight,
            params.phase + phaseOffsetRef.current,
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
        lastFrameRef.current = now;
        frame = requestAnimationFrame(tick);
      }
    };

    const schedule = (): void => {
      if (!frame && canPaint()) {
        frame = requestAnimationFrame(tick);
      }
    };

    const sync = (): void => {
      if (!canAnimate()) {
        cancelAnimationFrame(frame);
        frame = 0;
        lastFrameRef.current = null;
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
  }, [params, phaseOffsetRef, view.width, view.height, imageVersion, error, showError]);

  const onPointer = useCallback((event: PointerEvent<HTMLCanvasElement>) => {
    const at = pointerIn(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
    Object.assign(pointerRef.current, { tx: at.x, ty: at.y, ton: at.on });
    wakeRef.current();
  }, []);

  const releasePointer = useCallback(() => {
    pointerRef.current.ton = 0;
    wakeRef.current();
  }, []);

  const scrollTo = (phase: number): void => {
    phaseOffsetRef.current = phase;
    setScrolled(phase);
    dirtyRef.current = true;
    wakeRef.current();
  };

  const live = params.interact !== "none";

  return (
    <>
      <div
        className="relative isolate grid min-h-48 flex-[1_1_0] grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center self-stretch p-2 md:p-4"
        data-region="frame"
        ref={areaRef}
      >
        {error ? (
          <div
            className="wrap-anywhere grid size-full max-h-120 max-w-120 place-content-center-safe justify-items-center gap-4 overflow-auto rounded-lg bg-danger-soft p-6 text-center text-danger-fg"
            role="alert"
          >
            <span>{error}</span>
            <Button onClick={() => setError(null)}>Retry</Button>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className={`pixelated max-h-full max-w-full shadow-lg forced-color-adjust-none ${mode === "avatar" ? "checkerboard rounded-lg" : "rounded-sm"} ${live ? "cursor-crosshair touch-none" : ""} ${bridgeStatus === "busy" ? "outline-2 outline-accent outline-offset-4 motion-safe:animate-working" : ""}`}
            data-mode={mode}
            style={{ width: view.width, height: view.height }}
            role="img"
            aria-label={`${params.pattern} ${mode}`}
            onPointerMove={live ? onPointer : undefined}
            onPointerDown={live ? onPointer : undefined}
            onPointerLeave={releasePointer}
            onPointerCancel={releasePointer}
            onPointerUp={(event) => {
              if (event.pointerType !== "mouse") {
                releasePointer();
              }
            }}
            onWheel={
              hasScrollPreview
                ? (event) => {
                    const travel = event.deltaY * 0.004 * params.speed;
                    scrollTo(advancePhase(phaseOffsetRef.current, travel));
                  }
                : undefined
            }
          />
        )}
        <ActivityFeed log={bridgeLog} />
        {params.pattern === "image" && !hasImage && !error ? (
          <button
            type="button"
            className="absolute inset-2 m-auto flex h-35 max-h-[calc(100%-1rem)] w-65 max-w-[calc(100%-1rem)] flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-border-strong border-dashed bg-surface/88 text-fg-2 text-sm shadow-md backdrop-blur-[6px] hover:border-accent hover:text-accent-fg"
            onClick={onPickImage}
          >
            <Ic name="upload" size={26} />
            <strong className="font-semibold text-fg text-lg">Drop an image</strong>
            <span>or paste it, or click to choose a file</span>
          </button>
        ) : null}
      </div>
      {hasScrollPreview && !error ? (
        <div className="w-full max-w-80 shrink-0">
          <Slider
            label="Scroll preview"
            value={scrolled}
            min={0}
            max={TURN}
            step={0.01}
            reset={0}
            format={(value) => `${Math.round((value / TURN) * 100)}%`}
            onChange={scrollTo}
          />
        </div>
      ) : null}
    </>
  );
}
