import { decodeInput } from "../core/decode.ts";
import {
  COLOR_MAPS,
  FITS,
  FORMATS,
  type FormatId,
  IMAGE_BLENDS,
  type Mode,
  PARAM_BOUNDS,
} from "../core/params.ts";
import type { DesignResult } from "../core/protocol.ts";
import { RandomizeSchema, type SetDesignInput, SetDesignSchema } from "../core/studio-inputs.ts";
import type { DitheredBackend } from "../server/backend.ts";
import {
  CliError,
  type CliFlags,
  CliOutput,
  EXIT_USAGE,
  parseEnumFlag,
  parseIntFlag,
  parseJsonObjectString,
  parseNumberFlag,
  readJsonObjectInput,
  stringFlag,
} from "./config.ts";

const MODES = ["avatar", "background"] as const;

const FORMAT_IDS = FORMATS.map((entry) => entry.id);

const FIT_IDS = FITS.map((entry) => entry.id);

const COLOR_MAP_IDS = COLOR_MAPS.map((entry) => entry.id);

const IMAGE_BLEND_IDS = IMAGE_BLENDS.map((entry) => entry.id);

const DESIGN_ENVELOPE_KEYS = new Set(["mode", "params", "reset", "format", "note"]);

function formatDesignPlain(result: DesignResult): string {
  const active = result.design[result.design.mode];
  const where =
    result.design.mode === "background"
      ? ` ${result.design.format.width}x${result.design.format.height} (${result.design.format.id})`
      : "";

  return `${result.design.mode}${where} | ${active.pattern} | seed ${active.seed} | ${active.cells} cells | ${active.ditherMode} | ${active.palette.join(" ")}`;
}

function buildSetDesignInput(flags: CliFlags): SetDesignInput {
  const filePath = stringFlag(flags, "file");
  let base: SetDesignInput = {};

  if (filePath !== undefined) {
    const raw = readJsonObjectInput(filePath);
    const hasEnvelope = Object.keys(raw).some((key) => DESIGN_ENVELOPE_KEYS.has(key));
    base = decodeInput(SetDesignSchema, hasEnvelope ? raw : { params: raw });
  }

  const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
  const reset = flags["reset"] === true ? true : undefined;
  const note = stringFlag(flags, "note");
  const rawParams = stringFlag(flags, "params");
  const flagParams =
    rawParams !== undefined
      ? decodeInput(SetDesignSchema, { params: parseJsonObjectString(rawParams, "--params") })
          .params
      : undefined;

  const formatId = parseEnumFlag<FormatId>(flags, "format", FORMAT_IDS);
  const width = parseIntFlag(flags, "width", { min: 16, max: 4096 });
  const height = parseIntFlag(flags, "height", { min: 16, max: 4096 });

  let format = base.format;
  if (formatId !== undefined || width !== undefined || height !== undefined) {
    const targetId = formatId ?? base.format?.id ?? "custom";
    format = {
      id: targetId,
      ...(width !== undefined
        ? { width }
        : base.format?.width !== undefined
          ? { width: base.format.width }
          : {}),
      ...(height !== undefined
        ? { height }
        : base.format?.height !== undefined
          ? { height: base.format.height }
          : {}),
    };
  }

  const mergedParams =
    base.params || flagParams ? { ...(base.params ?? {}), ...(flagParams ?? {}) } : undefined;

  return {
    ...base,
    ...(mode !== undefined ? { mode } : {}),
    ...(reset !== undefined ? { reset } : {}),
    ...(mergedParams !== undefined ? { params: mergedParams } : {}),
    ...(format !== undefined ? { format } : {}),
    ...(note !== undefined ? { note } : {}),
  };
}

export async function handleDesignCommand(
  sub: string | undefined,
  flags: CliFlags,
  backend: DitheredBackend,
): Promise<CliOutput> {
  if (!sub || sub === "get") {
    const result = await backend.getDesign();
    return new CliOutput(result, `${formatDesignPlain(result)}\n${result.url}`);
  }

  if (sub === "set") {
    const input = buildSetDesignInput(flags);
    const result = await backend.setDesign(input);
    return new CliOutput(result, formatDesignPlain(result));
  }

  if (sub === "randomize") {
    const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
    const seed = parseIntFlag(flags, "seed", { min: 0 });
    const keep = stringFlag(flags, "keep")
      ?.split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    const note = stringFlag(flags, "note");

    const result = await backend.randomize(
      decodeInput(RandomizeSchema, {
        ...(mode !== undefined ? { mode } : {}),
        ...(seed !== undefined ? { seed } : {}),
        ...(keep !== undefined && keep.length > 0 ? { keep } : {}),
        ...(note !== undefined ? { note } : {}),
      }),
    );

    return new CliOutput(result, formatDesignPlain(result));
  }

  if (sub === "undo") {
    const steps = parseIntFlag(flags, "steps", { min: 1, max: 50 });
    const note = stringFlag(flags, "note");
    const result = await backend.undo({
      ...(steps !== undefined ? { steps } : {}),
      ...(note !== undefined ? { note } : {}),
    });
    return new CliOutput(result, formatDesignPlain(result));
  }

  throw new CliError(
    EXIT_USAGE,
    "unknown-subcommand",
    `Unknown design subcommand "${sub}". Expected get, set, randomize, or undo.`,
  );
}

export async function handleMediaCommand(
  sub: string | undefined,
  rest: readonly string[],
  flags: CliFlags,
  backend: DitheredBackend,
): Promise<CliOutput> {
  if (sub === "load-image") {
    const source = rest[0];
    if (!source) {
      throw new CliError(
        EXIT_USAGE,
        "missing-source",
        "Expected a local file path or HTTP(S) URL: dithered media load-image <path-or-url>",
      );
    }

    const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
    const extractPalette = parseIntFlag(flags, "extract-palette", { min: 2, max: 8 });
    const fit = parseEnumFlag(flags, "fit", FIT_IDS);
    const colorMap = parseEnumFlag(flags, "color-map", COLOR_MAP_IDS);
    const imageMix = parseNumberFlag(flags, "image-mix", PARAM_BOUNDS.imageMix);
    const imageBlend = parseEnumFlag(flags, "image-blend", IMAGE_BLEND_IDS);
    const note = stringFlag(flags, "note");

    const result = await backend.loadImage({
      path: source,
      ...(mode !== undefined ? { mode } : {}),
      ...(extractPalette !== undefined ? { extractPalette } : {}),
      ...(fit !== undefined ? { fit } : {}),
      ...(colorMap !== undefined ? { colorMap } : {}),
      ...(imageMix !== undefined ? { imageMix } : {}),
      ...(imageBlend !== undefined ? { imageBlend } : {}),
      ...(note !== undefined ? { note } : {}),
    });

    return new CliOutput(result, `Loaded ${result.name}\n${formatDesignPlain(result)}`);
  }

  if (sub === "load-logo") {
    const source = rest[0];
    if (!source) {
      throw new CliError(
        EXIT_USAGE,
        "missing-source",
        "Expected a local file path or HTTP(S) URL: dithered media load-logo <path-or-url>",
      );
    }

    const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
    const size = parseNumberFlag(flags, "size", { min: 0.05, max: 2 });
    const tone = parseNumberFlag(flags, "tone", { min: 0, max: 1 });
    const note = stringFlag(flags, "note");

    const result = await backend.loadLogo({
      path: source,
      ...(mode !== undefined ? { mode } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(tone !== undefined ? { tone } : {}),
      ...(note !== undefined ? { note } : {}),
    });

    return new CliOutput(result, `Loaded logo ${result.name}\n${formatDesignPlain(result)}`);
  }

  if (sub === "clear") {
    const what = rest[0];
    if (what !== "image" && what !== "logo") {
      throw new CliError(
        EXIT_USAGE,
        "invalid-media-kind",
        'Expected "image" or "logo": dithered media clear <image|logo>',
      );
    }

    const note = stringFlag(flags, "note");
    const result = await backend.clearMedia(what, note);
    return new CliOutput(result, `Cleared ${what}\n${formatDesignPlain(result)}`);
  }

  throw new CliError(
    EXIT_USAGE,
    "unknown-subcommand",
    `Unknown media subcommand "${sub ?? ""}". Expected load-image, load-logo, or clear.`,
  );
}
