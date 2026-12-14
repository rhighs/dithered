import { type ReactElement, useEffect, useRef } from "react";
import { fitBox } from "../components/thumb.tsx";
import {
  parsePreviewFrameMessage,
  postElementFocus,
  postPreviewRestore,
  postSectionFocus,
} from "./landing-editor.ts";

export const DEVICES = [
  { id: "desktop", label: "Desktop", width: 1440, height: 900 },
  { id: "laptop", label: "Laptop", width: 1280, height: 720 },
  { id: "mobile", label: "Mobile", width: 390, height: 844 },
] as const;

export type DeviceId = (typeof DEVICES)[number]["id"];

export function deviceOf(id: DeviceId): (typeof DEVICES)[number] {
  return DEVICES.find((device) => device.id === id) ?? DEVICES[0];
}

export function LandingFrame({
  html,
  device,
  boxWidth,
  boxHeight,
  selectedSection = null,
  selectedElement = null,
}: {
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

  selection.current = selectedSection;
  elementSelection.current = selectedElement;

  useEffect(() => {
    function onMessage(event: MessageEvent): void {
      if (event.source !== frame.current?.contentWindow) {
        return;
      }

      const parsed = parsePreviewFrameMessage(event.data);
      if (!parsed) {
        return;
      }

      if (parsed.kind === "ready") {
        ready.current = true;
        const target = frame.current?.contentWindow;
        postPreviewRestore(target, scroll.current.x, scroll.current.y);
        postSectionFocus(target, selection.current, appliedSelection.current !== selection.current);
        postElementFocus(target, elementSelection.current);
      } else if (parsed.kind === "scroll" && ready.current) {
        scroll.current = { x: parsed.x, y: parsed.y };
      } else if (parsed.kind === "section-focused" && parsed.id === selection.current) {
        appliedSelection.current = selection.current;
      } else if (parsed.kind === "section-select") {
        appliedSelection.current = parsed.id;
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const elementId = selectedElement?.id ?? null;
  const elementNode = selectedElement?.node ?? null;

  useEffect(() => {
    selection.current = selectedSection;
    if (loadedHtml.current !== html) {
      loadedHtml.current = html;
      ready.current = false;
    }

    if (!ready.current) {
      return;
    }

    const target = frame.current?.contentWindow;
    postSectionFocus(target, selectedSection, appliedSelection.current !== selectedSection);
    postElementFocus(
      target,
      elementId && elementNode ? { id: elementId, node: elementNode } : null,
    );
  }, [html, selectedSection, elementId, elementNode]);

  const spec = deviceOf(device);
  const shown = fitBox(spec.width, spec.height, Math.max(64, boxWidth), Math.max(64, boxHeight));
  const scale = shown.width / spec.width;

  return (
    <div className={`lframe ${device}`} style={{ width: shown.width, height: shown.height }}>
      <iframe
        ref={frame}
        title="Landing page preview"
        sandbox="allow-scripts allow-popups"
        srcDoc={html}
        onLoad={() => {
          if (ready.current) {
            return;
          }

          ready.current = true;
          const target = frame.current?.contentWindow;
          postPreviewRestore(target, scroll.current.x, scroll.current.y);
          postSectionFocus(target, selectedSection, appliedSelection.current !== selectedSection);
          postElementFocus(target, elementSelection.current);
        }}
        style={{ width: spec.width, height: spec.height, transform: `scale(${scale})` }}
      />
    </div>
  );
}
