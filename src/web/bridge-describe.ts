import type { Landing } from "../core/landing/index.ts";
import type { Design, Params } from "../core/params.ts";
import { PRESETS } from "../core/presets.ts";
import type { Request } from "../core/protocol.ts";

const SHOWN_CHANGES = 4;

export function describeRequest(req: Request): string {
  const tab = "mode" in req && req.mode ? ` (${req.mode})` : "";

  switch (req.type) {
    case "get_design":
      return "Reading the design";
    case "set_design": {
      const preset = req.preset ? PRESETS.find((entry) => entry.id === req.preset) : undefined;
      if (req.preset) {
        return `Applying preset ${preset?.name ?? req.preset}${tab}`;
      }

      return `${req.reset ? "Starting over" : "Changing the design"}${tab}`;
    }
    case "randomize":
      return `Rolling a random design${tab}`;
    case "set_image":
      return `Loading ${req.name}${tab}`;
    case "set_logo":
      return `Adding the logo ${req.name}${tab}`;
    case "export_html":
      return `Exporting HTML${req.page ? " page" : ""}${tab}`;
    case "undo":
      return `Undoing in the ${req.target}`;
    case "clear_media":
      return `Removing the ${req.what}`;
    case "get_landing":
      return "Reading the landing page";
    case "set_landing":
      return req.reset ? "Starting a new landing page" : "Designing the landing page";
    case "export_landing":
      return "Exporting the landing page";
    case "render_image":
      return `Rendering PNG${tab}`;
    case "render_video":
      return `Encoding ${req.format.toUpperCase()}${tab}`;
  }
}

function formatValue(value: unknown): string {
  if (typeof value === "number") {
    return String(Number(value.toFixed(2)));
  }

  if (Array.isArray(value)) {
    return `${value.length} colours`;
  }

  return String(value);
}

export function describeDesignChanges(before: Design, after: Design): string {
  const out: string[] = [];

  if (before.mode !== after.mode) {
    out.push(`tab ${after.mode}`);
  }

  if (
    before.format.id !== after.format.id ||
    before.format.width !== after.format.width ||
    before.format.height !== after.format.height
  ) {
    out.push(`format ${after.format.width}×${after.format.height}`);
  }

  const prev = before[after.mode];
  const next = after[after.mode];

  for (const key of Object.keys(next) as (keyof Params)[]) {
    if (JSON.stringify(prev[key]) === JSON.stringify(next[key])) {
      continue;
    }

    out.push(
      key === "palette"
        ? `palette ${next.palette.join(" ")}`
        : `${key} ${formatValue(prev[key])} → ${formatValue(next[key])}`,
    );
  }

  if (out.length > SHOWN_CHANGES) {
    return `${out.slice(0, SHOWN_CHANGES).join(", ")} +${out.length - SHOWN_CHANGES} more`;
  }

  return out.length > 0 ? out.join(", ") : "no change";
}

export function describeLandingChanges(before: Landing, after: Landing): string {
  const out: string[] = [];

  for (const key of Object.keys(after) as (keyof Landing)[]) {
    if (key === "tokens" || key === "fonts") {
      continue;
    }

    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) {
      continue;
    }

    const value = after[key];
    out.push(
      typeof value === "string" && value.length <= 24 && key !== "css" && key !== "html"
        ? `${key} ${value || "(none)"}`
        : key,
    );
  }

  for (const key of Object.keys(after.fonts) as (keyof Landing["fonts"])[]) {
    if (before.fonts[key] !== after.fonts[key]) {
      out.push(`${key} font ${after.fonts[key]}`);
    }
  }

  for (const key of Object.keys(after.tokens) as (keyof Landing["tokens"])[]) {
    if (before.tokens[key] !== after.tokens[key]) {
      out.push(`${key} ${formatValue(after.tokens[key])}`);
    }
  }

  if (out.length > SHOWN_CHANGES + 2) {
    return `${out.slice(0, SHOWN_CHANGES + 2).join(", ")} +${out.length - SHOWN_CHANGES - 2} more`;
  }

  return out.length > 0 ? out.join(", ") : "no change";
}
