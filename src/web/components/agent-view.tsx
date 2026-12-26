import { type ReactElement, useEffect, useRef, useState } from "react";
import type { Params } from "../../core/params.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import { advancePhase, Renderer } from "../renderer.ts";
import { fitBox } from "./thumb.tsx";

const MARGIN = 48;

const CAPTION = 56;

const LINGER_MS = 6000;

const FEED_ROWS = 6;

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
      className={`agent ${status}${failed ? " failed" : ""}`}
      data-tip="Watch the agent's canvas"
      onClick={onWatch}
    >
      <i />
      <span className="l">{current ? current.title : "Agent"}</span>
      {log.length > 0 ? <span className="n mono">{log.length}</span> : null}
    </button>
  );
}

export function ActivityFeed({ log }: { log: Activity[] }): ReactElement | null {
  const fresh = useFreshActivity(log);
  if (log.length === 0 || !fresh) {
    return null;
  }

  return (
    <ol className="feed" aria-live="polite" aria-label="Agent activity">
      {log.slice(-FEED_ROWS).map((entry) => (
        <li key={entry.id} className={entry.state}>
          <i aria-hidden="true" />
          <div>
            <div className="t">
              <span>{entry.title}</span>
              <span className="mono">
                {entry.state === "running"
                  ? entry.progress !== undefined
                    ? `${Math.round(entry.progress * 100)}%`
                    : "…"
                  : entry.ms
                    ? `${(entry.ms / 1000).toFixed(1)}s`
                    : ""}
              </span>
            </div>
            {entry.note ? <div className="why">{entry.note}</div> : null}
            {entry.detail ? <div className="d mono">{entry.detail}</div> : null}
            {entry.state === "running" && entry.progress !== undefined ? (
              <div className="bar">
                <b style={{ width: `${entry.progress * 100}%` }} />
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
  const holder = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const phaseOffset = useRef(0);
  const lastFrame = useRef<number | null>(null);
  const [box, setBox] = useState(() => ({ width: innerWidth, height: innerHeight }));

  useEffect(() => {
    const onResize = (): void => setBox({ width: innerWidth, height: innerHeight });
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      event.stopImmediatePropagation();
      if (event.key === "Escape") {
        onClose();
      }
    };

    const swallow = (event: Event): void => {
      event.stopImmediatePropagation();
      event.preventDefault();
    };

    addEventListener("keydown", onKey, true);
    for (const type of ["dragover", "drop", "paste"]) {
      addEventListener(type, swallow, true);
    }

    return () => {
      removeEventListener("keydown", onKey, true);
      for (const type of ["dragover", "drop", "paste"]) {
        removeEventListener(type, swallow, true);
      }
    };
  }, [onClose]);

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

  const view = fitBox(
    width,
    height,
    Math.max(64, box.width - 2 * MARGIN),
    Math.max(64, box.height - 2 * MARGIN - CAPTION),
  );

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
    <div
      className="watch"
      role="dialog"
      aria-modal="true"
      aria-label="Agent canvas, read-only"
      tabIndex={-1}
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onClose();
        }
      }}
    >
      <div ref={holder} className="screen" style={{ width: view.width, height: view.height }}>
        {failed ? <span className="mono dim">{failed}</span> : null}
      </div>
      <div
        className={`cap-line ${current ? "running" : (last?.state ?? "idle")}`}
        aria-live="polite"
      >
        <i aria-hidden="true" />
        <span className="what">
          {step
            ? step.title
            : status === "offline"
              ? "Agent not connected"
              : "Waiting for the agent"}
          {step?.note ? <em>, {step.note}</em> : null}
          {current?.progress !== undefined ? (
            <span className="mono"> {Math.round(current.progress * 100)}%</span>
          ) : null}
        </span>
        <span className="mono dim">
          {label}, {width}×{height}, read-only. Esc closes
        </span>
      </div>
    </div>
  );
}
