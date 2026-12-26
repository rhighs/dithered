import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import type { Envelope, ServerToTabMessage, StateSyncMessage } from "../../src/core/protocol.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const tempDirs: string[] = [];

const runningServers: RunningDitheredServer[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-mcp-http-test-"));
  tempDirs.push(dir);
  return dir;
}

async function openTab(url: string): Promise<{
  ws: WebSocket;
  nextMessage: () => Promise<ServerToTabMessage>;
}> {
  const ws = new WebSocket(url);
  const queue: ServerToTabMessage[] = [];
  const waiters: ((msg: ServerToTabMessage) => void)[] = [];

  ws.on("message", (raw) => {
    const parsed = JSON.parse(String(raw)) as ServerToTabMessage;
    const waiter = waiters.shift();
    if (waiter) {
      waiter(parsed);
    } else {
      queue.push(parsed);
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });

  ws.send(JSON.stringify({ hello: "dither", url }));
  const nextMessage = (): Promise<ServerToTabMessage> => {
    const queued = queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    return new Promise((resolve) => {
      waiters.push(resolve);
    });
  };

  await nextMessage();
  return { ws, nextMessage };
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

describe("Streamable HTTP MCP server (/mcp)", () => {
  test("exposes every registered tool and executes full design, media, render, and export flow", async () => {
    const dir = await makeTempDir();
    const imagePath = join(dir, "fixture.png");
    await writeFile(imagePath, Buffer.from(PNG_1X1_BASE64, "base64"));

    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      outDir: join(dir, "out"),
      capture: async () => Buffer.from(PNG_1X1_BASE64, "base64"),
      samplePixels: async () => new Uint8ClampedArray(64 * 64 * 4).fill(120),
    });
    runningServers.push(server);

    const client = new Client({ name: "dithered-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`));
    await client.connect(transport);

    try {
      const listed = await client.listTools();
      const names = listed.tools.map((tool) => tool.name).sort();
      expect(names).toEqual([...MCP_TOOL_NAMES].sort());
      const logoTool = listed.tools.find((tool) => tool.name === "load_logo");
      expect(logoTool?.description).toContain("set_design");
      const undoTool = listed.tools.find((tool) => tool.name === "undo");
      expect(Object.keys(undoTool?.inputSchema.properties ?? {}).sort()).toEqual(["note", "steps"]);

      const optionsResult = await client.callTool({ name: "describe_options", arguments: {} });
      expect(optionsResult.isError).not.toBe(true);

      const tab = await openTab(`${server.url.replace("http://", "ws://")}/ws`);

      try {
        const setResult = await client.callTool({
          name: "set_design",
          arguments: {
            mode: "background",
            format: { id: "custom", width: 128, height: 128 },
            params: { pattern: "checker", cells: 16, transparent: true },
            note: "mcp badge update",
          },
        });
        expect(setResult.isError).not.toBe(true);

        const sync = (await tab.nextMessage()) as StateSyncMessage;
        expect(sync.type).toBe("state_sync");
        expect(sync.note).toBe("mcp badge update");
        expect(sync.design.background.cells).toBe(16);

        const getResult = await client.callTool({ name: "get_design", arguments: {} });
        const getText = (getResult.content as { type: string; text?: string }[])[0]?.text ?? "";
        expect(getText).toContain("128x128");

        await client.callTool({ name: "randomize", arguments: { mode: "background", seed: 7 } });
        await tab.nextMessage();

        await client.callTool({ name: "undo", arguments: {} });
        await tab.nextMessage();
        expect(server.engine.getDesign().design.background.cells).toBe(16);

        await client.callTool({
          name: "load_image",
          arguments: { path: imagePath, mode: "background", extract_palette: 3 },
        });
        await tab.nextMessage();
        expect(server.engine.getState().media.image?.name).toBe("fixture.png");

        await client.callTool({
          name: "load_logo",
          arguments: { path: imagePath, mode: "background", size: 0.5 },
        });
        await tab.nextMessage();
        expect(server.engine.getState().media.logo?.name).toBe("fixture.png");

        await client.callTool({ name: "clear_media", arguments: { what: "image" } });
        await tab.nextMessage();
        await client.callTool({ name: "clear_media", arguments: { what: "logo" } });
        await tab.nextMessage();

        const pngOut = join(dir, "out", "badge.png");
        const renderImg = await client.callTool({
          name: "render_image",
          arguments: { mode: "background", width: 96, height: 96, save_to: pngOut },
        });
        const imgContent = renderImg.content as { type: string; data?: string }[];
        expect(imgContent.some((item) => item.type === "image")).toBe(true);
        const savedPng = await readFile(pngOut);
        expect(savedPng.byteLength).toBeGreaterThan(0);

        const videoOut = join(dir, "out", "loop.webm");
        const videoCall = client.callTool({
          name: "render_video",
          arguments: {
            mode: "background",
            width: 96,
            height: 96,
            format: "webm",
            seconds: 2,
            fps: 24,
            cycles: 1,
            save_to: videoOut,
          },
        });

        let videoEnvelope: Envelope | undefined;
        while (!videoEnvelope) {
          const message = await tab.nextMessage();
          if ("request" in message && message.request.type === "render_video") {
            videoEnvelope = message;
          }
        }

        tab.ws.send(
          JSON.stringify({
            id: videoEnvelope.id,
            ok: true,
            result: {
              mime: "video/webm",
              data: Buffer.from("webm-video").toString("base64"),
              width: 96,
              height: 96,
              bytes: 10,
            },
          }),
        );

        const videoResult = await videoCall;
        expect(videoResult.isError).not.toBe(true);
        expect((await readFile(videoOut)).toString("utf8")).toBe("webm-video");

        const htmlOut = join(dir, "out", "embed.html");
        await client.callTool({
          name: "export_html",
          arguments: { mode: "background", placement: "inline", save_to: htmlOut },
        });
        expect(await readFile(htmlOut, "utf8")).toContain("<canvas");
      } finally {
        tab.ws.close();
      }

      await transport.terminateSession();
    } finally {
      await client.close();
    }
  });

  test("previews renders at the aspect of the saved file without capturing small files twice", async () => {
    const dir = await makeTempDir();
    const captures: string[] = [];
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      outDir: join(dir, "out"),
      capture: async (_html, width, height) => {
        captures.push(`${width}x${height}`);
        return Buffer.from(PNG_1X1_BASE64, "base64");
      },
    });
    runningServers.push(server);

    const client = new Client({ name: "dithered-preview-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`));
    await client.connect(transport);

    try {
      for (const [args, expected] of [
        [{ mode: "background", width: 4096, height: 8 }, ["768x8"]],
        [{ mode: "avatar" }, ["768x768"]],
        [{ mode: "avatar", save_to: "full.png" }, ["1024x1024", "768x768"]],
        [{ mode: "avatar", height: 300, save_to: "wide.png" }, ["1024x300", "768x225"]],
        [{ mode: "avatar", width: 768, save_to: "small.png" }, ["768x768"]],
      ] as const) {
        captures.length = 0;
        const rendered = await client.callTool({ name: "render_image", arguments: args });
        const content = rendered.content as { type: string }[];
        expect(rendered.isError).not.toBe(true);
        expect(content.filter((item) => item.type === "image")).toHaveLength(1);
        expect(captures).toEqual(expected);
      }

      await transport.terminateSession();
    } finally {
      await client.close();
    }
  });

  test("rejects missing or unknown session IDs on /mcp cleanly", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const noSessionPost = await fetch(`${server.url}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(noSessionPost.status).toBe(400);

    const unknownSessionPost = await fetch(`${server.url}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-session-id": "nonexistent-session",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    });
    expect(unknownSessionPost.status).toBe(404);

    const missingGet = await fetch(`${server.url}/mcp`, { method: "GET" });
    expect(missingGet.status).toBe(400);
  });

  test("answers a body over 64 MB with a parse error that names the limit", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({ port: 0, stateFile: join(dir, "state.json") });
    runningServers.push(server);

    const oversized = await fetch(`${server.url}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", connection: "close" },
      body: Buffer.alloc(64 * 1024 * 1024 + 1, " "),
    });
    expect(oversized.status).toBe(400);
    expect(await oversized.json()).toEqual({
      jsonrpc: "2.0",
      error: { code: -32700, message: "Parse error: MCP request body exceeds 64 MB limit." },
      id: null,
    });
  });
});
