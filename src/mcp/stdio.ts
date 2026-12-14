import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AutoBackend, type DitheredBackend } from "../server/backend.ts";
import { readPackageVersion } from "../server/http-server.ts";
import { createMcpServer } from "./tools.ts";

export type RunStdioMcpOptions = {
  baseUrl?: string;
  stateFile?: string;
  outDir?: string;
  version?: string;
  backend?: DitheredBackend;
};

export async function runStdioMcp(options: RunStdioMcpOptions = {}): Promise<void> {
  const version = options.version ?? readPackageVersion();
  const backend =
    options.backend ??
    new AutoBackend({
      ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
      ...(options.stateFile !== undefined ? { stateFile: options.stateFile } : {}),
      version,
    });

  const server = createMcpServer(backend, {
    ...(options.outDir !== undefined ? { outDir: options.outDir } : {}),
    version,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  await new Promise<void>((resolveDone) => {
    let settled = false;

    const finish = (): void => {
      if (settled) return;
      settled = true;
      resolveDone();
    };

    process.stdin.once("end", finish);
    process.stdin.once("close", finish);
    server.server.onclose = finish;
  });

  await server.close().catch(() => undefined);
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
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
