import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import type { ServerToTabMessage, StateSyncMessage } from "../../src/core/protocol.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const STDIO_ENTRY = resolve(REPO_ROOT, "src", "mcp", "stdio.ts");

const tempDirs: string[] = [];

const runningServers: RunningDitheredServer[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-mcp-stdio-test-"));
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

describe("Stdio MCP runner (src/mcp/stdio.ts)", () => {
  test("runs headlessly against local state file when no server is listening", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [STDIO_ENTRY],
      env: cleanEnv({
        DITHERED_URL: "http://127.0.0.1:1",
        DITHERED_STATE_FILE: stateFile,
        DITHERED_OUT_DIR: dir,
      }),
      stderr: "pipe",
    });

    const client = new Client({ name: "stdio-headless-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());

      await client.callTool({
        name: "set_design",
        arguments: {
          mode: "background",
          preset: "terminal",
          params: { cells: 64 },
          note: "headless stdio edit",
        },
      });

      const exported = await client.callTool({
        name: "export_html",
        arguments: { mode: "background", placement: "inline" },
      });
      const html = (exported.content as { type: string; text?: string }[])[0]?.text ?? "";
      expect(html).toContain("<canvas");

      const persisted = JSON.parse(await readFile(stateFile, "utf8")) as {
        design: { mode: string; background: { cells: number } };
      };
      expect(persisted.design.mode).toBe("background");
      expect(persisted.design.background.cells).toBe(64);
    } finally {
      await client.close();
    }
  }, 30_000);

  test("auto-attaches to running dithered server and broadcasts live edits to connected tabs", async () => {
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
      return new Promise((resolve) => {
        waiters.push(resolve);
      });
    };

    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    ws.send(JSON.stringify({ hello: "dither", url: server.url }));
    await nextMessage();

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [STDIO_ENTRY],
      env: cleanEnv({
        DITHERED_URL: server.url,
        DITHERED_STATE_FILE: join(dir, "unused-state.json"),
      }),
      stderr: "pipe",
    });

    const client = new Client({ name: "stdio-attach-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      await client.callTool({
        name: "set_design",
        arguments: {
          mode: "avatar",
          params: { seed: 321 },
          note: "live stdio sync",
        },
      });

      const sync = (await nextMessage()) as StateSyncMessage;
      expect(sync.type).toBe("state_sync");
      expect(sync.design.avatar.seed).toBe(321);
      expect(sync.note).toBe("live stdio sync");
      expect(server.engine.getDesign().design.avatar.seed).toBe(321);
    } finally {
      await client.close();
      ws.close();
    }
  }, 30_000);
});
