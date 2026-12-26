import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import { HttpBackend } from "../../src/server/backend.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const tempDirs: string[] = [];

const runningServers: RunningDitheredServer[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-security-test-"));
  tempDirs.push(dir);
  return dir;
}

function sendRawHttp(
  port: number,
  options: {
    method: string;
    path: string;
    headers?: Record<string, string>;
    body?: string;
  },
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolveResponse, rejectResponse) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method: options.method,
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolveResponse({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.once("error", rejectResponse);
    if (options.body !== undefined) {
      req.write(options.body);
    }

    req.end();
  });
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

describe("HTTP server security, validation, race safety, and resilience", () => {
  test("rejects spoofed Host and cross-origin Origin headers on HTTP, /mcp, and /ws", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      outDir: join(dir, "out"),
    });
    runningServers.push(server);

    const badHostApi = await sendRawHttp(server.port, {
      method: "GET",
      path: "/api/v1/design",
      headers: { host: `evil.example:${server.port}` },
    });
    expect(badHostApi.statusCode).toBe(403);

    const badHostMcp = await sendRawHttp(server.port, {
      method: "POST",
      path: "/mcp",
      headers: {
        host: `evil.example:${server.port}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(badHostMcp.statusCode).toBe(403);

    const localhostAlias = await sendRawHttp(server.port, {
      method: "GET",
      path: "/__health",
      headers: { host: `localhost:${server.port}` },
    });
    expect(localhostAlias.statusCode).toBe(200);

    const badOriginApi = await sendRawHttp(server.port, {
      method: "GET",
      path: "/api/v1/state",
      headers: {
        host: `127.0.0.1:${server.port}`,
        origin: "https://attacker.example",
      },
    });
    expect(badOriginApi.statusCode).toBe(403);

    const nullOriginMcp = await sendRawHttp(server.port, {
      method: "POST",
      path: "/mcp",
      headers: {
        host: `127.0.0.1:${server.port}`,
        origin: "null",
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(nullOriginMcp.statusCode).toBe(403);

    const sameOriginApi = await sendRawHttp(server.port, {
      method: "GET",
      path: "/api/v1/state",
      headers: {
        host: `127.0.0.1:${server.port}`,
        origin: `http://127.0.0.1:${server.port}`,
      },
    });
    expect(sameOriginApi.statusCode).toBe(200);

    const wsStatus = await new Promise<number>((resolveStatus) => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, {
        headers: { origin: "https://attacker.example" },
      });
      ws.once("unexpected-response", (_req, res) => {
        resolveStatus(res.statusCode ?? 0);
      });
      ws.once("open", () => {
        ws.close();
        resolveStatus(101);
      });
    });
    expect(wsStatus).toBe(403);
  });

  test("requires application/json Content-Type on POST routes and rejects malformed REST payloads with 400", async () => {
    const dir = await makeTempDir();
    const imagePath = join(dir, "secret.png");
    await writeFile(imagePath, Buffer.from(PNG_1X1_BASE64, "base64"));

    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const simpleRequest = await fetch(`${server.url}/api/v1/media/image`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ path: imagePath }),
    });
    expect(simpleRequest.status).toBe(415);
    expect(server.engine.getState().media.image).toBeNull();

    const simpleMcp = await fetch(`${server.url}/mcp`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(simpleMcp.status).toBe(415);

    const badMode = await fetch(`${server.url}/api/v1/design`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "format" }),
    });
    expect(badMode.status).toBe(400);
    expect(server.engine.getDesign().design.mode).toBe("avatar");
    expect(server.engine.exportHtml().html).toContain("<canvas");

    const badUndo = await fetch(`${server.url}/api/v1/undo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ steps: 0 }),
    });
    expect(badUndo.status).toBe(400);
    expect(await badUndo.text()).toContain("steps");

    const badPlacement = await fetch(`${server.url}/api/v1/export/html`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "avatar", placement: "bogus" }),
    });
    expect(badPlacement.status).toBe(400);

    const badScale = await fetch(`${server.url}/api/v1/render/image`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scale: "bogus" }),
    });
    expect(badScale.status).toBe(400);
  });

  test("confines HTTP /mcp save_to targets inside outDir and blocks traversal and symlink escapes", async () => {
    const dir = await makeTempDir();
    const outDir = join(dir, "out");
    const outsideDir = join(dir, "outside");
    await mkdir(outDir, { recursive: true });
    await mkdir(outsideDir, { recursive: true });
    await symlink(outsideDir, join(outDir, "link-out"));

    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      outDir,
    });
    runningServers.push(server);

    const client = new Client({ name: "mcp-confine-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`));
    await client.connect(transport);

    try {
      for (const badTarget of [
        "../outside/escape.html",
        join(outsideDir, "abs-escape.html"),
        "~/dithered-escape.html",
        "link-out/symlink-escape.html",
      ]) {
        const res = await client.callTool({
          name: "export_html",
          arguments: { save_to: badTarget },
        });
        expect(res.isError).toBe(true);
      }

      const okRes = await client.callTool({
        name: "export_html",
        arguments: { save_to: "safe-embed.html" },
      });
      expect(okRes.isError).not.toBe(true);
    } finally {
      await transport.terminateSession();
      await client.close();
    }
  });

  test("serializes concurrent applyUiStatePush calls and survives malformed WebSocket frames", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const current = server.engine.getState();
    const nextDesign = {
      ...current.design,
      mode: "background" as const,
      background: { ...current.design.background, seed: 777 },
    };
    const nextLogo = {
      data: PNG_1X1_BASE64,
      mime: "image/png",
      name: "concurrent.png",
      dataUrl: `data:image/png;base64,${PNG_1X1_BASE64}`,
    };

    const [first, second] = await Promise.all([
      server.engine.applyUiStatePush({ type: "state_push", design: nextDesign }),
      server.engine.applyUiStatePush({ type: "state_push", media: { logo: nextLogo } }),
    ]);

    expect(second.revision).toBe(first.revision + 1);
    const finalState = server.engine.getState();
    expect(finalState.design.mode).toBe("background");
    expect(finalState.design.background.seed).toBe(777);
    expect(finalState.media.logo).toEqual(nextLogo);

    const handshakeNonce = Buffer.from("0123456789abcdef").toString("base64");

    await new Promise<void>((resolveDone, rejectDone) => {
      const socket = createConnection({ host: "127.0.0.1", port: server.port }, () => {
        socket.write(
          [
            "GET /ws HTTP/1.1",
            `Host: 127.0.0.1:${server.port}`,
            "Upgrade: websocket",
            "Connection: Upgrade",
            `Sec-WebSocket-Key: ${handshakeNonce}`,
            "Sec-WebSocket-Version: 13",
            "",
            "",
          ].join("\r\n"),
        );
      });

      let upgraded = false;
      socket.on("data", (chunk) => {
        if (!upgraded && chunk.toString("utf8").includes("101 Switching Protocols")) {
          upgraded = true;
          socket.write(Buffer.from([0xc1, 0x80, 0x00, 0x00, 0x00, 0x00]));
        }
      });
      socket.once("close", () => resolveDone());
      socket.once("error", rejectDone);
    });

    const client = new HttpBackend(server.url);
    const afterFrame = await client.getDesign();
    expect(afterFrame.design.background.seed).toBe(777);
  });
});
