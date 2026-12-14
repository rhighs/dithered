import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { probeServerHealth } from "../../src/server/backend.ts";
import { serveStaticAsset } from "../../src/server/static.ts";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const DIST_DIR = resolve(REPO_ROOT, "dist");

export const BUILT_CLI = resolve(REPO_ROOT, "dist-node", "cli", "index.js");

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type CliExecResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type SpawnedServe = {
  readonly url: string;
  readonly wsUrl: string;
  readonly mcpUrl: string;
  readonly stateFile: string;
  readonly close: () => Promise<void>;
};

export type StaticSpaServer = {
  readonly url: string;
  readonly close: () => Promise<void>;
};

export function assertBuiltArtifacts(): void {
  if (!existsSync(BUILT_CLI)) {
    throw new Error(`Built CLI not found at ${BUILT_CLI}. Run "pnpm run build" first.`);
  }

  if (!existsSync(join(DIST_DIR, "index.html"))) {
    throw new Error(`Built web SPA not found in ${DIST_DIR}. Run "pnpm run build" first.`);
  }
}

export function cleanEnv(overrides: Readonly<Record<string, string>> = {}): Record<string, string> {
  const env: Record<string, string> = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }

  return { ...env, ...overrides };
}

export async function makeTempDir(prefix: string): Promise<string> {
  return await mkdtemp(join(tmpdir(), prefix));
}

export async function removeTempDirs(dirs: string[]): Promise<void> {
  while (dirs.length > 0) {
    const dir = dirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

export function parsePngDimensions(bytes: Buffer): { width: number; height: number } {
  if (bytes.byteLength < 24) {
    throw new Error(`PNG payload is too short (${bytes.byteLength} bytes).`);
  }

  if (!bytes.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error("Buffer does not start with the PNG signature.");
  }

  const ihdr = bytes.toString("ascii", 12, 16);
  if (ihdr !== "IHDR") {
    throw new Error(`Expected IHDR chunk at byte 12, got ${JSON.stringify(ihdr)}.`);
  }

  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

export async function waitFor<T>(
  check: () => Promise<T | null | undefined | false> | T | null | undefined | false,
  timeoutMs = 15_000,
  intervalMs = 100,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const value = await check();
    if (value !== null && value !== undefined && value !== false) {
      return value;
    }

    await delay(intervalMs);
  }

  throw new Error(`Condition did not become truthy within ${timeoutMs}ms.`);
}

export async function runBuiltCli(
  args: readonly string[],
  options: { env?: Readonly<Record<string, string>>; timeoutMs?: number } = {},
): Promise<CliExecResult> {
  assertBuiltArtifacts();

  return await new Promise<CliExecResult>((resolveRun, rejectRun) => {
    const proc = spawn(process.execPath, [BUILT_CLI, ...args], {
      cwd: REPO_ROOT,
      env: cleanEnv(options.env),
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    proc.stdout.on("data", (chunk: Buffer) => {
      stdoutChunks.push(chunk);
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    const timeout = setTimeout(() => {
      proc.kill("SIGKILL");
      rejectRun(new Error(`CLI timed out running: dithered ${args.join(" ")}`));
    }, options.timeoutMs ?? 60_000);

    proc.once("error", (error) => {
      clearTimeout(timeout);
      rejectRun(error);
    });

    proc.once("close", (code) => {
      clearTimeout(timeout);
      resolveRun({
        exitCode: code ?? 1,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
      });
    });
  });
}

export async function spawnServeProcess(options: {
  stateFile: string;
  host?: string;
  env?: Readonly<Record<string, string>>;
}): Promise<SpawnedServe> {
  assertBuiltArtifacts();

  const args = [
    BUILT_CLI,
    "serve",
    "--host",
    options.host ?? "127.0.0.1",
    "--port",
    "0",
    "--no-open",
    "--state",
    options.stateFile,
    "--json",
  ];

  const proc = spawn(process.execPath, args, {
    cwd: REPO_ROOT,
    env: cleanEnv(options.env),
    stdio: ["ignore", "pipe", "pipe"],
  });

  const exited = Promise.withResolvers<void>();
  proc.once("close", () => exited.resolve());

  let stdoutBuffer = "";
  let stderrBuffer = "";
  const ready = Promise.withResolvers<{
    url: string;
    wsUrl: string;
    mcpUrl: string;
    stateFile: string;
  }>();

  proc.stdout.on("data", (chunk: Buffer) => {
    stdoutBuffer += chunk.toString("utf8");
    const newline = stdoutBuffer.indexOf("\n");
    if (newline < 0) {
      return;
    }

    const line = stdoutBuffer.slice(0, newline).trim();
    if (!line) {
      return;
    }

    try {
      const parsed = JSON.parse(line) as {
        url?: unknown;
        wsUrl?: unknown;
        mcpUrl?: unknown;
        stateFile?: unknown;
      };

      if (
        typeof parsed.url === "string" &&
        typeof parsed.wsUrl === "string" &&
        typeof parsed.mcpUrl === "string" &&
        typeof parsed.stateFile === "string"
      ) {
        ready.resolve({
          url: parsed.url,
          wsUrl: parsed.wsUrl,
          mcpUrl: parsed.mcpUrl,
          stateFile: parsed.stateFile,
        });
      }
    } catch (error) {
      ready.reject(error instanceof Error ? error : new Error(String(error)));
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    stderrBuffer += chunk.toString("utf8");
  });

  proc.once("error", (error) => {
    ready.reject(error);
  });

  proc.once("exit", (code, signal) => {
    ready.reject(
      new Error(
        `dithered serve exited early (${signal ?? code}). stderr: ${stderrBuffer.trim() || "(empty)"}`,
      ),
    );
  });

  const close = async (): Promise<void> => {
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill("SIGTERM");
      const force = setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) {
          proc.kill("SIGKILL");
        }
      }, 3_000);

      try {
        await exited.promise;
      } finally {
        clearTimeout(force);
      }
    }
  };

  try {
    const info = await Promise.race([
      ready.promise,
      delay(30_000).then(() => {
        throw new Error(
          `Timed out waiting for dithered serve startup JSON. stderr: ${stderrBuffer.trim() || "(empty)"}`,
        );
      }),
    ]);

    await waitFor(async () => {
      const health = await probeServerHealth(info.url, 400);
      return health?.ok === true ? health : null;
    }, 10_000);

    return { ...info, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function startStaticSpaServer(distDir: string = DIST_DIR): Promise<StaticSpaServer> {
  assertBuiltArtifacts();

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    serveStaticAsset(req, res, url, distDir);
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  const address = server.address() as AddressInfo | null;
  if (!address) {
    server.close();
    throw new Error("Static SPA test server did not bind a port.");
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolveClose, rejectClose) => {
        server.close((error) => {
          if (error) {
            rejectClose(error);
          } else {
            resolveClose();
          }
        });
      });
    },
  };
}
