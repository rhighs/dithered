import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design, formatOf } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type Box, type LayoutProbe, layoutProbe } from "./layout-probe.ts";
import { AGENT, type StudioPage, studioPage } from "./studio-page.ts";

const NO_WEBGL = `(() => {
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    return type === "webgl2" && this.dataset.mode ? null : getContext.call(this, type, ...rest);
  };
})()`;

const FRAME = '[data-region="frame"]';

const within = (inner: Box, outer: Box): boolean =>
  inner.left >= outer.left &&
  inner.top >= outer.top &&
  inner.right <= outer.right &&
  inner.bottom <= outer.bottom;

describe.runIf(findChromeBinary() !== null)("studio parts (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let probe: LayoutProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    studio = studioPage(browser);
    probe = layoutProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await studio.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (design: Design): Promise<void> => {
    await studio.open(site.url, design);
    await probe.install();
  };

  const openWith = async (source: string, design: Design): Promise<void> => {
    const { identifier } = await browser.send("Page.addScriptToEvaluateOnNewDocument", { source });
    await open(design);
    await browser.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  };

  test("nothing between the canvas and main clips its shadow or its working outline", async () => {
    await openWith(AGENT, DEFAULT_DESIGN);
    await waitFor(() => browser.evaluate<boolean>("Boolean(window.ask)"));
    await browser.evaluate<void>(`void ask({ id: 1, request: { type: "render_image" } })`);
    await waitFor(() =>
      studio.onElement<boolean>(
        "canvas[data-mode]",
        null,
        `return getComputedStyle(el).outlineStyle === "solid";`,
      ),
    );

    for (const [width, height] of [
      [320, 640],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await studio.resize(width, height);
      await studio.frames(3);
      const { clips, reach } = await studio.onElement<{ clips: string[]; reach: number }>(
        "canvas[data-mode]",
        null,
        `const clips = [];
        for (let at = el.parentElement; at.tagName !== "MAIN"; at = at.parentElement) {
          if (getComputedStyle(at).overflow !== "visible") clips.push(at.className);
        }
        const { outlineWidth, outlineOffset } = getComputedStyle(el);
        return { clips, reach: Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset) };`,
      );
      expect(clips).toEqual([]);
      expect(reach).toBe(6);

      const { left, top, right, bottom } = await probe.box("canvas[data-mode]");
      const main = await probe.box("main");
      const toolbar = await probe.box('[data-region="toolbar"]');
      expect(left - reach).toBeGreaterThanOrEqual(main.left);
      expect(right + reach).toBeLessThanOrEqual(main.right);
      expect(top - reach).toBeGreaterThanOrEqual(toolbar.bottom);
      expect(bottom + reach).toBeLessThanOrEqual(main.bottom);
    }
  }, 60_000);

  test("a thumbnail has its final height before it is painted", async () => {
    await open({ ...DEFAULT_DESIGN, mode: "background", format: formatOf("reel") });
    const heights = (): Promise<{ painted: boolean; height: number }[]> =>
      browser.evaluate(`Array.from(document.querySelectorAll("#controls section canvas"), (el) => ({
        painted: el.width !== 300, height: el.getBoundingClientRect().height,
      }))`);

    const before = await heights();
    expect(before.some(({ painted }) => !painted)).toBe(true);
    await browser.evaluate<void>(
      `document.querySelector("#controls section button:last-child canvas").scrollIntoView({ block: "end" })`,
    );
    await waitFor(async () => (await heights()).every(({ painted }) => painted));
    expect((await heights()).map(({ height }) => height)).toEqual(
      before.map(({ height }) => height),
    );
  }, 60_000);

  test("the error and the empty state fit the frame and a long caption wraps in the centre", async () => {
    const sizes = [
      [375, 812],
      [700, 420],
    ] as const;

    await open({
      ...DEFAULT_DESIGN,
      avatar: { ...DEFAULT_DESIGN.avatar, pattern: "image" },
    });
    for (const [width, height] of sizes) {
      await studio.resize(width, height);
      await studio.frames(3);
      expect(within(await probe.box(`${FRAME} > button`), await probe.box(FRAME))).toBe(true);
    }

    await openWith(NO_WEBGL, DEFAULT_DESIGN);
    await waitFor(() =>
      browser.evaluate<boolean>(`Boolean(document.querySelector('${FRAME} [role="alert"]'))`),
    );
    for (const [width, height] of sizes) {
      await studio.resize(width, height);
      await studio.frames(3);
      const alert = await probe.box(`${FRAME} [role="alert"]`);
      expect(within(alert, await probe.box(FRAME))).toBe(true);
      expect(within(await probe.box(`${FRAME} [role="alert"] button`), alert)).toBe(true);
      const { scroll, client } = await probe.overflow(`${FRAME} [role="alert"]`);
      expect(scroll).toBeLessThanOrEqual(client);
    }

    await open({ ...DEFAULT_DESIGN, mode: "background", format: formatOf("reel") });
    await studio.resize(320, 640);
    const lines = await studio.onElement<{ left: number; right: number }[]>(
      '[data-region="output"]',
      null,
      `const range = document.createRange();
      range.selectNodeContents(el);
      const rows = Map.groupBy(range.getClientRects(), ({ top }) => Math.round(top));
      return Array.from(rows.values(), (row) => ({
        left: Math.min(...row.map(({ left }) => left)),
        right: Math.max(...row.map(({ right }) => right)),
      }));`,
    );
    expect(lines.length).toBeGreaterThan(1);
    for (const { left, right } of lines) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(Math.abs((left + right) / 2 - 160)).toBeLessThan(5);
    }
  }, 60_000);

  test("panel rows keep their icon, their sizes, and an equal share for Logo X and Y", async () => {
    await open({ ...DEFAULT_DESIGN, mode: "background", format: formatOf("desktop-hd") });
    await studio.addLogo("a-very-long-logo-file-name-exported-from-a-design-tool-final.svg");
    await studio.resize(1024, 700);
    await studio.frames(3);

    const media = await studio.onElement<{ icon: number; name: boolean }>(
      'div:has(> [aria-label="Remove logo"])',
      null,
      `const name = el.querySelector("[title]");
      return { icon: el.querySelector("svg").getBoundingClientRect().width, name: name.scrollWidth > name.clientWidth };`,
    );
    expect(media).toEqual({ icon: 14, name: true });

    const [x, y] = await browser.evaluate<{ width: number; top: number }[]>(
      `Array.from(document.querySelectorAll('#controls input[type="range"]'))
        .filter((el) => ["X", "Y"].includes(el.labels[0].firstChild.textContent.trim()))
        .map((el) => { const { width, top } = el.getBoundingClientRect(); return { width, top }; })`,
    );
    expect(x).toEqual(y);
    expect(x?.width).toBeGreaterThan(100);

    const formats = await browser.evaluate<{ name: string; whole: boolean; space: string }[]>(
      `Array.from(document.querySelectorAll("#controls button[aria-pressed]:has(> span + span + span)"))
        .map((el) => ({ el, name: el.children[1], size: el.children[2] }))
        .map(({ el, name, size }) => ({
          name: name.textContent,
          whole: size.scrollWidth <= size.clientWidth && size.getBoundingClientRect().right <= el.getBoundingClientRect().right,
          space: getComputedStyle(name).textOverflow,
        }))`,
    );
    expect(formats.length).toBeGreaterThan(10);
    expect(formats.filter(({ whole, space }) => !whole || space !== "ellipsis")).toEqual([]);
  }, 60_000);

  test("the drop zones stack in a narrow window and sit side by side in a wide one", async () => {
    await open(DEFAULT_DESIGN);
    const zones = async (width: number): Promise<{ stacked: boolean; beside: boolean }> => {
      await studio.resize(width, 812);
      await browser.evaluate<void>(`(() => {
        const files = new DataTransfer();
        files.items.add(new File(["x"], "x.png", { type: "image/png" }));
        window.dispatchEvent(new DragEvent("dragover", { dataTransfer: files }));
      })()`);
      await waitFor(() =>
        browser.evaluate<boolean>(`Boolean(document.querySelector('[data-region="drop"]'))`),
      );
      const image = await probe.box('[data-region="drop"] > :first-child');
      const logo = await probe.box('[data-region="drop"] > :last-child');
      expect(logo.right).toBeLessThanOrEqual(width);
      expect(logo.bottom).toBeLessThanOrEqual(812);
      return { stacked: image.bottom < logo.top, beside: image.right < logo.left };
    };

    expect(await zones(639)).toEqual({ stacked: true, beside: false });
    expect(await zones(640)).toEqual({ stacked: false, beside: true });
  }, 60_000);

  test("Variations start closed in a low window, open and close there, and keep the choice", async () => {
    await open(DEFAULT_DESIGN);
    const shown = (): Promise<number> =>
      browser.evaluate(`document.querySelectorAll("[data-variation]").length`);
    expect(await shown()).toBe(8);

    await studio.resize(1280, 720);
    await studio.frames(3);
    expect(await shown()).toBe(0);

    await studio.click("main [aria-expanded]", "Variations");
    expect(await shown()).toBe(8);
    expect(await probe.report("main")).toMatchObject({ clipped: [], overlaps: [] });
    await studio.click("main [aria-expanded]", "Variations");
    expect(await shown()).toBe(0);

    await studio.resize(1440, 900);
    await studio.frames(3);
    expect(await shown()).toBe(0);
  }, 60_000);
});
