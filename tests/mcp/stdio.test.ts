import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import type { ServerToTabMessage, StateSyncMessage } from "../../src/core/protocol.ts";
import { resolveOutPath } from "../../src/mcp/schemas.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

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
          params: { pattern: "ridges", cells: 64, logoX: 3.5 },
          note: "headless stdio edit",
        },
      });
      const outOfReach = await client.callTool({
        name: "set_design",
        arguments: { params: { logoX: 4.5 } },
      });
      expect(outOfReach.isError).toBe(true);

      const exported = await client.callTool({
        name: "export_html",
        arguments: { mode: "background", placement: "inline" },
      });
      const html = (exported.content as { type: string; text?: string }[])[0]?.text ?? "";
      expect(html).toContain("<canvas");

      const persisted = JSON.parse(await readFile(stateFile, "utf8")) as {
        design: { mode: string; background: { cells: number; logoX: number } };
      };
      expect(persisted.design.mode).toBe("background");
      expect(persisted.design.background.cells).toBe(64);
      expect(persisted.design.background.logoX).toBe(3.5);
    } finally {
      await client.close();
    }
  }, 30_000);

  test("keeps relative saves inside the output directory and loads media from ~/", async () => {
    const dir = await makeTempDir();
    const outDir = join(dir, "out");
    const stateFile = join(dir, "state.json");
    await writeFile(join(dir, "fixture.png"), Buffer.from(PNG_1X1_BASE64, "base64"));

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [STDIO_ENTRY],
      env: cleanEnv({
        HOME: dir,
        DITHERED_URL: "http://127.0.0.1:1",
        DITHERED_STATE_FILE: stateFile,
        DITHERED_OUT_DIR: outDir,
      }),
      stderr: "pipe",
    });

    const client = new Client({ name: "stdio-paths-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      const escaped = await client.callTool({
        name: "export_html",
        arguments: { save_to: "../escape.html" },
      });
      expect(escaped.isError).toBe(true);
      expect(JSON.stringify(escaped.content)).toContain(`must stay inside ${outDir}`);
      await expect(access(join(dir, "escape.html"))).rejects.toThrow("ENOENT");

      for (const [target, file] of [
        ["nested/ok.html", join(outDir, "nested", "ok.html")],
        [join(dir, "absolute.html"), join(dir, "absolute.html")],
        ["~/home.html", join(dir, "home.html")],
      ] as const) {
        const saved = await client.callTool({
          name: "export_html",
          arguments: { save_to: target },
        });
        expect(saved.isError).not.toBe(true);
        expect(await readFile(file, "utf8")).toContain("<canvas");
      }

      for (const name of ["load_image", "load_logo"]) {
        const loaded = await client.callTool({ name, arguments: { path: "~/fixture.png" } });
        expect(loaded.isError).not.toBe(true);
      }

      const persisted = JSON.parse(await readFile(stateFile, "utf8")) as {
        media: { image: { name: string } | null; logo: { name: string } | null };
      };
      expect(persisted.media.image?.name).toBe("fixture.png");
      expect(persisted.media.logo?.name).toBe("fixture.png");
    } finally {
      await client.close();
    }
  }, 30_000);

  test("reports a malformed saved logo once on stderr and keeps stdout to the protocol", async () => {
    const stateFile = join(await makeTempDir(), "state.json");
    await writeFile(stateFile, JSON.stringify({ media: { logo: "broken" } }));

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [STDIO_ENTRY],
      env: cleanEnv({ DITHERED_URL: "http://127.0.0.1:1", DITHERED_STATE_FILE: stateFile }),
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });

    const client = new Client({ name: "stdio-warning-test", version: "1.0.0" });
    const protocolErrors: Error[] = [];
    client.onerror = (error) => protocolErrors.push(error);
    await client.connect(transport);

    try {
      for (let call = 0; call < 2; call++) {
        expect((await client.callTool({ name: "get_design" })).isError).not.toBe(true);
      }
      await expect
        .poll(() => stderr.split(`State file ${stateFile}: ignored the malformed logo`).length)
        .toBe(2);
      expect(protocolErrors).toEqual([]);
    } finally {
      await client.close();
    }
  }, 30_000);

  test("resolves saves when the output directory is the filesystem root", () => {
    expect(resolveOutPath("nested/ok.html", "", "/")).toBe("/nested/ok.html");
    expect(resolveOutPath("ok.html", "", "/", { confineToOutDir: true })).toBe("/ok.html");
    expect(() => resolveOutPath("..", "", "/")).toThrow("must stay inside /");
  });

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
