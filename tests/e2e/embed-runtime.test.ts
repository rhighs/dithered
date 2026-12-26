import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildEmbed } from "../../src/core/embed.ts";
import { DEFAULTS, type Params } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { waitFor } from "./harness.ts";

const SIDE = 256;

const FALLBACK = [51, 102, 204];

const PALETTE = ["#000000", "#3366cc", "#ffffff"];

const SPY = `<script>(() => {
  const proto = WebGL2RenderingContext.prototype;
  const { getContext } = HTMLCanvasElement.prototype;
  const { drawArrays, texImage2D } = proto;
  const frames = new Set();
  const timers = new Set();
  const contexts = [];
  const losers = [];
  const { requestAnimationFrame, cancelAnimationFrame, setTimeout, clearTimeout } = window;
  window.spy = {
    contexts,
    frames: 0,
    now: 0,
    draws: [],
    uploads: [],
    pending: () => frames.size + timers.size,
    lose: () => losers[0].loseContext(),
    restore: () => losers[0].restoreContext(),
  };
  window.requestAnimationFrame = (run) => {
    const id = requestAnimationFrame((now) => {
      frames.delete(id);
      spy.now = now;
      run(now);
    });
    spy.frames++;
    frames.add(id);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    frames.delete(id);
    cancelAnimationFrame(id);
  };
  window.setTimeout = (run, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      run();
    }, ms);
    timers.add(id);
    return id;
  };
  window.clearTimeout = (id) => {
    timers.delete(id);
    clearTimeout(id);
  };
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const gl = getContext.apply(this, args);
    if (args[0] === "webgl2" && !contexts.includes(gl)) {
      contexts.push(gl);
      losers.push(gl.getExtension("WEBGL_lose_context"));
    }
    return gl;
  };
  proto.texImage2D = function (...args) {
    const [width, height] = args.length === 6 ? [args[5].width, args[5].height] : [args[3], args[4]];
    spy.uploads.push([this.getParameter(this.ACTIVE_TEXTURE) - this.TEXTURE0, width, height]);
    return texImage2D.apply(this, args);
  };
  proto.drawArrays = function (...args) {
    drawArrays.apply(this, args);
    if (this.isContextLost()) return;
    const program = this.getParameter(this.CURRENT_PROGRAM);
    const read = (name) => this.getUniform(program, this.getUniformLocation(program, name));
    const { drawingBufferWidth: width, drawingBufferHeight: height } = this;
    const pixels = new Uint32Array(width * height);
    this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
    spy.draws.push({
      context: contexts.indexOf(this),
      at: spy.now,
      phase: read("uTime"),
      pointer: read("uMouseOn"),
      media: [read("uHasImg"), read("uHasMark")].map(Boolean),
      colors: new Set(pixels).size,
      hash: pixels.reduce((hash, pixel) => (Math.imul(hash, 31) + pixel) | 0, 7),
    });
  };
})()</script>`;

type Draw = {
  context: number;
  at: number;
  phase: number;
  pointer: number;
  media: boolean[];
  colors: number;
  hash: number;
};

const svg = (width: number, height: number): string =>
  `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="50%" fill="red"/></svg>`,
  ).toString("base64")}`;

const embed = (overrides: Partial<Params> = {}): string =>
  buildEmbed(
    { ...DEFAULTS, animate: false, palette: PALETTE, ...overrides },
    { placement: "inline", width: SIDE, height: SIDE, image: svg(64, 32), logo: svg(8, 64) },
  );

const asModule = (snippet: string): string => snippet.replace("<script>", '<script type="module">');

describe.runIf(findChromeBinary() !== null)("embed runtime (headless Chromium)", () => {
  let browser: CdpBrowserSession;
  let server: Server;
  let origin = "";
  let html = "";

  beforeAll(async () => {
    server = createServer((_, res) => {
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(html);
    });
    await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    browser = await openCdpBrowser({ width: 800, height: 600 });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    server.closeAllConnections();
    await new Promise<void>((closed) => server.close(() => closed()));
  });

  const open = async (...parts: readonly string[]): Promise<void> => {
    html = `<!doctype html><title>Embed</title><style>body{margin:0}canvas{touch-action:none}</style>${SPY}${parts.join("")}`;
    await browser.navigate(origin);
  };

  const read = async <T>(expression: string): Promise<T> => await browser.evaluate<T>(expression);

  const draws = async (): Promise<Draw[]> => await read<Draw[]>("spy.draws");

  const drawWhen = async (matches: (draw: Draw) => boolean, after = 0): Promise<Draw> =>
    await waitFor(async () => (await draws()).slice(after).find(matches));

  const settled = async (): Promise<Draw> =>
    await waitFor(async () => {
      const before = await read<number>("spy.frames");
      await delay(200);
      const idle = await read<boolean>(`spy.pending() === 0 && spy.frames === ${before}`);
      return idle ? (await draws()).at(-1) : null;
    });

  const visibleColor = async (x: number, y: number): Promise<number[]> => {
    const shot = await browser.send("Page.captureScreenshot", {
      format: "png",
      clip: { x, y, width: 1, height: 1, scale: 1 },
    });
    return await read<number[]>(`(async () => {
      const image = new Image();
      image.src = "data:image/png;base64,${String(shot["data"])}";
      await image.decode();
      const probe = new OffscreenCanvas(1, 1).getContext("2d");
      probe.drawImage(image, 0, 0);
      return Array.from(probe.getImageData(0, 0, 1, 1).data).slice(0, 3);
    })()`);
  };

  const expectFallback = async (): Promise<void> => {
    expect(await read<string>("document.querySelector('canvas').style.background")).toBe(
      `rgb(${FALLBACK.join(", ")})`,
    );
    expect(await visibleColor(SIDE / 2, SIDE / 2)).toEqual(FALLBACK);
    expect(await visibleColor(16, 16)).toEqual(FALLBACK);
  };

  const expectNoErrors = (): void => {
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  };

  test("draws each module script embed in its own canvas", async () => {
    await open(asModule(embed()), asModule(embed({ pattern: "rings" })), asModule("<script>"));

    const first = await drawWhen(({ context }) => context === 0);
    const second = await drawWhen(({ context }) => context === 1);
    expect(first.colors).toBeGreaterThan(1);
    expect(second.colors).toBeGreaterThan(1);
    expect(second.hash).not.toBe(first.hash);
    expect(
      await read<boolean[]>(
        "Array.from(document.querySelectorAll('canvas'), (canvas, index) => spy.contexts[index].canvas === canvas)",
      ),
    ).toEqual([true, true]);
    expectNoErrors();
  }, 60_000);

  test("draws again when a saved copy of the page runs its script, and stops without a canvas", async () => {
    await open(embed().replace("data-dithered", 'data-dithered="on"'));
    expect((await drawWhen(() => true)).colors).toBeGreaterThan(1);

    await open(embed().replace(/<canvas[^>]*><\/canvas>/, ""));
    expect(await read<number>("spy.contexts.length")).toBe(0);
    expectNoErrors();
  }, 60_000);

  test("binds blank textures to both units before any media loads", async () => {
    await open(embed());

    await settled();
    expect(await read<number[][]>("spy.uploads")).toEqual([
      [0, 1, 1],
      [1, 1, 1],
    ]);
    expectNoErrors();
  }, 60_000);

  test("shows the fallback color when the shader does not compile or link", async () => {
    for (const broken of [
      "linkProgram = () => {}",
      "shaderSource = ((set) => function (shader) { set.call(this, shader, 'broken'); })(WebGL2RenderingContext.prototype.shaderSource)",
    ]) {
      await open(`<script>WebGL2RenderingContext.prototype.${broken}</script>`, embed());
      await delay(200);

      await expectFallback();
      expect(await draws(), broken).toEqual([]);
      expect(await read<number>("spy.frames"), broken).toBe(0);
      expectNoErrors();
    }
  }, 60_000);

  test("draws the same pixels after a lost context returns", async () => {
    for (const params of [{}, { pattern: "image", logo: true }] satisfies Partial<Params>[]) {
      const wanted = "pattern" in params;
      const complete = ({ media }: Draw): boolean => media.every((loaded) => loaded === wanted);
      await open(embed(params));
      await drawWhen(complete);
      const before = await settled();
      const seen = (await draws()).length;

      await read<void>("spy.lose()");
      await waitFor(async () => await read<boolean>("spy.contexts[0].isContextLost()"));
      await expectFallback();
      await read<void>("window.dispatchEvent(new Event('focus'))");
      expect(await read<number>("spy.pending()")).toBe(0);
      expect(await draws()).toHaveLength(seen);

      await read<void>("spy.restore()");
      const after = await drawWhen(complete, seen);
      expect(after.hash).toBe(before.hash);
      expect(await read<string>("document.querySelector('canvas').style.cssText")).not.toMatch(
        /background|object-position/,
      );

      await open(embed(params), "<script>spy.lose()</script>");
      await delay(200);
      expect(await draws()).toEqual([]);
      await read<void>("spy.restore()");
      expect((await drawWhen(complete)).hash).toBe(before.hash);
    }

    expectNoErrors();
  }, 60_000);

  test("schedules frames only while the picture can change", async () => {
    for (const params of [{}, { animate: true, speed: 0 }, { animate: true, speed: 0, steps: 6 }]) {
      await open(embed(params));
      expect((await settled()).colors, JSON.stringify(params)).toBeGreaterThan(1);
    }

    await open(embed({ animate: true, speed: 1, steps: 0 }));
    const smooth = await waitFor(async () => {
      const seen = await draws();
      return seen.length >= 20 ? seen : null;
    });
    expect(new Set(smooth.map(({ phase }) => phase)).size).toBeGreaterThanOrEqual(19);

    await open(embed({ animate: true, speed: 1, steps: 6 }));
    const held = await waitFor(async () => {
      const seen = await draws();
      const steps = seen.filter(({ phase }, index) => phase !== seen[index - 1]?.phase);
      return steps.length >= 4 ? { steps, draws: seen.length } : null;
    });
    const start = held.steps[0]?.at ?? 0;
    held.steps.slice(1).forEach(({ at, phase }, index) => {
      const steps = (phase - (held.steps[index]?.phase ?? 0)) / (Math.PI / 3);
      expect(Math.round(steps)).toBeGreaterThanOrEqual(1);
      expect(steps).toBeCloseTo(Math.round(steps), 4);
      expect(at - start).toBeGreaterThan(phase * 1000 - 20);
    });
    expect(held.draws).toBeLessThanOrEqual(8);
    expect(await read<number>("spy.frames")).toBeLessThanOrEqual(16);
    expectNoErrors();
  }, 60_000);

  test("stops for good when the canvas is removed and keeps going when it is moved", async () => {
    const stepped = { animate: true, speed: 1, steps: 6 };
    const remove = "document.querySelector('canvas').remove()";

    for (const params of [{}, stepped]) {
      await open(embed(params));
      await drawWhen(() => true);
      await read<void>(remove);
      await waitFor(async () => await read<boolean>("spy.contexts[0].isContextLost()"));
      expect(await read<number>("spy.pending()")).toBe(0);
    }

    await open(embed(stepped));
    await drawWhen(() => true);
    await read<void>("spy.lose()");
    await delay(100);
    await read<void>(remove);
    await delay(200);
    const seen = (await draws()).length;
    await read<void>("spy.restore()");
    await delay(200);
    expect(await draws()).toHaveLength(seen);
    expect(await read<number>("spy.pending()")).toBe(0);

    await open(embed({ animate: true, speed: 1, steps: 0 }), "<main></main>");
    await drawWhen(() => true);
    await read<void>("document.querySelector('main').append(document.querySelector('canvas'))");
    await delay(200);
    const moved = (await draws()).length;
    await drawWhen(() => true, moved);
    expect(await read<boolean>("spy.contexts[0].isContextLost()")).toBe(false);
    expectNoErrors();
  }, 60_000);

  test("releases the pointer when a touch ends or is cancelled", async () => {
    const touch = async (
      type: string,
      ...touchPoints: { x: number; y: number }[]
    ): Promise<void> => {
      await browser.send("Input.dispatchTouchEvent", { type, touchPoints });
    };
    await browser.send("Emulation.setTouchEmulationEnabled", { enabled: true });

    for (const release of ["touchEnd", "touchCancel"]) {
      await open(embed({ interact: "lens", interactEase: 0.5 }));
      await settled();
      await touch("touchStart", { x: 100, y: 100 });
      await touch("touchMove", { x: 120, y: 100 });
      await touch("touchMove", { x: 140, y: 100 });
      await drawWhen(({ pointer }) => pointer > 0.9);

      await touch(release);
      await waitFor(async () => (await draws()).at(-1)?.pointer === 0);
      expect((await settled()).pointer, release).toBe(0);
    }

    expectNoErrors();
  }, 60_000);
});
