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
      return "Undoing in the design";
    case "clear_media":
      return `Removing the ${req.what}`;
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
