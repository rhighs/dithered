import { type ReactElement, useEffect, useRef, useState } from "react";
import type { Activity, BridgeStatus } from "./bridge.ts";
import { LandingFrame } from "./landingpreview.tsx";
import type { Params } from "./params.ts";
import { Renderer, phaseAt } from "./shader.ts";
import { fit } from "./thumb.tsx";

/* Watching the agent: its canvas alone, full window, at the size it exports.
   Read-only on purpose. No panels, no pointer effects, and keys, drops and
   pastes are swallowed so nothing here can change the design under it. One
   caption line says what the agent is doing. Escape or a click leaves. On
   the landing tab the agent's canvas is the whole page, so that is shown. */

const MARGIN = 48;
const CAPTION = 56;

export function AgentView({
  params,
  width,
  height,
  label,
  status,
  log,
  version,
  html,
  onClose,
}: {
  params: Params;
  /** Export size, so the frame has the aspect the agent renders at. */
  width: number;
  height: number;
  label: string;
  status: BridgeStatus;
  log: Activity[];
  /** Image version: redraw when the source image changes. */
  version: number;
  /** The landing page, when that is what the agent is working on. */
  html?: string;
  onClose: () => void;
}): ReactElement {
  const holder = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const started = useRef(performance.now());
  const [box, setBox] = useState(() => ({ width: innerWidth, height: innerHeight }));

  useEffect(() => {
    const onResize = (): void => setBox({ width: innerWidth, height: innerHeight });
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);

  // Read-only: everything the app listens for on window stops here first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") onClose();
    };
    const swallow = (e: Event): void => {
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    addEventListener("keydown", onKey, true);
    for (const t of ["dragover", "drop", "paste"]) addEventListener(t, swallow, true);
    return () => {
      removeEventListener("keydown", onKey, true);
      for (const t of ["dragover", "drop", "paste"]) removeEventListener(t, swallow, true);
    };
  }, [onClose]);

  // A fresh canvas per mount: a disposed context stays lost on its canvas, and
  // StrictMode mounts twice.
  useEffect(() => {
    const host = holder.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    let r: Renderer;
    try {
      r = new Renderer(canvas);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
      return;
    }
    host.append(canvas);
    renderer.current = r;
    return () => {
      renderer.current = null;
      r.dispose();
      canvas.remove();
    };
  }, []);

  const view = fit(width, height, Math.max(64, box.width - 2 * MARGIN), Math.max(64, box.height - 2 * MARGIN - CAPTION));

  // biome-ignore lint/correctness/useExhaustiveDependencies: version only forces a redraw
  useEffect(() => {
    const r = renderer.current;
    if (!r) return;
    r.canvas.style.width = `${view.width}px`;
    r.canvas.style.height = `${view.height}px`;
    const dpr = Math.min(devicePixelRatio, 2);
    const w = Math.round(view.width * dpr);
    const h = Math.round(view.height * dpr);
    const clocked = params.animate && params.drive === "time";
    let frame = 0;
    const tick = (now: number): void => {
      r.render(params, w, h, phaseAt(params, (now - started.current) / 1000));
      if (clocked) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [params, view.width, view.height, version]);

  const current = [...log].reverse().find((a) => a.state === "running");
  const last = log.at(-1);
  const step = current ?? last;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it, handled above
    <div className="watch" role="dialog" aria-modal="true" aria-label="Agent canvas, read-only" onClick={onClose}>
      {html !== undefined ? (
        <LandingFrame html={html} device="desktop" boxWidth={box.width - 2 * MARGIN} boxHeight={box.height - 2 * MARGIN - CAPTION} />
      ) : (
        <div ref={holder} className="screen" style={{ width: view.width, height: view.height }}>
          {failed ? <span className="mono dim">{failed}</span> : null}
        </div>
      )}
      <div className={`cap-line ${current ? "running" : (last?.state ?? "idle")}`} aria-live="polite">
        <i aria-hidden="true" />
        <span className="what">
          {step ? step.title : status === "offline" ? "Agent not connected" : "Waiting for the agent"}
          {step?.note ? <em>, {step.note}</em> : null}
          {current?.progress !== undefined ? <span className="mono"> {Math.round(current.progress * 100)}%</span> : null}
        </span>
        <span className="mono dim">
          {html !== undefined ? "landing page, 1440×900" : `${label}, ${width}×${height}`}, read-only. Esc closes
        </span>
      </div>
    </div>
  );
}
