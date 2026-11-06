import { useEffect, useRef, type ReactElement } from "react";
import { fit } from "./thumb.tsx";

/* A landing page shown at a real device width, scaled down to fit its box,
   so its media queries and type sizes behave as they will in the wild. */

export const DEVICES = [
  { id: "desktop", label: "Desktop", width: 1440, height: 900 },
  { id: "laptop", label: "Laptop", width: 1280, height: 720 },
  { id: "mobile", label: "Mobile", width: 390, height: 844 },
] as const;
export type DeviceId = (typeof DEVICES)[number]["id"];

export function deviceOf(id: DeviceId): (typeof DEVICES)[number] {
  return DEVICES.find((d) => d.id === id) ?? DEVICES[0];
}

export function LandingFrame({ html, device, boxWidth, boxHeight, selectedSection = null, selectedElement = null }: {
  html: string;
  device: DeviceId;
  boxWidth: number;
  boxHeight: number;
  selectedSection?: string | null;
  selectedElement?: { id: string; node: string } | null;
}): ReactElement {
  const frame = useRef<HTMLIFrameElement>(null);
  const scroll = useRef({ x: 0, y: 0 });
  const appliedSelection = useRef<string | null | undefined>(undefined);
  const selection = useRef(selectedSection);
  const elementSelection = useRef(selectedElement);
  const ready = useRef(false);
  const loadedHtml = useRef(html);
  // Message handlers outlive renders, including a srcDoc load racing effects.
  selection.current = selectedSection;
  elementSelection.current = selectedElement;

  useEffect(() => {
    function onMessage(event: MessageEvent): void {
      if (event.source !== frame.current?.contentWindow || !event.data || typeof event.data !== "object") return;
      const message = event.data as Record<string, unknown>;
      if (message.dither === "preview-ready") {
        ready.current = true;
        const target = frame.current?.contentWindow;
        target?.postMessage({ dither: "preview-restore", ...scroll.current }, "*");
        target?.postMessage({ dither: "section-focus", id: selection.current, scroll: appliedSelection.current !== selection.current }, "*");
        target?.postMessage(elementSelection.current
          ? { dither: "element-focus", id: elementSelection.current.id, node: elementSelection.current.node }
          : { dither: "element-focus", id: null }, "*");
      } else if (message.dither === "preview-scroll" && ready.current
        && typeof message.x === "number" && Number.isFinite(message.x)
        && typeof message.y === "number" && Number.isFinite(message.y)) {
        scroll.current = { x: message.x, y: message.y };
      } else if (message.dither === "section-focused" && message.id === selection.current) {
        // Only the loaded document can acknowledge that the target exists.
        appliedSelection.current = selection.current;
      } else if (message.dither === "section-select" && (message.id === null || typeof message.id === "string")) {
        // A canvas click already selected its section; don't jump the viewport.
        appliedSelection.current = message.id;
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    selection.current = selectedSection;
    if (loadedHtml.current !== html) {
      loadedHtml.current = html;
      ready.current = false;
    }
    if (!ready.current) return;
    frame.current?.contentWindow?.postMessage({
      dither: "section-focus",
      id: selectedSection,
      scroll: appliedSelection.current !== selectedSection,
    }, "*");
    frame.current?.contentWindow?.postMessage(selectedElement
      ? { dither: "element-focus", id: selectedElement.id, node: selectedElement.node }
      : { dither: "element-focus", id: null }, "*");
  }, [html, selectedSection, selectedElement?.id, selectedElement?.node]);
  const d = deviceOf(device);
  const shown = fit(d.width, d.height, Math.max(64, boxWidth), Math.max(64, boxHeight));
  const k = shown.width / d.width;
  return (
    <div className={`lframe ${device}`} style={{ width: shown.width, height: shown.height }}>
      <iframe
        ref={frame}
        title="Landing page preview"
        // Scripts for the background canvas; no same-origin, so the page can't reach the app.
        sandbox="allow-scripts allow-popups"
        srcDoc={html}
        onLoad={() => {
          if (ready.current) return;
          // The ready message can precede React's listener on the first mount.
          ready.current = true;
          const target = frame.current?.contentWindow;
          target?.postMessage({ dither: "preview-restore", ...scroll.current }, "*");
          target?.postMessage({ dither: "section-focus", id: selectedSection, scroll: appliedSelection.current !== selectedSection }, "*");
          target?.postMessage(elementSelection.current
            ? { dither: "element-focus", id: elementSelection.current.id, node: elementSelection.current.node }
            : { dither: "element-focus", id: null }, "*");
        }}
        style={{ width: d.width, height: d.height, transform: `scale(${k})` }}
      />
    </div>
  );
}
