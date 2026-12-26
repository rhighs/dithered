import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Params } from "../../core/params.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import { advancePhase, Renderer } from "../renderer.ts";
import { Button } from "./button.tsx";
import { fitBox } from "./thumb.tsx";
import { tip } from "./tooltip.tsx";

const SWALLOWED = ["dragover", "drop", "paste", "contextmenu"];

const LINGER_MS = 6000;

const FEED_ROWS = 6;

const DOTS = {
  idle: "bg-fg-4",
  running: "bg-accent motion-safe:animate-pulse-fast",
  ok: "bg-ok",
  error: "bg-danger",
};

function StatusDot({
  state,
  className = "",
}: {
  state: keyof typeof DOTS;
  className?: string;
}): ReactElement {
  return (
    <i
      className={`size-1.75 shrink-0 rounded-full ${DOTS[state]} ${className}`}
      aria-hidden="true"
    />
  );
}

const ROWS = {
  running: "bg-accent-soft",
  ok: "",
  error: "bg-danger-soft text-center",
};

function useFreshActivity(log: Activity[]): boolean {
  const [now, setNow] = useState(() => Date.now());
  const last = log.at(-1);
  const running = log.some((entry) => entry.state === "running");
  const endsAt = last ? last.started + (last.ms ?? 0) + LINGER_MS : 0;

  useEffect(() => {
    const wait = endsAt - Date.now();
    if (running || wait <= 0) {
      return;
    }

    const id = window.setTimeout(() => setNow(Date.now()), wait + 50);
    return () => window.clearTimeout(id);
  }, [endsAt, running]);

  return running || endsAt > now;
}

export function AgentBadge({
  status,
  log,
  onWatch,
}: {
  status: BridgeStatus;
  log: Activity[];
  onWatch: () => void;
}): ReactElement | null {
  if (status === "offline") {
    return null;
  }

  const current = [...log].reverse().find((entry) => entry.state === "running");
  const failed = log.at(-1)?.state === "error";

  return (
    <button
      type="button"
      className="flex min-h-control-sm min-w-control-sm max-w-max flex-[1_1_5rem] items-center justify-center gap-1.5 rounded-full bg-accent-soft px-2 font-medium text-accent-fg text-sm @max-md/main:flex-none @3xl/main:basis-8"
      data-agent={status}
      onClick={onWatch}
      {...tip("Watch the agent's canvas")}
    >
      <i
        className={`size-1.5 shrink-0 rounded-full ${failed ? "bg-danger" : "bg-accent"} ${status === "busy" ? "motion-safe:animate-pulse" : ""}`}
      />
      <span className="truncate @max-md/main:sr-only">{current ? current.title : "Agent"}</span>
      {log.length > 0 ? (
        <span className="rounded-full bg-accent/18 px-1.25 font-mono text-2xs @3xl/main:hidden @5xl/main:inline @max-md/main:hidden">
          {log.length}
        </span>
      ) : null}
    </button>
  );
}

export function ActivityFeed({ log }: { log: Activity[] }): ReactElement | null {
  const fresh = useFreshActivity(log);
  if (log.length === 0 || !fresh) {
    return null;
  }

  return (
    <ol
      className="absolute bottom-3 left-3 z-3 max-h-[calc(100%-1.5rem)] w-[min(360px,calc(100%-1.5rem))] animate-fade overflow-auto overscroll-contain rounded-lg bg-surface/90 p-1.5 text-sm shadow-md backdrop-blur-sm motion-safe:animate-rise forced-colors:outline"
      aria-live="polite"
      aria-label="Agent activity"
    >
      {log.slice(-FEED_ROWS).map((entry) => (
        <li key={entry.id} className={`flex gap-2 rounded-md px-2 py-1.5 ${ROWS[entry.state]}`}>
          <StatusDot state={entry.state} className="mt-1.5" />
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2 font-medium text-fg">
              <span>{entry.title}</span>
              <span className="shrink-0 font-mono font-normal text-fg-3 text-xs">
                {entry.state === "running"
                  ? entry.progress !== undefined
                    ? `${Math.round(entry.progress * 100)}%`
                    : "…"
                  : entry.ms
                    ? `${(entry.ms / 1000).toFixed(1)}s`
                    : ""}
              </span>
            </div>
            {entry.note ? <div className="text-fg-2 italic">{entry.note}</div> : null}
            {entry.detail ? (
              <div
                className={`wrap-anywhere font-mono text-xs ${entry.state === "error" ? "text-danger-fg" : "text-fg-3"}`}
              >
                {entry.detail}
              </div>
            ) : null}
            {entry.state === "running" && entry.progress !== undefined ? (
              <div className="mt-1 h-0.75 overflow-hidden rounded-2xs bg-border">
                <b
                  className="block h-full origin-left bg-accent motion-safe:transition-[scale] motion-safe:ease-linear"
                  style={{ scale: `${entry.progress} 1` }}
                />
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AgentView({
  params,
  width,
  height,
  label,
  status,
  log,
  version,
  onClose,
}: {
  params: Params;
  width: number;
  height: number;
  label: string;
  status: BridgeStatus;
  log: Activity[];
  version: number;
  onClose: () => void;
}): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const phaseOffset = useRef(0);
  const lastFrame = useRef<number | null>(null);
  const [box, setBox] = useState(() => ({ width: innerWidth, height: innerHeight }));

  useLayoutEffect(() => {
    const el = dialog.current;
    const text = caption.current;
    if (!el || !text) {
      return;
    }

    const measure = (): void => {
      const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(el);
      setBox({
        width: innerWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight),
        height:
          innerHeight -
          Number.parseFloat(paddingTop) -
          Number.parseFloat(paddingBottom) -
          text.offsetHeight,
      });
    };

    const onBackdropClick = (event: MouseEvent): void => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      const { target, clientX: x, clientY: y } = event;
      if (target === el && (x < left || x > right || y < top || y > bottom)) {
        el.close();
      }
    };

    el.showModal();
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    addEventListener("resize", measure);
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      el.addEventListener("click", onBackdropClick);
    }

    return () => {
      observer.disconnect();
      removeEventListener("resize", measure);
      el.removeEventListener("click", onBackdropClick);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => event.stopImmediatePropagation();

    const swallow = (event: Event): void => {
      event.stopImmediatePropagation();
      event.preventDefault();
    };

    addEventListener("keydown", onKey, true);
    for (const type of SWALLOWED) {
      addEventListener(type, swallow, true);
    }

    return () => {
      removeEventListener("keydown", onKey, true);
      for (const type of SWALLOWED) {
        removeEventListener(type, swallow, true);
      }
    };
  }, []);

  useEffect(() => {
    const host = holder.current;
    if (!host) {
      return;
    }

    const canvas = document.createElement("canvas");
    let instance: Renderer;
    try {
      instance = new Renderer(canvas);
      setFailed(null);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
      return;
    }

    host.append(canvas);
    renderer.current = instance;

    return () => {
      renderer.current = null;
      canvas.remove();
      instance.dispose();
    };
  }, []);

  const view = fitBox(width, height, Math.max(64, box.width), Math.max(64, box.height));

  useEffect(() => {
    void version;
    if (!params.animate) {
      phaseOffset.current = 0;
    }

    const instance = renderer.current;
    if (!instance?.canvas.isConnected) {
      return;
    }

    instance.canvas.style.width = `${view.width}px`;
    instance.canvas.style.height = `${view.height}px`;
    const dpr = Math.min(devicePixelRatio, 2);
    const pixelWidth = Math.round(view.width * dpr);
    const pixelHeight = Math.round(view.height * dpr);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let still = motion.matches;
    let frame = 0;

    const shouldAnimate = (): boolean =>
      params.animate && params.drive === "time" && !still && !document.hidden;

    const paint = (phase: number): boolean => {
      try {
        instance.render(params, pixelWidth, pixelHeight, phase);
        setFailed(null);
        return true;
      } catch (error) {
        setFailed(error instanceof Error ? error.message : String(error));
        return false;
      }
    };

    const schedule = (): void => {
      if (frame === 0 && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number): void => {
      const dt = Math.min(0.1, (now - (lastFrame.current ?? now)) / 1000);
      lastFrame.current = null;
      frame = 0;
      if (!instance.canvas.isConnected || document.hidden) {
        return;
      }

      if (shouldAnimate()) {
        phaseOffset.current = advancePhase(phaseOffset.current, dt * params.speed);
      }

      const phase = still ? params.phase : params.phase + phaseOffset.current;
      if (paint(phase) && shouldAnimate()) {
        lastFrame.current = now;
        frame = requestAnimationFrame(tick);
      }
    };

    const onVisibility = (): void => {
      if (document.hidden) {
        if (frame !== 0) {
          cancelAnimationFrame(frame);
          frame = 0;
          lastFrame.current = null;
        }
      } else {
        schedule();
      }
    };

    const onMotionChange = (event: MediaQueryListEvent): void => {
      still = event.matches;
      schedule();
    };

    if (document.hidden) {
      paint(params.phase);
    } else {
      schedule();
    }

    instance.canvas.addEventListener("webglcontextrestored", schedule);
    document.addEventListener("visibilitychange", onVisibility);
    motion.addEventListener("change", onMotionChange);

    return () => {
      if (frame !== 0) {
        cancelAnimationFrame(frame);
      }

      instance.canvas.removeEventListener("webglcontextrestored", schedule);
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotionChange);
    };
  }, [params, view.width, view.height, version]);

  const current = [...log].reverse().find((entry) => entry.state === "running");
  const last = log.at(-1);
  const step = current ?? last;

  return (
    <dialog
      ref={dialog}
      closedby="any"
      aria-label="Agent canvas, read-only"
      className="scheme-dark m-auto max-h-none max-w-none animate-fade flex-col items-center overflow-auto overscroll-contain bg-black p-safe-3 text-fg backdrop:animate-fade backdrop:bg-black open:flex sm:p-safe-12"
      onClose={onClose}
    >
      <div
        ref={holder}
        className={`grid shrink-0 place-items-center [&_canvas]:pixelated ${failed ? "[&_canvas]:hidden" : ""}`}
        style={{ width: view.width, height: view.height }}
      >
        {failed ? <span className="font-mono text-fg-3 text-xs">{failed}</span> : null}
      </div>
      <div ref={caption} className="flex max-w-240 shrink-0 items-center gap-3 pt-4 text-sm">
        <p className="wrap-anywhere min-w-0" aria-live="polite">
          <StatusDot
            state={current ? "running" : (last?.state ?? "idle")}
            className="mr-2 inline-block"
          />
          {step
            ? step.title
            : status === "offline"
              ? "Agent not connected"
              : "Waiting for the agent"}
          {step?.note ? <em className="text-fg-2">, {step.note}</em> : null}
          {current?.progress !== undefined ? (
            <span className="font-mono"> {Math.round(current.progress * 100)}%</span>
          ) : null}
          <span className="ml-3 font-mono text-fg-3 text-xs">
            {label}, {width}×{height}, read-only
          </span>
        </p>
        <Button variant="ghost" size="sm" onClick={() => dialog.current?.close()}>
          Close
        </Button>
      </div>
    </dialog>
  );
}
