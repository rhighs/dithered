import { type DitheredBackend, probeServerHealth } from "../server/backend.ts";
import { cleanupCaptureResources } from "../server/capture-process.ts";
import { errnoCode, errorMessage } from "../server/errors.ts";
import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  isLoopbackHost,
  readPackageVersion,
  startDitheredServer,
} from "../server/http.ts";
import { StudioStateStore } from "../server/state-store.ts";
import {
  type CliConfig,
  CliError,
  type CliFlags,
  CliOutput,
  EXIT_SERVER,
  EXIT_USAGE,
  openInBrowser,
  parseIntFlag,
  stringFlag,
} from "./config.ts";

export async function handleOpenCommand(
  config: CliConfig,
  opener: (url: string) => void = openInBrowser,
): Promise<CliOutput> {
  opener(config.url);
  return new CliOutput({ opened: true, url: config.url }, `Opened ${config.url}`);
}

export async function handleStatusCommand(config: CliConfig): Promise<CliOutput> {
  const version = readPackageVersion();
  const health = config.explicitState ? null : await probeServerHealth(config.url, 400);

  if (health) {
    const payload = {
      running: true,
      mode: "server" as const,
      url: config.url,
      app: health.app,
      ok: health.ok,
      tabs: health.tabs,
      version: health.version,
      revision: health.revision ?? 0,
      stateFile: health.stateFile ?? config.stateFile,
    };

    const plain = `running | ${payload.url} | tabs ${payload.tabs} | revision ${payload.revision} | state ${payload.stateFile}`;
    return new CliOutput(payload, plain);
  }

  const store = await StudioStateStore.open(config.stateFile);
  const state = store.getState();
  const payload = {
    running: false,
    mode: "headless" as const,
    url: config.url,
    app: "dithered" as const,
    ok: true,
    tabs: 0,
    version,
    revision: state.revision,
    stateFile: store.filePath,
  };

  const plain = `stopped (headless ready) | revision ${payload.revision} | state ${payload.stateFile}`;
  return new CliOutput(payload, plain);
}

export async function handleOptionsCommand(backend: DitheredBackend): Promise<CliOutput> {
  const options = await backend.describeOptions();
  const plain = [
    `patterns (${options.patterns.length}): ${options.patterns.map((entry) => entry.id).join(", ")}`,
    `dithers (${options.dithers.length}): ${options.dithers.map((entry) => entry.id).join(", ")}`,
    `presets (${options.presets.length}): ${options.presets.map((entry) => entry.id).join(", ")}`,
    `formats (${options.formats.length}): ${options.formats.map((entry) => entry.id).join(", ")}`,
    `landing layouts (${options.landing.layouts.length}): ${options.landing.layouts.map((entry) => entry.id).join(", ")}`,
  ].join("\n");

  return new CliOutput(options, plain);
}

export async function runServeCommand(
  flags: CliFlags,
  config: CliConfig,
  io: {
    writeStdout: (text: string) => void;
    opener?: (url: string) => void;
    waitForShutdown?: () => Promise<void>;
  },
): Promise<void> {
  const envPort = process.env["DITHERED_PORT"] ?? process.env["DITHER_PORT"];
  const parsedEnvPort = envPort !== undefined ? Number(envPort) : DEFAULT_PORT;

  if (
    flags["port"] === undefined &&
    (!Number.isInteger(parsedEnvPort) || parsedEnvPort < 0 || parsedEnvPort > 65535)
  ) {
    throw new CliError(EXIT_USAGE, "invalid-port", `Invalid port in environment: "${envPort}".`);
  }

  const port = parseIntFlag(flags, "port", { min: 0, max: 65535 }) ?? parsedEnvPort;
  const host =
    stringFlag(flags, "host") ??
    process.env["DITHERED_HOST"] ??
    process.env["DITHER_HOST"] ??
    DEFAULT_HOST;

  if (host.trim().length === 0) {
    throw new CliError(EXIT_USAGE, "invalid-host", "--host requires a non-empty interface.");
  }

  const shouldOpen = flags["no-open"] !== true;
  let running: Awaited<ReturnType<typeof startDitheredServer>>;

  try {
    running = await startDitheredServer({
      host,
      port,
      stateFile: config.stateFile,
    });
  } catch (error) {
    if (errnoCode(error) === "EADDRINUSE") {
      throw new CliError(
        EXIT_SERVER,
        "address-in-use",
        `Port ${port} is already in use. Pick another with --port, or stop the process holding it.`,
      );
    }

    throw new CliError(EXIT_SERVER, "serve-failed", errorMessage(error));
  }

  const wsUrl = `${running.url.replace("http://", "ws://")}/ws`;
  const mcpUrl = `${running.url}/mcp`;

  if (config.json) {
    io.writeStdout(
      `${JSON.stringify({
        url: running.url,
        host: running.host,
        port: running.port,
        wsUrl,
        mcpUrl,
        stateFile: running.store.filePath,
      })}\n`,
    );
  } else {
    io.writeStdout(`Dithered ${running.url}\n`);
    io.writeStdout(`MCP      ${mcpUrl}\n`);
    io.writeStdout(`State    ${running.store.filePath}\n`);
    if (!isLoopbackHost(running.host)) {
      io.writeStdout(
        `Listening on ${running.host}. Anyone on this network can open ${running.url}.\n`,
      );
    }
    io.writeStdout("Ctrl-C to stop.\n");
  }

  if (shouldOpen) {
    (io.opener ?? openInBrowser)(running.url);
  }

  try {
    if (io.waitForShutdown) {
      await io.waitForShutdown();
    } else {
      await new Promise<void>((resolveSignal) => {
        const onSignal = (): void => {
          process.off("SIGINT", onSignal);
          process.off("SIGTERM", onSignal);
          resolveSignal();
        };

        process.on("SIGINT", onSignal);
        process.on("SIGTERM", onSignal);
      });
    }
  } finally {
    cleanupCaptureResources();
    await running.close();
  }
}
