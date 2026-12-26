import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Schema from "effect/Schema";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import { decodeInput } from "../../src/core/decode.ts";
import { ServerMessageSchema, type ServerToTabMessage } from "../../src/core/protocol.ts";
import { defined } from "../../src/core/safety.ts";
import { HttpBackend } from "../../src/server/backend.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const ServerFrame = Schema.fromJsonString(ServerMessageSchema);

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});

async function startServer(...path: string[]): Promise<{
  dir: string;
  server: RunningDitheredServer;
}> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-external-data-test-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  const server = await startDitheredServer({
    port: 0,
    stateFile: join(dir, ...path, "state.json"),
  });
  cleanups.push(() => server.close());
  return { dir, server };
}

async function openTab(server: RunningDitheredServer): Promise<{
  send: (frame: unknown) => void;
  next: () => Promise<ServerToTabMessage>;
}> {
  const ws = new WebSocket(`${server.url.replace("http://", "ws://")}/ws`);
  const frames = new ReadableStream<ServerToTabMessage>({
    start: (controller) => {
      ws.on("message", (raw) => controller.enqueue(decodeInput(ServerFrame, String(raw))));
    },
  }).getReader();
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  cleanups.push(async () => ws.terminate());

  return {
    send: (frame) => ws.send(JSON.stringify(frame)),
    next: async () => defined((await frames.read()).value, "server frame"),
  };
}

async function post(
  server: RunningDitheredServer,
  path: string,
  body: unknown,
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${server.url}/api/v1/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const refused = (status: number, code: string, message: string): unknown => ({
  status,
  body: { error: { code, message: expect.stringContaining(message) } },
});

describe("data from outside the server", () => {
  test("a malformed reply fails the waiting render at once and keeps the tab connected", async () => {
    const { server } = await startServer();
    const tab = await openTab(server);

    for (const [reply, message] of [
      [{ ok: true, result: { mime: "video/mp4", data: 5 } }, "result.data: Expected string"],
      [{ ok: "yes" }, "The browser tab sent an invalid reply"],
    ] as const) {
      const rendered = post(server, "render/video", {});
      const envelope = await tab.next();
      const started = performance.now();
      tab.send({ id: "id" in envelope ? envelope.id : null, ...reply });

      expect(await rendered).toEqual(refused(500, "tab-error", message));
      expect(performance.now() - started).toBeLessThan(1000);
      expect(server.bridge.tabCount()).toBe(1);
    }
  });

  test("a malformed state push gets an error notice and leaves the state alone", async () => {
    const { server } = await startServer();
    const tab = await openTab(server);
    const before = server.engine.getState();

    tab.send({ type: "state_push", design: 3 });
    expect(await tab.next()).toEqual({
      notice: "Sync error: design: Expected object",
      level: "error",
    });
    tab.send({ type: "state_push", media: { image: { dataUrl: 5 } } });
    expect(await tab.next()).toMatchObject({
      notice: expect.stringContaining("media.image.dataUrl: Expected string"),
    });
    expect(server.engine.getState()).toEqual(before);

    tab.send({ hello: "dither", url: server.url });
    expect(await tab.next()).toMatchObject({ type: "state_sync", revision: 0 });
  });

  test("a state push keeps the current value of a design field with the wrong type", async () => {
    const { server } = await startServer();
    const tab = await openTab(server);
    await server.engine.setDesign({ params: { cells: 64 } });
    await tab.next();

    tab.send({ type: "state_push", design: { avatar: { cells: "x", seed: 9 } } });
    await expect.poll(() => server.engine.getState().revision).toBe(2);
    expect(server.engine.getState().design.avatar).toMatchObject({ cells: 64, seed: 9 });
  });

  test("REST names the wrong path of a body and still clamps numbers", async () => {
    const { server } = await startServer();

    expect(await post(server, "design", { params: { cells: "x" } })).toEqual(
      refused(400, "bad-request", "params.cells: Expected number"),
    );
    expect(await post(server, "design", { params: { pattern: "nope" } })).toEqual(
      refused(400, "bad-request", "params.pattern: Expected"),
    );
    expect(await post(server, "media/logo", { name: "logo.png" })).toEqual(
      refused(400, "invalid-media-source", "requires path, dataUrl, or data and mime"),
    );
    expect(await post(server, "design", { params: { cells: 9999 } })).toMatchObject({
      status: 200,
      body: { design: { avatar: { cells: 512 } } },
    });
  });

  test("file failures name the file and tell bad media from a broken state folder", async () => {
    const { dir, server } = await startServer("studio");
    const missing = join(dir, "missing.png");
    expect(await post(server, "media/image", { path: missing })).toEqual(
      refused(400, "media-error", missing),
    );

    await writeFile(join(dir, "studio"), "a file where the folder should be");
    expect(await post(server, "design", { params: { seed: 5 } })).toEqual(
      refused(500, "file-error", server.store.filePath),
    );
    expect(server.engine.getState().revision).toBe(0);

    const body = { data: PNG_1X1_BASE64, mime: "text/html" };
    expect(await post(server, "media/image", body)).toMatchObject({ status: 400 });
  });

  test("the HTTP client refuses a response of the wrong shape", async () => {
    const responses = ['{"design":{"mode":"avatar"},"url":"http://127.0.0.1"}', "<!doctype html>"];
    const other = createServer((_req, res) => res.end(responses.shift()));
    await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
    cleanups.push(async () => {
      other.close();
    });
    const { port } = other.address() as AddressInfo;
    const client = new HttpBackend(`http://127.0.0.1:${port}`);

    for (const message of ["design.avatar: Missing key", "valid JSON"]) {
      await expect(client.getDesign()).rejects.toMatchObject({
        statusCode: 502,
        code: "invalid-response",
        message: expect.stringContaining(message),
      });
    }
  });
});
