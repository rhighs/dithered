import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import { EXIT_ERROR, EXIT_OK, EXIT_USAGE } from "../../src/cli/config.ts";
import { runCli } from "../../src/cli/index.ts";
import type { Envelope, ServerToTabMessage } from "../../src/core/protocol.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { HttpBackend } from "../../src/server/backend.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const execFileAsync = promisify(execFile);

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const BUILT_CLI = resolve(REPO_ROOT, "dist-node", "cli", "index.js");

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const tempDirs: string[] = [];

const runningServers: RunningDitheredServer[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-cli-live-test-"));
  tempDirs.push(dir);
  return dir;
}

function cleanEnv(overrides: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }

  return { ...env, ...overrides };
}

afterEach(async () => {
  while (runningServers.length > 0) {
    const server = runningServers.pop();
    if (server) {
      await server.close();
    }
  }

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("dithered CLI live server, MCP parity, and validation", () => {
  test("attaches to running dithered serve for live updates and render video", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const ws = new WebSocket(`${server.url.replace("http://", "ws://")}/ws`);
    const messages: ServerToTabMessage[] = [];
    const waiters: ((msg: ServerToTabMessage) => void)[] = [];

    ws.on("message", (raw) => {
      const parsed = JSON.parse(String(raw)) as ServerToTabMessage;
      const waiter = waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        messages.push(parsed);
      }
    });

    const nextMessage = (): Promise<ServerToTabMessage> => {
      const queued = messages.shift();
      if (queued) {
        return Promise.resolve(queued);
      }

      return new Promise((resolveMsg) => {
        waiters.push(resolveMsg);
      });
    };

    await new Promise<void>((resolveOpen, rejectOpen) => {
      ws.once("open", () => resolveOpen());
      ws.once("error", rejectOpen);
    });
    ws.send(JSON.stringify({ hello: "dither", url: server.url }));
    await nextMessage();

    try {
      const status = await runCli(["status", "--url", server.url], { isTTY: false });
      expect(status.exitCode).toBe(EXIT_OK);
      const statusData = JSON.parse(status.stdout);
      expect(statusData.running).toBe(true);
      expect(statusData.tabs).toBe(1);

      const videoOut = join(dir, "out", "loop.webm");
      const videoPromise = runCli(
        [
          "render",
          "video",
          "--url",
          server.url,
          "--width",
          "96",
          "--height",
          "96",
          "--format",
          "webm",
          "--seconds",
          "2",
          "--fps",
          "24",
          "--cycles",
          "1",
          "--out",
          videoOut,
        ],
        { isTTY: false },
      );

      let envelope: Envelope | undefined;
      while (!envelope) {
        const msg = await nextMessage();
        if ("request" in msg && msg.request.type === "render_video") {
          envelope = msg;
        }
      }

      ws.send(
        JSON.stringify({
          id: envelope.id,
          ok: true,
          result: {
            mime: "video/webm",
            data: Buffer.from("cli-video-bytes").toString("base64"),
            width: 96,
            height: 96,
            bytes: 15,
          },
        }),
      );

      const videoRes = await videoPromise;
      expect(videoRes.exitCode).toBe(EXIT_OK);
      expect((await readFile(videoOut)).toString("utf8")).toBe("cli-video-bytes");
    } finally {
      ws.close();
    }
  });

  test("honors explicit --state and --url flags in stdio dithered mcp", async () => {
    const dir = await makeTempDir();
    const serverState = join(dir, "server-state.json");
    const isolatedState = join(dir, "isolated-state.json");
    const server = await startDitheredServer({
      port: 0,
      stateFile: serverState,
    });
    runningServers.push(server);

    const isolatedTransport = new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_CLI, "mcp", "--state", isolatedState],
      env: cleanEnv({ DITHERED_URL: server.url }),
      stderr: "pipe",
    });
    const isolatedClient = new Client({ name: "mcp-explicit-state", version: "1.0.0" });
    await isolatedClient.connect(isolatedTransport);

    try {
      const result = await isolatedClient.callTool({
        name: "set_design",
        arguments: { mode: "background", params: { seed: 321 } },
      });
      expect(result.isError).not.toBe(true);
    } finally {
      await isolatedClient.close();
    }

    expect(server.engine.getDesign().design.background.seed).not.toBe(321);
    const savedIsolated = JSON.parse(await readFile(isolatedState, "utf8")) as {
      design: { background: { seed: number } };
    };
    expect(savedIsolated.design.background.seed).toBe(321);

    const badUrlTransport = new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_CLI, "mcp", "--url", "http://127.0.0.1:1"],
      env: cleanEnv({ DITHERED_STATE_FILE: isolatedState }),
      stderr: "pipe",
    });
    const badUrlClient = new Client({ name: "mcp-explicit-url", version: "1.0.0" });
    await badUrlClient.connect(badUrlTransport);

    try {
      const unreachable = await badUrlClient.callTool({ name: "get_design", arguments: {} });
      expect(unreachable.isError).toBe(true);
    } finally {
      await badUrlClient.close();
    }
  }, 30_000);

  test("resolves relative local image paths against client cwd over HttpBackend", async () => {
    const dir = await makeTempDir();
    const clientDir = join(dir, "client-cwd");
    await mkdir(clientDir, { recursive: true });
    await writeFile(join(clientDir, "local-asset.png"), Buffer.from(PNG_1X1_BASE64, "base64"));

    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const previousCwd = process.cwd();
    process.chdir(clientDir);

    try {
      const client = new HttpBackend(server.url);
      const updated = await client.loadImage({ path: "./local-asset.png", mode: "background" });
      expect(updated.name).toBe("local-asset.png");
      expect(updated.design.background.pattern).toBe("image");
      expect(server.engine.getState().media.image?.data).toBe(PNG_1X1_BASE64);
    } finally {
      process.chdir(previousCwd);
    }
  });

  test("rejects malformed --file design payloads and aligns empty-undo exit codes across headless and server", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");
    const badFile = join(dir, "bad-design.json");
    await writeFile(badFile, JSON.stringify({ mode: "format" }));

    const badRes = await runCli(["design", "set", "--state", stateFile, "--file", badFile], {
      isTTY: false,
    });
    expect(badRes.exitCode).toBe(EXIT_USAGE);

    const afterBad = await runCli(["design", "get", "--state", stateFile], { isTTY: false });
    expect(afterBad.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(afterBad.stdout).design.mode).toBe("avatar");

    const headlessUndo = await runCli(["design", "undo", "--state", stateFile], { isTTY: false });
    expect(headlessUndo.exitCode).toBe(EXIT_USAGE);

    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "server-state.json"),
    });
    runningServers.push(server);

    const serverUndo = await runCli(["design", "undo", "--url", server.url], { isTTY: false });
    expect(serverUndo.exitCode).toBe(EXIT_USAGE);

    await writeFile(badFile, JSON.stringify({ params: { cells: "x" } }));
    const missing = join(dir, "missing.png");
    for (const target of [
      ["--state", stateFile],
      ["--url", server.url],
    ]) {
      for (const [args, message] of [
        [["design", "set", "--file", badFile], "params.cells"],
        [["design", "set", "--params", '{"cells":"x"}'], "params.cells"],
        [["design", "randomize", "--keep", "palette,colour"], "keep.1"],
        [["media", "load-image", missing], missing],
      ] as const) {
        const refused = await runCli([...args, ...target], { isTTY: false });
        expect(refused.exitCode, args.join(" ")).toBe(EXIT_USAGE);
        expect(refused.stderr, args.join(" ")).toContain(message);
      }
    }

    const out = join(badFile, "art.html");
    const unwritable = await runCli(["export", "html", "--state", stateFile, "--out", out], {
      isTTY: false,
    });
    expect(unwritable.exitCode).toBe(EXIT_ERROR);
    expect(unwritable.stderr).toContain(`Could not write ${out}`);
  });

  test("executes built dist-node/cli/index.js binary for CLI and stdio MCP", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");

    const { stdout } = await execFileAsync(
      process.execPath,
      [BUILT_CLI, "design", "get", "--state", stateFile, "--json"],
      { env: cleanEnv({ DITHERED_URL: "http://127.0.0.1:1" }) },
    );
    const designPayload = JSON.parse(stdout);
    expect(designPayload.design.mode).toBe("avatar");

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_CLI, "mcp"],
      env: cleanEnv({
        DITHERED_URL: "http://127.0.0.1:1",
        DITHERED_STATE_FILE: stateFile,
      }),
      stderr: "pipe",
    });
    const client = new Client({ name: "cli-mcp-bin-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
    } finally {
      await client.close();
    }
  }, 30_000);
});
