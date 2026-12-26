import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildEmbed, buildPage, buildRenderPage } from "../../src/core/embed.ts";
import { DEFAULTS, type Params } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { makeTempDir, removeTempDirs, waitFor } from "./harness.ts";

const svg = (width: number, height: number): string =>
  `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="50%" fill="red"/></svg>`,
  ).toString("base64")}`;

const CAPPED_GPU = `<script>(() => {
  const proto = WebGL2RenderingContext.prototype;
  const { getParameter, texImage2D } = proto;
  const width = Object.getOwnPropertyDescriptor(proto, "drawingBufferWidth").get;
  proto.getParameter = function (name) {
    return name === proto.MAX_TEXTURE_SIZE ? 16 : getParameter.call(this, name);
  };
  Object.defineProperty(proto, "drawingBufferWidth", {
    get() {
      return Math.min(40, width.call(this));
    },
  });
  window.uploads = [];
  proto.texImage2D = function (...args) {
    if (args.length === 6) uploads.push([args[5].width, args[5].height]);
    return texImage2D.apply(this, args);
  };
})()</script>`;

const UNIFORMS = `(() => {
  const gl = document.querySelector("canvas").getContext("webgl2");
  const program = gl.getParameter(gl.CURRENT_PROGRAM);
  const read = (name) => {
    const value = gl.getUniform(program, gl.getUniformLocation(program, name));
    return typeof value === "number" ? value : Array.from(value);
  };
  return {
    viewport: Array.from(gl.getParameter(gl.VIEWPORT)).slice(2),
    uRes: read("uRes"),
    uImgSize: read("uImgSize"),
    uMarkSize: read("uMarkSize"),
    uMouse: read("uMouse"),
    uMouseOn: read("uMouseOn"),
  };
})()`;

type Uniforms = {
  viewport: number[];
  uRes: number[];
  uImgSize: number[];
  uMarkSize: number[];
  uMouse: number[];
  uMouseOn: number;
};

describe.runIf(findChromeBinary() !== null)("embed runtimes (headless Chromium)", () => {
  const tempDirs: string[] = [];
  let browser: CdpBrowserSession;

  beforeAll(async () => {
    tempDirs.push(await makeTempDir("dithered-e2e-runtimes-"));
    browser = await openCdpBrowser({ width: 800, height: 600 });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await removeTempDirs(tempDirs);
  });

  const open = async (html: string): Promise<void> => {
    const file = join(tempDirs[0] ?? "", "page.html");
    await writeFile(file, html);
    await browser.navigate(pathToFileURL(file).href);
  };

  const uniformsWhen = async (matches: (seen: Uniforms) => boolean): Promise<Uniforms> =>
    await waitFor(async () => {
      const seen = await browser.evaluate<Uniforms>(UNIFORMS);
      return matches(seen) ? seen : null;
    });

  test("fits the frame and its media to the GPU limits in the embed and the static page", async () => {
    const params: Params = { ...DEFAULTS, pattern: "image", logo: true };
    const media = { width: 128, height: 128, image: svg(64, 32), logo: svg(8, 64) };
    const pages = {
      embed: buildPage(buildEmbed(params, { ...media, placement: "inline" }), "inline"),
      static: buildRenderPage(params, media),
    };

    for (const [name, html] of Object.entries(pages)) {
      await open(html.replace("<body>", () => `<body>${CAPPED_GPU}`));
      const seen = await uniformsWhen(
        ({ uRes, uImgSize, uMarkSize }) =>
          uRes[0] !== 0 && uImgSize[0] !== 1 && uMarkSize[1] !== 1 && uMarkSize[1] !== 0,
      );
      expect(seen, name).toMatchObject({
        viewport: [40, 128],
        uRes: [40, 128],
        uImgSize: [16, 8],
        uMarkSize: [2, 16],
      });
      expect(
        (await browser.evaluate<number[][]>("uploads")).sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0)),
        name,
      ).toEqual([
        [2, 16],
        [16, 8],
      ]);
    }

    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  }, 60_000);

  test("switches the pointer off when the canvas collapses under it", async () => {
    const params: Params = { ...DEFAULTS, animate: false, interact: "lens", interactEase: 0 };
    const snippet = buildEmbed(params, {
      placement: "inline",
      width: 256,
      height: 256,
      image: null,
    });
    await open(buildPage(snippet, "inline"));

    const center = await browser.evaluate<{ x: number; y: number }>(`(() => {
      const rect = document.querySelector("canvas").getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    await browser.moveTo(center.x + 32, center.y);
    const over = await uniformsWhen(({ uMouseOn }) => uMouseOn === 1);
    expect(over.uMouse[0]).toBeCloseTo(0.25, 2);

    await browser.evaluate<void>(
      `Object.assign(document.querySelector("canvas").style, { width: "0", height: "0", aspectRatio: "auto" })`,
    );
    const collapsed = await uniformsWhen(({ uRes }) => uRes[0] === 1 && uRes[1] === 1);
    expect(collapsed.uMouseOn).toBe(1);

    await browser.moveTo(center.x + 33, center.y);
    const off = await uniformsWhen(({ uMouseOn }) => uMouseOn === 0);
    expect(off.uMouse.every((axis) => Number.isFinite(axis))).toBe(true);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  }, 60_000);
});
