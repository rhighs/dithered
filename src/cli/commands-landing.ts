import type { LandingPatch, SectionOperation, VariantOperation } from "../core/landing/index.ts";
import type { LandingResult } from "../core/protocol.ts";
import type { SetLandingInput } from "../core/studio-state.ts";
import type { DitheredBackend } from "../server/backend.ts";
import {
  CliError,
  type CliFlags,
  CliOutput,
  EXIT_USAGE,
  parseIntFlag,
  readJsonObjectInput,
  stringFlag,
} from "./config.ts";

const LANDING_UPDATE_KEYS = new Set([
  "patch",
  "variants",
  "reset",
  "preset",
  "randomize",
  "tokensFromPalette",
  "tokens_from_palette",
  "note",
]);

function isSectionOperationArray(value: unknown): value is SectionOperation[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as { op?: unknown }).op === "string",
    )
  );
}

function formatLandingPlain(result: LandingResult): string {
  const { landing, background } = result;
  return [
    `landing | ${landing.layout} layout | ${background.pattern} ${background.width}x${background.height}`,
    `headline: ${JSON.stringify(landing.headline)} | sections: ${landing.sections.length}`,
  ].join("\n");
}

function buildSetLandingInput(flags: CliFlags): SetLandingInput & { note?: string } {
  const filePath = stringFlag(flags, "file");
  let base: SetLandingInput & { note?: string } = {};

  if (filePath !== undefined) {
    const raw = readJsonObjectInput(filePath);
    const hasUpdateKey = Object.keys(raw).some((key) => LANDING_UPDATE_KEYS.has(key));
    const sectionOps = isSectionOperationArray(raw["sections"]) ? raw["sections"] : undefined;

    if (hasUpdateKey || sectionOps !== undefined) {
      const tokensFromPalette =
        raw["tokensFromPalette"] === true || raw["tokens_from_palette"] === true ? true : undefined;
      base = {
        ...(raw["patch"] !== undefined ? { patch: raw["patch"] as LandingPatch } : {}),
        ...(sectionOps !== undefined ? { sections: sectionOps } : {}),
        ...(Array.isArray(raw["variants"])
          ? { variants: raw["variants"] as VariantOperation[] }
          : {}),
        ...(raw["reset"] === true ? { reset: true } : {}),
        ...(typeof raw["preset"] === "string" ? { preset: raw["preset"] } : {}),
        ...(typeof raw["randomize"] === "number" ? { randomize: raw["randomize"] } : {}),
        ...(tokensFromPalette ? { tokensFromPalette: true } : {}),
        ...(typeof raw["note"] === "string" ? { note: raw["note"] } : {}),
      };
    } else {
      base = { patch: raw as LandingPatch };
    }
  }

  const preset = stringFlag(flags, "preset");
  const reset = flags["reset"] === true ? true : undefined;
  const randomize = parseIntFlag(flags, "randomize", { min: 0 });
  const tokensFromPalette = flags["tokens-from-palette"] === true ? true : undefined;
  const note = stringFlag(flags, "note");

  return {
    ...base,
    ...(preset !== undefined ? { preset } : {}),
    ...(reset !== undefined ? { reset } : {}),
    ...(randomize !== undefined ? { randomize } : {}),
    ...(tokensFromPalette !== undefined ? { tokensFromPalette } : {}),
    ...(note !== undefined ? { note } : {}),
  };
}

export async function handleLandingCommand(
  sub: string | undefined,
  flags: CliFlags,
  backend: DitheredBackend,
): Promise<CliOutput> {
  if (!sub || sub === "get") {
    const section = stringFlag(flags, "section");
    const includeHtml = flags["include-html"] === true;

    if (section !== undefined) {
      const result = await backend.getLanding({ section });
      const plain =
        "section" in result
          ? `section ${result.section.id} | revision ${result.section.revision} | generated ${result.section.generated}`
          : JSON.stringify(result);
      return new CliOutput(result, plain);
    }

    const result = await backend.getLanding();
    if ("section" in result) {
      return new CliOutput(result, JSON.stringify(result));
    }

    const payload = includeHtml
      ? result
      : { landing: result.landing, background: result.background };
    const plain = includeHtml
      ? `${formatLandingPlain(result)}\n\n${result.html}`
      : formatLandingPlain(result);
    return new CliOutput(payload, plain);
  }

  if (sub === "set") {
    const input = buildSetLandingInput(flags);
    const result = await backend.setLanding(input);
    return new CliOutput(
      { landing: result.landing, background: result.background },
      formatLandingPlain(result),
    );
  }

  if (sub === "undo") {
    const steps = parseIntFlag(flags, "steps", { min: 1, max: 50 });
    const note = stringFlag(flags, "note");
    const result = await backend.undo({
      target: "landing",
      ...(steps !== undefined ? { steps } : {}),
      ...(note !== undefined ? { note } : {}),
    });

    if ("landing" in result) {
      return new CliOutput(
        { landing: result.landing, background: result.background },
        formatLandingPlain(result),
      );
    }

    return new CliOutput(result, "Undid landing change.");
  }

  throw new CliError(
    EXIT_USAGE,
    "unknown-subcommand",
    `Unknown landing subcommand "${sub}". Expected get, set, or undo.`,
  );
}
