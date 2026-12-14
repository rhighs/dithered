import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  AutoBackend,
  type DitheredBackend,
  EngineBackend,
  HttpBackend,
  resolveServerUrl,
} from "../server/backend.ts";
import { cleanupCaptureResources } from "../server/capture-process.ts";
import { DitheredEngine } from "../server/engine.ts";
import { readPackageVersion } from "../server/http.ts";
import { StudioStateStore } from "../server/state-store.ts";
import { createMcpServer } from "./tools.ts";

export type RunStdioMcpOptions = {
  baseUrl?: string;
  stateFile?: string;
  explicitUrl?: boolean;
  explicitState?: boolean;
  outDir?: string;
  version?: string;
  backend?: DitheredBackend;
};

async function resolveStdioBackend(
  options: RunStdioMcpOptions,
  version: string,
): Promise<DitheredBackend> {
  if (options.backend) {
    return options.backend;
  }

  const baseUrl = resolveServerUrl(options.baseUrl);

  if (options.explicitUrl) {
    return new HttpBackend(baseUrl);
  }

  if (options.explicitState) {
    const store = await StudioStateStore.open(options.stateFile);
    return new EngineBackend(
      new DitheredEngine({
        store,
        baseUrl,
        version,
      }),
      { reloadBeforeOp: true },
    );
  }

  return new AutoBackend({
    baseUrl,
    ...(options.stateFile !== undefined ? { stateFile: options.stateFile } : {}),
    version,
  });
}

export async function runStdioMcp(options: RunStdioMcpOptions = {}): Promise<void> {
  const version = options.version ?? readPackageVersion();
  const backend = await resolveStdioBackend(options, version);

  const server = createMcpServer(backend, {
    ...(options.outDir !== undefined ? { outDir: options.outDir } : {}),
    version,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  let signalExitCode: number | undefined;

  await new Promise<void>((resolveDone) => {
    let settled = false;

    const finish = (exitCode?: number): void => {
      if (settled) {
        return;
      }

      settled = true;
      signalExitCode = exitCode;
      process.stdin.off("end", onStreamEnd);
      process.stdin.off("close", onStreamEnd);
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
      resolveDone();
    };

    const onStreamEnd = (): void => {
      finish();
    };

    const onSigint = (): void => {
      cleanupCaptureResources();
      finish(130);
    };

    const onSigterm = (): void => {
      cleanupCaptureResources();
      finish(143);
    };

    process.stdin.once("end", onStreamEnd);
    process.stdin.once("close", onStreamEnd);
    process.once("SIGINT", onSigint);
    process.once("SIGTERM", onSigterm);
    server.server.onclose = onStreamEnd;
  });

  cleanupCaptureResources();
  await server.close().catch(() => undefined);

  if (signalExitCode !== undefined) {
    process.exitCode = signalExitCode;
  }
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectRun()) {
  void runStdioMcp().then(
    () => {
      process.exit(0);
    },
    (error) => {
      console.error("[dithered-mcp]", error instanceof Error ? error.message : String(error));
      process.exit(1);
    },
  );
}
