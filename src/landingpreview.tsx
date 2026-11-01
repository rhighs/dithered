import type { ReactElement } from "react";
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

export function LandingFrame({ html, device, boxWidth, boxHeight }: { html: string; device: DeviceId; boxWidth: number; boxHeight: number }): ReactElement {
  const d = deviceOf(device);
  const shown = fit(d.width, d.height, Math.max(64, boxWidth), Math.max(64, boxHeight));
  const k = shown.width / d.width;
  return (
    <div className={`lframe ${device}`} style={{ width: shown.width, height: shown.height }}>
      <iframe
        title="Landing page preview"
        // Scripts for the background canvas; no same-origin, so the page can't reach the app.
        sandbox="allow-scripts allow-popups"
        srcDoc={html}
        style={{ width: d.width, height: d.height, transform: `scale(${k})` }}
      />
    </div>
  );
}
