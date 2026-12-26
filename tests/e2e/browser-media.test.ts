import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, encode } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import type { MediaAsset } from "../../src/core/studio-state.ts";
import { HttpBackend } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, cdpRecord, openCdpBrowser } from "./cdp-browser.ts";
import {
  makeTempDir,
  REPO_ROOT,
  removeTempDirs,
  type SpawnedServe,
  spawnServeProcess,
  waitFor,
} from "./harness.ts";

const svg = (attributes: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><circle cx="12" cy="12" r="10" fill="#fff"/></svg>`;

const FILES = {
  "note.txt": "not an image",
  "icon.svg": svg('width="24" height="24"'),
  "wide.svg": svg('viewBox="0 0 200 50"'),
};

describe.runIf(findChromeBinary() !== null)("studio media (headless Chromium)", () => {
  const tempDirs: string[] = [];
  let dir: string;
  let serve: SpawnedServe;
  let api: HttpBackend;
  let browser: CdpBrowserSession;

  beforeAll(async () => {
    dir = await makeTempDir("dithered-e2e-media-");
    tempDirs.push(dir);
    for (const [name, text] of Object.entries(FILES)) {
      await writeFile(join(dir, name), text);
    }

    serve = await spawnServeProcess({ stateFile: join(dir, "state.json") });
    api = new HttpBackend(serve.url);
    browser = await openCdpBrowser({ width: 1440, height: 900 });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await serve.close();
    await removeTempDirs(tempDirs);
  });

  const exists = (selector: string): Promise<boolean> =>
    browser.evaluate(`document.querySelector(${JSON.stringify(selector)}) !== null`);

  const click = (selector: string): Promise<void> =>
    browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);

  const sectionCount = (title: string): Promise<string | null> =>
    browser.evaluate(`(() => {
      const heading = Array.from(document.querySelectorAll("section h5 button"))
        .find((entry) => entry.firstChild.textContent === ${JSON.stringify(title)});
      return heading.lastChild.textContent;
    })()`);

  const toastNamed = (text: string): Promise<boolean> =>
    waitFor(() =>
      browser.evaluate<boolean>(
        `(document.querySelector('[role="status"]')?.textContent ?? "").includes(${JSON.stringify(text)})`,
      ),
    );

  describe("connected to a server", () => {
    let seed = 500;

    beforeEach(async () => {
      seed++;
      await browser.navigate("about:blank");
      await api.clearMedia("image");
      await api.clearMedia("logo");
      await api.setDesign({ mode: "avatar", reset: true, params: { seed } });
      await browser.navigate(serve.url);
      await waitFor(() =>
        browser.evaluate<boolean>(
          `document.querySelector('[data-region="toolbar"] input[type="number"]')?.value === "${seed}"`,
        ),
      );
    }, 60_000);

    afterEach(() => {
      expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
    });

    const dragOver = async (name: string, selector: string): Promise<() => Promise<void>> => {
      const at = await browser.evaluate<{ x: number; y: number }>(`(() => {
        const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      })()`);
      const data = { items: [], files: [join(dir, name)], dragOperationsMask: 1 };
      const send = async (type: string): Promise<void> => {
        await browser.send("Input.dispatchDragEvent", { type, ...at, data });
      };
      await send("dragEnter");
      await send("dragOver");
      await waitFor(() => exists('[data-region="drop"]'));
      return () => send("drop");
    };

    const drop = async (name: string, selector: string): Promise<void> => {
      const release = await dragOver(name, selector);
      await release();
    };

    const choose = async (name: string, picker: number): Promise<void> => {
      const { result } = await browser.send("Runtime.evaluate", {
        expression: `document.querySelectorAll('input[type="file"]')[${picker}]`,
      });
      const { objectId } = cdpRecord(result);
      await browser.send("DOM.setFileInputFiles", { objectId, files: [join(dir, name)] });
    };

    const onServer = (kind: "image" | "logo", name: string): Promise<MediaAsset> =>
      waitFor(async () => {
        const asset = (await api.getState()).media[kind];
        return asset?.name === name && asset;
      });

    const solidPng = async (name: string, width: number, height: number, fill: string) => {
      const data = await browser.evaluate<string>(`(() => {
        const canvas = document.createElement("canvas");
        Object.assign(canvas, { width: ${width}, height: ${height} });
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = ${JSON.stringify(fill)};
        ctx.fillRect(0, 0, ${width}, ${height});
        return canvas.toDataURL("image/png").split(",")[1];
      })()`);
      await writeFile(join(dir, name), Buffer.from(data, "base64"));
      return { data, mime: "image/png", name };
    };

    const opaqueShare = (asset: MediaAsset): Promise<number> =>
      browser.evaluate(`(async () => {
        const image = new Image();
        image.src = ${JSON.stringify(asset.dataUrl)};
        await image.decode();
        const { naturalWidth: width, naturalHeight: height } = image;
        const ctx = new OffscreenCanvas(width, height).getContext("2d");
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(0, 0, width, height);
        return data.filter((value, i) => i % 4 === 3 && value === 255).length / (width * height);
      })()`);

    test("loads a file dropped on the logo button as the logo and one on the stage as the image", async () => {
      await drop("wide.svg", '[data-drop-target="logo"]');
      await onServer("logo", "wide.svg");
      expect(await exists('[data-region="drop"]')).toBe(false);
      expect(await sectionCount("Image")).toBe("None");

      await drop("icon.svg", "canvas[data-mode]");
      await onServer("image", "icon.svg");
      expect(await exists('[data-region="drop"]')).toBe(false);
      await onServer("logo", "wide.svg");
    }, 60_000);

    test("hides the drop overlay when a drag ends, the window blurs, or Escape is pressed", async () => {
      const cancels = [
        () =>
          browser.evaluate(
            `document.body.dispatchEvent(new DragEvent("dragend", { bubbles: true }))`,
          ),
        () => browser.evaluate(`window.dispatchEvent(new Event("blur"))`),
        () => browser.press("Escape"),
      ];

      for (const cancel of cancels) {
        await dragOver("icon.svg", "canvas[data-mode]");
        await cancel();
        await waitFor(async () => !(await exists('[data-region="drop"]')));
      }

      expect(await sectionCount("Image")).toBe("None");
    }, 60_000);

    test.each<[string, () => Promise<void>]>([
      ["dropped on the stage", () => drop("note.txt", "canvas[data-mode]")],
      ["dropped on the logo button", () => drop("note.txt", '[data-drop-target="logo"]')],
      ["chosen as the logo", () => choose("note.txt", 0)],
      ["chosen as the image", () => choose("note.txt", 1)],
    ])(
      "names the supported formats for a text file %s",
      async (_name, offer) => {
        await api.loadImage({
          data: btoa(FILES["icon.svg"]),
          mime: "image/svg+xml",
          name: "icon.svg",
        });
        await waitFor(async () => (await sectionCount("Image")) === "1024×1024");
        const before = await api.getState();

        await offer();
        await toastNamed("PNG, JPG, WebP, GIF, AVIF, BMP or SVG");
        expect(await exists('[data-region="drop"]')).toBe(false);
        expect([await sectionCount("Image"), await sectionCount("Logo")]).toEqual([
          "1024×1024",
          "None",
        ]);
        expect(await api.getState()).toEqual(before);
      },
      60_000,
    );

    test("draws SVG images at full size and decodes a large raster file once", async () => {
      expect(
        await browser.evaluate(
          `Array.from(document.querySelectorAll('input[type="file"]'), (input) => input.accept)`,
        ),
      ).toEqual(["image/*,.svg", "image/*,.svg"]);

      await choose("wide.svg", 1);
      await waitFor(async () => (await sectionCount("Image")) === "1024×256");
      expect(await opaqueShare(await onServer("image", "wide.svg"))).toBeCloseTo(
        (Math.PI * 100) / 10_000,
        2,
      );

      await choose("icon.svg", 1);
      await waitFor(async () => (await sectionCount("Image")) === "1024×1024");
      expect(await opaqueShare(await onServer("image", "icon.svg"))).toBeCloseTo(
        (Math.PI * 100) / 576,
        2,
      );

      await solidPng("ribbon.png", 3000, 10, "#ff0000");
      await browser.evaluate(`(() => {
        window.blobDecodes = 0;
        const native = window.createImageBitmap;
        window.createImageBitmap = (source, ...rest) => {
          window.blobDecodes += source instanceof Blob ? 1 : 0;
          return native(source, ...rest);
        };
      })()`);
      await choose("ribbon.png", 1);
      await waitFor(async () => (await sectionCount("Image")) === "2048×7");
      expect(await browser.evaluate(`window.blobDecodes`)).toBe(1);
    }, 60_000);

    test("renders an unsized SVG on the server like the same SVG with an explicit size", async () => {
      const render = async (source: string): Promise<string> => {
        const image = { data: btoa(source), mime: "image/svg+xml", name: "mark.svg" };
        await api.loadImage({ ...image, fit: "contain" });
        return (await api.renderImage({ mode: "avatar", width: 128, height: 128 })).data;
      };

      const unsized = await render(svg('viewBox="0 0 200 50"'));
      expect(unsized).toBe(await render(svg('width="1024" height="256" viewBox="0 0 200 50"')));
      expect(unsized).not.toBe(await render('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    }, 60_000);

    test("Remove logo switches the logo off in both modes on the server", async () => {
      const logo = { data: btoa(FILES["icon.svg"]), mime: "image/svg+xml", name: "icon.svg" };
      await api.loadLogo({ ...logo, mode: "background" });
      const { design } = await api.loadLogo({ ...logo, mode: "avatar" });
      expect([design.avatar.logo, design.background.logo]).toEqual([true, true]);
      await waitFor(() => exists('[aria-label="Remove logo"]'));

      await click('[aria-label="Remove logo"]');
      const cleared = await waitFor(async () => {
        const state = await api.getState();
        return state.media.logo === null && state;
      });
      expect([cleared.design.avatar.logo, cleared.design.background.logo]).toEqual([false, false]);
      expect(await sectionCount("Logo")).toBe("None");
    }, 60_000);

    test.each([
      {
        name: "removed",
        fps: 12,
        params: { pattern: "image" },
        change: `document.querySelector('[aria-label="Remove image"]').click()`,
        after: "",
      },
      {
        name: "replaced in a blend",
        fps: 30,
        params: { pattern: "ridges", vignette: 0, imageMix: 1 },
        change: `(() => {
          const files = new DataTransfer();
          files.items.add(window.replacement);
          const input = document.querySelectorAll('input[type="file"]')[1];
          input.files = files.files;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        })()`,
        after: "black.png",
      },
    ] as const)(
      "a video keeps the image it started with when that image is $name",
      async (scenario) => {
        const { fps, params, change, after } = scenario;
        const black = await solidPng("black.png", 64, 64, "#000000");
        const palette = ["#000000", "#ffffff"];
        await api.setDesign({ mode: "avatar", params: { ...params, palette } });
        await api.loadImage(await solidPng("white.png", 64, 64, "#ffffff"));
        await waitFor(async () => (await sectionCount("Image")) === "64×64");

        await browser.evaluate(`(() => {
          const bytes = Uint8Array.from(atob("${black.data}"), (char) => char.charCodeAt(0));
          window.replacement = new File([bytes], "black.png", { type: "image/png" });
          window.encoded = [];
          const ctx = new OffscreenCanvas(1, 1).getContext("2d");
          const native = VideoEncoder.prototype.encode;
          VideoEncoder.prototype.encode = function (frame, ...rest) {
            ctx.drawImage(frame, 0, 0, 1, 1);
            const [light] = ctx.getImageData(0, 0, 1, 1).data;
            encoded.push({ light, image: document.querySelector("section span[title]")?.textContent ?? "" });
            if (encoded.length === 3) ${change};
            return native.call(this, frame, ...rest);
          };
        })()`);

        const size = { width: 64, height: 64 };
        const video = await api.renderVideo({ ...size, format: "webm", seconds: 1, fps });
        expect(video.bytes).toBeGreaterThan(0);

        const frames = await browser.evaluate<{ light: number; image: string }[]>(`window.encoded`);
        expect(frames).toHaveLength(fps);
        expect([frames.at(0)?.image, frames.at(-1)?.image]).toEqual(["white.png", after]);
        expect(Math.min(...frames.map(({ light }) => light))).toBeGreaterThan(200);
      },
      60_000,
    );
  });

  describe("saved logo under StrictMode", () => {
    let studio: ViteDevServer;
    let url: string;

    beforeAll(async () => {
      const cacheDir = await makeTempDir("dithered-e2e-media-vite-");
      tempDirs.push(cacheDir);
      studio = await createServer({
        root: REPO_ROOT,
        cacheDir,
        logLevel: "error",
        server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
      });
      await studio.listen();
      url = defined(studio.resolvedUrls?.local[0], "dev server URL");
      await browser.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => {
          window.fetched = [];
          const native = window.fetch;
          window.fetch = (source, ...rest) => {
            fetched.push(String(source));
            return native(source, ...rest);
          };
        })()`,
      });
    }, 60_000);

    afterAll(async () => {
      await studio.close();
    });

    afterEach(() => {
      expect(browser.errors().pageErrors).toEqual([]);
    });

    const openWithLogo = async (logoUrl: string): Promise<void> => {
      await browser.navigate(`${url}src/web/styles/tokens.css?direct`);
      const saved = JSON.stringify({ name: "saved.svg", url: logoUrl });
      const design = encode({
        ...DEFAULT_DESIGN,
        avatar: { ...DEFAULT_DESIGN.avatar, logo: true },
      });
      await browser.evaluate(`(() => {
        localStorage.setItem("dither.logo", ${JSON.stringify(saved)});
        localStorage.setItem("dither.design", ${JSON.stringify(design)});
      })()`);
      await browser.navigate(url);
      await waitFor(() => exists("section"));
    };

    const requested = (): Promise<string[]> =>
      browser.evaluate(`[
        ...window.fetched,
        ...performance.getEntriesByType("resource").map((entry) => entry.name),
      ].filter((address) => /^data:|saved-logo/.test(address))`);

    test("restores a saved image without a request", async () => {
      const logoUrl = `data:image/svg+xml;base64,${btoa(FILES["icon.svg"])}`;
      await openWithLogo(logoUrl);
      await waitFor(async () => (await sectionCount("Logo")) === "On");
      expect(await requested()).toEqual([]);
    }, 60_000);

    test("ignores a saved address", async () => {
      await openWithLogo(`${url}saved-logo.png`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(await sectionCount("Logo")).toBe("None");
      expect(await requested()).toEqual([]);
    }, 60_000);
  });
});
