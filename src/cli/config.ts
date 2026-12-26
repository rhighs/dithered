import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { decodeOrNull, JsonObject } from "../core/decode.ts";
import { errorMessage } from "../core/errors.ts";
import { resolveServerUrl } from "../server/backend.ts";
import { saveFile } from "../server/files.ts";
import { resolveStateFilePath } from "../server/state-store.ts";

export const EXIT_OK = 0;

export const EXIT_ERROR = 1;

export const EXIT_USAGE = 2;

export const EXIT_SERVER = 3;

export type CliFlags = Readonly<Record<string, string | boolean | undefined>>;

export type CliConfig = {
  readonly url: string;
  readonly stateFile: string;
  readonly explicitUrl: boolean;
  readonly explicitState: boolean;
  readonly json: boolean;
  readonly isTTY: boolean;
};

export class CliError extends Error {
  readonly exitCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(exitCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
    this.code = code;
    this.details = details;
  }
}

export class CliOutput {
  readonly data: unknown;
  readonly plain: string;
  readonly exitCode: number;

  constructor(data: unknown, plain: string, exitCode = EXIT_OK) {
    this.data = data;
    this.plain = plain;
    this.exitCode = exitCode;
  }
}

let stdinReaderOverride: (() => string) | null = null;

export function setStdinReaderForTests(reader: (() => string) | null): void {
  stdinReaderOverride = reader;
}

export function resolveCliConfig(flags: CliFlags, isTTY: boolean): CliConfig {
  const flagUrl =
    typeof flags["url"] === "string" && flags["url"].trim().length > 0 ? flags["url"] : undefined;
  const flagState =
    typeof flags["state"] === "string" && flags["state"].trim().length > 0
      ? flags["state"]
      : undefined;

  return {
    url: resolveServerUrl(flagUrl),
    stateFile: resolveStateFilePath(flagState),
    explicitUrl: flagUrl !== undefined,
    explicitState: flagState !== undefined,
    json: flags["json"] === true || !isTTY,
    isTTY,
  };
}

export function stringFlag(flags: CliFlags, key: string): string | undefined {
  const value = flags[key];
  return typeof value === "string" ? value : undefined;
}

export function parseIntFlag(
  flags: CliFlags,
  key: string,
  bounds?: { min?: number; max?: number },
): number | undefined {
  const raw = stringFlag(flags, key);
  if (raw === undefined) {
    return undefined;
  }

  const value = Number(raw.trim());
  if (!Number.isInteger(value)) {
    throw new CliError(
      EXIT_USAGE,
      `invalid-${key}`,
      `Expected integer for --${key}, got "${raw}".`,
    );
  }

  if (bounds?.min !== undefined && value < bounds.min) {
    throw new CliError(
      EXIT_USAGE,
      `invalid-${key}`,
      `Expected --${key} >= ${bounds.min}, got ${value}.`,
    );
  }

  if (bounds?.max !== undefined && value > bounds.max) {
    throw new CliError(
      EXIT_USAGE,
      `invalid-${key}`,
      `Expected --${key} <= ${bounds.max}, got ${value}.`,
    );
  }

  return value;
}

export function parseNumberFlag(
  flags: CliFlags,
  key: string,
  bounds?: { min?: number; max?: number; positive?: boolean },
): number | undefined {
  const raw = stringFlag(flags, key);
  if (raw === undefined) {
    return undefined;
  }

  const value = Number(raw.trim());
  if (!Number.isFinite(value)) {
    throw new CliError(EXIT_USAGE, `invalid-${key}`, `Expected number for --${key}, got "${raw}".`);
  }

  if (bounds?.positive && value <= 0) {
    throw new CliError(EXIT_USAGE, `invalid-${key}`, `Expected positive --${key}, got ${value}.`);
  }

  if (bounds?.min !== undefined && value < bounds.min) {
    throw new CliError(
      EXIT_USAGE,
      `invalid-${key}`,
      `Expected --${key} >= ${bounds.min}, got ${value}.`,
    );
  }

  if (bounds?.max !== undefined && value > bounds.max) {
    throw new CliError(
      EXIT_USAGE,
      `invalid-${key}`,
      `Expected --${key} <= ${bounds.max}, got ${value}.`,
    );
  }

  return value;
}

export function parseEnumFlag<T extends string>(
  flags: CliFlags,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const raw = stringFlag(flags, key);
  if (raw === undefined) {
    return undefined;
  }

  const normalized = raw.trim();
  const match = allowed.find((entry) => entry === normalized);
  if (!match) {
    throw new CliError(
      EXIT_USAGE,
      `invalid-${key}`,
      `Expected --${key} to be one of ${allowed.join(", ")}, got "${raw}".`,
    );
  }

  return match;
}

export function parseJsonObjectString(raw: string, label: string): typeof JsonObject.Type {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new CliError(
      EXIT_USAGE,
      "invalid-json",
      `Could not parse JSON for ${label}: ${errorMessage(error)}`,
    );
  }

  const object = decodeOrNull(JsonObject, parsed);
  if (!object) {
    throw new CliError(EXIT_USAGE, "invalid-json", `Expected a JSON object for ${label}.`);
  }

  return object;
}

export function readJsonObjectInput(source: string): typeof JsonObject.Type {
  let raw: string;

  try {
    if (source === "-") {
      raw = stdinReaderOverride ? stdinReaderOverride() : readFileSync(0, "utf8");
    } else {
      const expanded = source.replace(/^~(?=\/)/, homedir());
      const target = isAbsolute(expanded) ? expanded : resolve(process.cwd(), expanded);
      raw = readFileSync(target, "utf8");
    }
  } catch (error) {
    const label = source === "-" ? "stdin" : `"${source}"`;
    throw new CliError(
      EXIT_USAGE,
      "invalid-input-file",
      `Could not read ${label}: ${errorMessage(error)}`,
    );
  }

  return parseJsonObjectString(raw, source === "-" ? "stdin" : `"${source}"`);
}

export function resolveOutputPath(raw: string): string {
  const expanded = raw.replace(/^~(?=\/)/, homedir());
  return isAbsolute(expanded) ? expanded : resolve(process.cwd(), expanded);
}

export async function writeOutput(filePath: string, content: string | Buffer): Promise<string> {
  const target = resolveOutputPath(filePath);
  await saveFile(target, content);
  return target;
}

export function openInBrowser(url: string): void {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];

  const child = spawn(command, args, { stdio: "ignore", detached: true });
  child.once("error", () => undefined);
  child.unref();
}
