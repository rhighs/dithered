import { PLACEMENTS, type Placement } from "./embed.ts";
import { DEFAULTS, FORMATS, type Mode } from "./params.ts";
import { ValidationError } from "./safety.ts";
import type {
  ExportHtmlInput,
  RandomizeDesignInput,
  SetDesignInput,
  SetLandingInput,
  UndoInput,
} from "./studio-model.ts";

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function assertMode(value: unknown, field = "mode"): asserts value is Mode {
  if (value !== "avatar" && value !== "background") {
    throw new ValidationError(`${field} must be "avatar" or "background".`);
  }
}

export function assertPlacement(value: unknown): asserts value is Placement {
  if (typeof value !== "string" || !PLACEMENTS.some((entry) => entry.id === value)) {
    throw new ValidationError('placement must be "page", "fill", or "inline".');
  }
}

export function validateSetDesignInput(input: unknown): asserts input is SetDesignInput {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Design update input must be an object.");
  }

  if (input["mode"] !== undefined) {
    assertMode(input["mode"]);
  }

  if (input["params"] !== undefined && !isPlainRecord(input["params"])) {
    throw new ValidationError("params must be an object.");
  }

  if (input["reset"] !== undefined && typeof input["reset"] !== "boolean") {
    throw new ValidationError("reset must be a boolean.");
  }

  if (input["preset"] !== undefined && typeof input["preset"] !== "string") {
    throw new ValidationError("preset must be a string.");
  }

  const format = input["format"];
  if (format !== undefined) {
    if (!isPlainRecord(format) || typeof format["id"] !== "string") {
      throw new ValidationError("format must be an object with a valid id.");
    }

    if (!FORMATS.some((entry) => entry.id === format["id"])) {
      throw new ValidationError(
        `Unknown format "${format["id"]}". Known: ${FORMATS.map((entry) => entry.id).join(", ")}`,
      );
    }

    if (
      format["width"] !== undefined &&
      (typeof format["width"] !== "number" ||
        !Number.isFinite(format["width"]) ||
        format["width"] < 16 ||
        format["width"] > 4096)
    ) {
      throw new ValidationError("format.width must be between 16 and 4096.");
    }

    if (
      format["height"] !== undefined &&
      (typeof format["height"] !== "number" ||
        !Number.isFinite(format["height"]) ||
        format["height"] < 16 ||
        format["height"] > 4096)
    ) {
      throw new ValidationError("format.height must be between 16 and 4096.");
    }
  }
}

export function validateRandomizeDesignInput(
  input: unknown,
): asserts input is RandomizeDesignInput {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Randomize input must be an object.");
  }

  if (input["mode"] !== undefined) {
    assertMode(input["mode"]);
  }

  if (
    input["seed"] !== undefined &&
    (typeof input["seed"] !== "number" || !Number.isFinite(input["seed"]))
  ) {
    throw new ValidationError("seed must be a finite number.");
  }

  if (
    input["keep"] !== undefined &&
    (!Array.isArray(input["keep"]) ||
      !input["keep"].every((key) => typeof key === "string" && Object.hasOwn(DEFAULTS, key)))
  ) {
    throw new ValidationError("keep must be an array of valid parameter names.");
  }
}

export function validateExportHtmlInput(input: unknown): asserts input is ExportHtmlInput {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Export HTML input must be an object.");
  }

  if (input["mode"] !== undefined) {
    assertMode(input["mode"]);
  }

  if (input["placement"] !== undefined) {
    assertPlacement(input["placement"]);
  }

  if (input["page"] !== undefined && typeof input["page"] !== "boolean") {
    throw new ValidationError("page must be a boolean.");
  }

  if (
    (input["width"] !== undefined &&
      (typeof input["width"] !== "number" || !Number.isFinite(input["width"]))) ||
    (input["height"] !== undefined &&
      (typeof input["height"] !== "number" || !Number.isFinite(input["height"])))
  ) {
    throw new ValidationError("width and height must be finite numbers.");
  }
}

export function validateSetLandingInput(input: unknown): asserts input is SetLandingInput {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Landing update input must be an object.");
  }

  if (input["patch"] !== undefined && !isPlainRecord(input["patch"])) {
    throw new ValidationError("patch must be an object.");
  }

  if (
    input["sections"] !== undefined &&
    (!Array.isArray(input["sections"]) || !input["sections"].every((entry) => isPlainRecord(entry)))
  ) {
    throw new ValidationError("sections must be an array of section operations.");
  }

  if (
    input["variants"] !== undefined &&
    (!Array.isArray(input["variants"]) || !input["variants"].every((entry) => isPlainRecord(entry)))
  ) {
    throw new ValidationError("variants must be an array of variant operations.");
  }

  if (input["reset"] !== undefined && typeof input["reset"] !== "boolean") {
    throw new ValidationError("reset must be a boolean.");
  }

  if (input["preset"] !== undefined && typeof input["preset"] !== "string") {
    throw new ValidationError("preset must be a string.");
  }

  if (
    input["randomize"] !== undefined &&
    (typeof input["randomize"] !== "number" || !Number.isFinite(input["randomize"]))
  ) {
    throw new ValidationError("randomize must be a finite number.");
  }

  if (input["tokensFromPalette"] !== undefined && typeof input["tokensFromPalette"] !== "boolean") {
    throw new ValidationError("tokensFromPalette must be a boolean.");
  }
}

export function validateUndoInput(input: unknown): asserts input is UndoInput {
  if (!isPlainRecord(input) || (input["target"] !== "design" && input["target"] !== "landing")) {
    throw new ValidationError('target must be "design" or "landing".');
  }

  if (
    input["steps"] !== undefined &&
    (typeof input["steps"] !== "number" || !Number.isFinite(input["steps"]) || input["steps"] < 1)
  ) {
    throw new ValidationError("steps must be a positive number.");
  }
}
