#!/usr/bin/env node

import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runStdioMcp } from "../mcp/stdio.ts";
import type { McpToolName } from "../mcp/tools.ts";
import { readPackageVersion } from "../server/http.ts";
import { type CliBackendOverrides, mapErrorToCliError, resolveCliBackend } from "./client.ts";
import { handleDesignCommand, handleMediaCommand } from "./commands-design.ts";
import { handleLandingCommand } from "./commands-landing.ts";
import { handleExportCommand, handleRenderCommand } from "./commands-output.ts";
import {
  handleOpenCommand,
  handleOptionsCommand,
  handleStatusCommand,
  runServeCommand,
} from "./commands-server.ts";
import {
  CliError,
  type CliFlags,
  type CliOutput,
  EXIT_OK,
  EXIT_USAGE,
  resolveCliConfig,
} from "./config.ts";
import { CLI_HELP } from "./help.ts";

export const CLI_MCP_PARITY: Readonly<Record<McpToolName, string>> = {
  describe_options: "options",
  get_design: "design get",
  set_design: "design set",
  randomize: "design randomize",
  load_image: "media load-image",
  load_logo: "media load-logo",
  clear_media: "media clear",
  render_image: "render image",
  render_video: "render video",
  export_html: "export html",
  get_landing: "landing get",
  set_landing: "landing set",
  render_landing: "render landing",
  export_landing: "export landing",
  undo: "design undo / landing undo",
};

const FLAG_OPTIONS = {
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
  url: { type: "string" },
  state: { type: "string" },
  host: { type: "string" },
  port: { type: "string" },
  "no-open": { type: "boolean" },
  mode: { type: "string" },
  preset: { type: "string" },
  reset: { type: "boolean" },
  params: { type: "string" },
  file: { type: "string", short: "f" },
  format: { type: "string" },
  width: { type: "string" },
  height: { type: "string" },
  seed: { type: "string" },
  keep: { type: "string" },
  steps: { type: "string" },
  note: { type: "string" },
  "extract-palette": { type: "string" },
  fit: { type: "string" },
  "color-map": { type: "string" },
  size: { type: "string" },
  tone: { type: "string" },
  section: { type: "string" },
  "include-html": { type: "boolean" },
  randomize: { type: "string" },
  "tokens-from-palette": { type: "boolean" },
  device: { type: "string" },
  scale: { type: "string" },
  "full-page": { type: "boolean" },
  viewport: { type: "boolean" },
  seconds: { type: "string" },
  fps: { type: "string" },
  cycles: { type: "string" },
  placement: { type: "string" },
  page: { type: "boolean" },
  out: { type: "string", short: "o" },
} as const;

export type RunCliOptions = CliBackendOverrides & {
  isTTY?: boolean;
  opener?: (url: string) => void;
  waitForShutdown?: () => Promise<void>;
};

export type RunCliResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

function formatCliError(error: CliError, json: boolean): string {
  if (json) {
    return `${JSON.stringify({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    })}\n`;
  }

  return `error [${error.code}]: ${error.message}\n`;
}

export async function runCli(
  argv: readonly string[],
  options: RunCliOptions = {},
): Promise<RunCliResult> {
  const isTTY = options.isTTY ?? Boolean(process.stdout.isTTY);
  let parsed: ReturnType<
    typeof parseArgs<{ options: typeof FLAG_OPTIONS; allowPositionals: true }>
  >;

  try {
    parsed = parseArgs({
      args: [...argv],
      options: FLAG_OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const cliError = new CliError(EXIT_USAGE, "invalid-flags", message);
    return {
      exitCode: cliError.exitCode,
      stdout: "",
      stderr: formatCliError(cliError, argv.includes("--json") || !isTTY),
    };
  }

  const flags = parsed.values as CliFlags;
  const config = resolveCliConfig(flags, isTTY);
  const [command, sub, ...rest] = parsed.positionals;

  if (flags["version"] === true) {
    const version = readPackageVersion();
    return {
      exitCode: EXIT_OK,
      stdout: config.json ? `${JSON.stringify({ version })}\n` : `${version}\n`,
      stderr: "",
    };
  }

  if (!command || command === "help" || flags["help"] === true) {
    return { exitCode: EXIT_OK, stdout: `${CLI_HELP}\n`, stderr: "" };
  }

  try {
    if (command === "serve") {
      const chunks: string[] = [];
      await runServeCommand(flags, config, {
        writeStdout: (text) => {
          chunks.push(text);
        },
        ...(options.opener !== undefined ? { opener: options.opener } : {}),
        ...(options.waitForShutdown !== undefined
          ? { waitForShutdown: options.waitForShutdown }
          : {}),
      });
      return { exitCode: EXIT_OK, stdout: chunks.join(""), stderr: "" };
    }

    if (command === "mcp") {
      await runStdioMcp({
        baseUrl: config.url,
        stateFile: config.stateFile,
        explicitUrl: config.explicitUrl,
        explicitState: config.explicitState,
        ...(options.backend !== undefined ? { backend: options.backend } : {}),
      });
      return { exitCode: EXIT_OK, stdout: "", stderr: "" };
    }

    let output: CliOutput;

    if (command === "open") {
      output = await handleOpenCommand(config, options.opener);
    } else if (command === "status") {
      output = await handleStatusCommand(config);
    } else {
      const resolved = await resolveCliBackend(config, options);

      if (command === "options") {
        output = await handleOptionsCommand(resolved.backend);
      } else if (command === "design") {
        output = await handleDesignCommand(sub, flags, resolved.backend);
      } else if (command === "media") {
        output = await handleMediaCommand(sub, rest, flags, resolved.backend);
      } else if (command === "landing") {
        output = await handleLandingCommand(sub, flags, resolved.backend);
      } else if (command === "render") {
        output = await handleRenderCommand(sub, flags, resolved.backend);
      } else if (command === "export") {
        output = await handleExportCommand(sub, flags, resolved.backend);
      } else {
        throw new CliError(
          EXIT_USAGE,
          "unknown-command",
          `Unknown command "${command}". Run "dithered --help" to list available commands.`,
        );
      }
    }

    const stdout = config.json ? `${JSON.stringify(output.data)}\n` : `${output.plain}\n`;
    return { exitCode: output.exitCode, stdout, stderr: "" };
  } catch (error) {
    const cliError = mapErrorToCliError(error);
    return {
      exitCode: cliError.exitCode,
      stdout: "",
      stderr: formatCliError(cliError, config.json),
    };
  }
}

export function isCliEntryPoint(argv1: string | undefined, modulePath: string): boolean {
  if (!argv1 || argv1.trim().length === 0) {
    return false;
  }

  const resolveReal = (target: string): string => {
    try {
      return realpathSync.native(target);
    } catch {
      return resolve(target);
    }
  };

  const normalizedModule = resolveReal(modulePath);
  const candidates = [argv1];
  if (!/\.(?:[cm]?js|tsx?)$/i.test(argv1)) {
    candidates.push(`${argv1}.js`, `${argv1}.ts`);
  }

  return candidates.some((candidate) => resolveReal(candidate) === normalizedModule);
}

function writeStream(stream: NodeJS.WriteStream, text: string): Promise<void> {
  if (text.length === 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolveWrite) => {
    const onError = (): void => {
      resolveWrite();
    };
    stream.once("error", onError);
    stream.write(text, () => {
      stream.off("error", onError);
      resolveWrite();
    });
  });
}

async function runDirectServe(argv: readonly string[]): Promise<number> {
  const isTTY = Boolean(process.stdout.isTTY);
  const wantJsonFallback = argv.includes("--json") || !isTTY;
  let parsed: ReturnType<
    typeof parseArgs<{ options: typeof FLAG_OPTIONS; allowPositionals: true }>
  >;

  try {
    parsed = parseArgs({
      args: [...argv],
      options: FLAG_OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const cliError = new CliError(EXIT_USAGE, "invalid-flags", message);
    await writeStream(process.stderr, formatCliError(cliError, wantJsonFallback));
    return cliError.exitCode;
  }

  const flags = parsed.values as CliFlags;
  const config = resolveCliConfig(flags, isTTY);

  if (flags["help"] === true) {
    await writeStream(process.stdout, `${CLI_HELP}\n`);
    return EXIT_OK;
  }

  try {
    await runServeCommand(flags, config, {
      writeStdout: (text) => {
        process.stdout.write(text);
      },
    });
    return EXIT_OK;
  } catch (error) {
    const cliError = mapErrorToCliError(error);
    await writeStream(process.stderr, formatCliError(cliError, config.json));
    return cliError.exitCode;
  }
}

if (isCliEntryPoint(process.argv[1], fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  let directServe = false;

  try {
    const probe = parseArgs({
      args: [...argv],
      options: FLAG_OPTIONS,
      allowPositionals: true,
      strict: false,
    });
    directServe = probe.positionals[0] === "serve" && probe.values.help !== true;
  } catch {
    directServe = false;
  }

  if (directServe) {
    void runDirectServe(argv).then((code) => {
      process.exitCode = code;
    });
  } else {
    void runCli(argv).then(async (result) => {
      await writeStream(process.stdout, result.stdout);
      await writeStream(process.stderr, result.stderr);
      process.exitCode = result.exitCode;
    });
  }
}
