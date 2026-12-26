import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import WebSocket from "ws";
import type { Envelope, ServerToTabMessage, StateSyncMessage } from "../../src/core/protocol.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const tempDirs: string[] = [];

const runningServers: RunningDitheredServer[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-server-test-"));
  tempDirs.push(dir);
  return dir;
}

async function openSocket(url: string): Promise<{
  ws: WebSocket;
  nextMessage: () => Promise<ServerToTabMessage>;
}> {
  const ws = new WebSocket(url);
  const queue: ServerToTabMessage[] = [];
  const waiters: ((message: ServerToTabMessage) => void)[] = [];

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

  const nextMessage = (): Promise<ServerToTabMessage> => {
    const queued = queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    return new Promise((resolve) => {
      waiters.push(resolve);
    });
  };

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

describe("unified HTTP server and WebSocket hub", () => {
  test("serves health, REST studio API, media, exports, and static assets", async () => {
    const dir = await makeTempDir();
    const distDir = join(dir, "dist");
    await mkdir(join(distDir, "assets"), { recursive: true });
    await writeFile(join(distDir, "index.html"), "<!doctype html><html><body>Studio</body></html>");
    await writeFile(join(distDir, "assets", "app.js"), "console.log('ok');");

    const imagePath = join(dir, "sample.png");
    await writeFile(imagePath, Buffer.from(PNG_1X1_BASE64, "base64"));

    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      distDir,
      capture: async () => Buffer.from(PNG_1X1_BASE64, "base64"),
      samplePixels: async () => new Uint8ClampedArray(64 * 64 * 4).fill(180),
    });
    runningServers.push(server);

    const health = await probeServerHealth(server.url);
    expect(health?.app).toBe("dithered");
    expect(health?.ok).toBe(true);
    expect(health?.tabs).toBe(0);

    const client = new HttpBackend(server.url);

    const options = await client.describeOptions();
    expect(options.patterns.length).toBeGreaterThan(10);
    expect(options.appConnected).toBe(false);

    const updated = await client.setDesign({
      mode: "background",
      format: { id: "custom", width: 128, height: 128 },
      params: { pattern: "checker", cells: 16, transparent: true },
      note: "badge setup",
    });
    expect(updated.design.mode).toBe("background");
    expect(updated.design.format.width).toBe(128);
    expect(updated.design.background.cells).toBe(16);

    const randomized = await client.randomize({ mode: "background", seed: 42 });
    const randomizedAgain = await client.randomize({ mode: "background", seed: 42 });
    expect(randomizedAgain.design.background).toEqual(randomized.design.background);

    const undone = await client.undo({ steps: 2 });
    expect(undone.design.background.cells).toBe(16);

    const loadedImage = await client.loadImage({
      path: imagePath,
      mode: "background",
      fit: "contain",
      colorMap: "ramp",
      extractPalette: 3,
    });
    expect(loadedImage.name).toBe("sample.png");
    expect(loadedImage.design.background).toMatchObject({
      pattern: undone.design.background.pattern,
      warp: undone.design.background.warp,
      imageMix: 0.65,
      fit: "contain",
      colorMap: "ramp",
    });

    const loadedLogo = await client.loadLogo({ path: imagePath, mode: "background", size: 0.4 });
    expect(loadedLogo.name).toBe("sample.png");
    expect(loadedLogo.design.background.logo).toBe(true);

    await client.loadLogo({ path: imagePath, mode: "avatar" });
    await client.clearMedia("image");
    const clearedLogo = await client.clearMedia("logo");
    expect(clearedLogo.design.avatar.logo).toBe(false);
    expect(clearedLogo.design.background.logo).toBe(false);
    const stateAfterClear = await client.getState();
    expect(stateAfterClear.design).toEqual(clearedLogo.design);
    expect(stateAfterClear.media.image).toBeNull();
    expect(stateAfterClear.media.logo).toBeNull();

    const exportedHtml = await client.exportHtml({ mode: "background", placement: "inline" });
    expect(exportedHtml.html).toContain("<canvas");
    expect(exportedHtml.placement).toBe("inline");

    const renderedImage = await client.renderImage({ mode: "background", width: 64, height: 64 });
    expect(renderedImage.mime).toBe("image/png");
    expect(renderedImage.width).toBe(64);

    await expect(client.renderVideo({ mode: "background" })).rejects.toThrow("browser tab");

    for (const [method, path] of [
      ["GET", "/api/v1/landing"],
      ["POST", "/api/v1/landing"],
      ["POST", "/api/v1/render/landing"],
      ["POST", "/api/v1/export/landing"],
    ] as const) {
      const removed = await fetch(`${server.url}${path}`, { method });
      expect(removed.status).toBe(404);
    }

    const assetRes = await fetch(`${server.url}/assets/app.js`);
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get("cache-control")).toContain("immutable");

    const spaRes = await fetch(`${server.url}/studio/view`);
    expect(spaRes.status).toBe(200);
    expect(spaRes.headers.get("cache-control")).toBe("no-cache");
    expect(await spaRes.text()).toContain("Studio");

    const missingAssetRes = await fetch(`${server.url}/assets/missing.js`);
    expect(missingAssetRes.status).toBe(404);

    const traversalRes = await fetch(`${server.url}/%2e%2e/package.json`);
    expect(traversalRes.status).toBe(404);
  });

  test("syncs state over /ws, accepts UI pushes, and routes render_video to the newest tab", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      capture: async () => Buffer.from(PNG_1X1_BASE64, "base64"),
    });
    runningServers.push(server);

    const wsUrl = `${server.url.replace("http://", "ws://")}/ws`;
    const tabA = await openSocket(wsUrl);
    const tabB = await openSocket(wsUrl);

    try {
      tabA.ws.send(JSON.stringify({ hello: "dither", url: server.url }));
      const initialA = (await tabA.nextMessage()) as StateSyncMessage;
      expect(initialA.type).toBe("state_sync");
      expect(initialA.revision).toBe(0);

      tabB.ws.send(JSON.stringify({ hello: "dither", url: server.url }));
      const initialB = (await tabB.nextMessage()) as StateSyncMessage;
      expect(initialB.type).toBe("state_sync");

      const health = await probeServerHealth(server.url);
      expect(health?.tabs).toBe(2);

      const client = new HttpBackend(server.url);
      await client.setDesign({
        mode: "avatar",
        params: { seed: 77 },
        note: "seeded from API",
      });

      const syncA = (await tabA.nextMessage()) as StateSyncMessage;
      const syncB = (await tabB.nextMessage()) as StateSyncMessage;
      expect(syncA.type).toBe("state_sync");
      expect(syncA.design.avatar.seed).toBe(77);
      expect(syncA.note).toBe("seeded from API");
      expect(syncB.design.avatar.seed).toBe(77);

      const pushedDesign = {
        ...syncA.design,
        avatar: { ...syncA.design.avatar, seed: 88 },
      };
      tabA.ws.send(JSON.stringify({ type: "state_push", design: pushedDesign }));

      const forwardedB = (await tabB.nextMessage()) as StateSyncMessage;
      expect(forwardedB.type).toBe("state_sync");
      expect(forwardedB.design.avatar.seed).toBe(88);

      const videoPromise = client.renderVideo({
        mode: "avatar",
        width: 128,
        height: 128,
        format: "webm",
        seconds: 2,
        fps: 24,
        cycles: 1,
      });

      const envelope = (await tabB.nextMessage()) as Envelope;
      expect(envelope.request.type).toBe("render_video");
      const fakePayload = Buffer.from("fake-webm-bytes").toString("base64");
      tabB.ws.send(
        JSON.stringify({
          id: envelope.id,
          ok: true,
          result: {
            mime: "video/webm",
            data: fakePayload,
            width: 128,
            height: 128,
            bytes: 15,
          },
        }),
      );

      const video = await videoPromise;
      expect(video.mime).toBe("video/webm");
      expect(video.width).toBe(128);
      expect(video.bytes).toBe(15);
    } finally {
      tabA.ws.close();
      tabB.ws.close();
    }
  });

  test("rejects video lengths, frame rates, and loop counts out of range before asking a tab", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({ port: 0, stateFile: join(dir, "state.json") });
    runningServers.push(server);
    const requestTab = vi.spyOn(server.bridge, "requestTab");

    for (const [name, values] of Object.entries({
      seconds: [0, 0.9, 60.1, -1],
      fps: [11, 61],
      cycles: [0, 17],
    })) {
      for (const value of values) {
        const response = await fetch(`${server.url}/api/v1/render/video`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ [name]: value }),
        });
        expect(response.status, `${name} ${value}`).toBe(400);
        expect(await response.json(), `${name} ${value}`).toMatchObject({
          error: { code: `invalid-${name}` },
        });
      }
    }
    expect(requestTab).not.toHaveBeenCalled();
  });

  test("ignores malformed frames and restarts the timeout when a request moves to another tab", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({ port: 0, stateFile: join(dir, "state.json") });
    runningServers.push(server);

    const wsUrl = `${server.url.replace("http://", "ws://")}/ws`;
    const older = await openSocket(wsUrl);
    const newer = await openSocket(wsUrl);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    try {
      newer.ws.send('{"id": 1, "ok":');
      newer.ws.send(JSON.stringify({ hello: "dither", url: server.url }));
      expect(await newer.nextMessage()).toMatchObject({ type: "state_sync" });
      expect(server.bridge.tabCount()).toBe(2);

      const request = {
        type: "render_video",
        mode: "avatar",
        width: 64,
        height: 64,
        format: "webm",
        seconds: 2,
        fps: 24,
        cycles: 1,
      } as const;
      const result = { mime: "video/webm", data: "", width: 64, height: 64, bytes: 0 };
      const pending = server.bridge.requestTab(request, { timeoutMs: 1000 });
      const settled = expect(pending).resolves.toEqual(result);

      const first = (await newer.nextMessage()) as Envelope;
      vi.advanceTimersByTime(700);
      newer.ws.terminate();
      const moved = (await older.nextMessage()) as Envelope;
      expect(moved).toEqual(first);

      vi.advanceTimersByTime(700);
      older.ws.send(JSON.stringify({ id: moved.id, ok: true, result }));
      await settled;

      const unanswered = expect(
        server.bridge.requestTab(request, { timeoutMs: 1000 }),
      ).rejects.toThrow("did not answer within 1s");
      vi.advanceTimersByTime(1000);
      await unanswered;
    } finally {
      vi.useRealTimers();
      older.ws.close();
      newer.ws.close();
    }
  });

  test.runIf(findChromeBinary() !== null)(
    "renders Avatar and Background PNGs headlessly with real Chromium and zero browser tabs",
    async () => {
      const dir = await makeTempDir();
      const server = await startDitheredServer({
        port: 0,
        stateFile: join(dir, "state.json"),
      });
      runningServers.push(server);

      const client = new HttpBackend(server.url);
      await client.setDesign({
        mode: "background",
        format: { id: "custom", width: 96, height: 96 },
        params: { pattern: "checker", transparent: true, cells: 12 },
      });

      for (const mode of ["avatar", "background"] as const) {
        const image = await client.renderImage({ mode, width: 96, height: 96 });
        const imageBytes = Buffer.from(image.data, "base64");
        expect(image.mime).toBe("image/png");
        expect(image.width).toBe(96);
        expect(image.height).toBe(96);
        expect(imageBytes.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
        expect(imageBytes.readUInt32BE(16)).toBe(96);
        expect(imageBytes.readUInt32BE(20)).toBe(96);
      }
      expect(server.engine.getStatus().tabs).toBe(0);
    },
    60_000,
  );
});
