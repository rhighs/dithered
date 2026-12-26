import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import {
  BACKGROUND_DEFAULTS,
  DEFAULT_DESIGN,
  type Design,
  IMAGE_NEUTRAL,
  type Params,
} from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type LayoutProbe, layoutProbe } from "./layout-probe.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const RIDGES: Design = {
  ...DEFAULT_DESIGN,
  mode: "background",
  background: {
    ...BACKGROUND_DEFAULTS,
    pattern: "ridges",
    scale: 2,
    warp: 0.7,
    twist: 1,
    rotation: 30,
    palette: ["#101010", "#806040", "#f0f0f0"],
    animate: false,
  },
};

const BLENDED: Params = { ...RIDGES.background, imageMix: 0.65, colorMap: "ramp" };

const LONG_NAME = `${"photo-from-a-camera-".repeat(4).slice(0, 68)}.png`;

const IMAGE_ROW = 'div:has(> [aria-label="Remove image"])';

const IMAGE_TILE = '#patterns [data-pattern="image"]';

const IMAGE_USE = 'fieldset[aria-label="Image use"] button';

describe.runIf(findChromeBinary() !== null)("image panel (headless Chromium)", () => {
  let browser: CdpBrowserSession;
  let site: StaticSpaServer;
  let page: StudioPage;
  let probe: LayoutProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    page = studioPage(browser);
    probe = layoutProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await page.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (): Promise<void> => {
    await page.open(site.url, RIDGES);
    await browser.evaluate<void>(`HTMLInputElement.prototype.click = () => {}`);
  };

  const artwork = (): Promise<number> =>
    browser.evaluate<number>(`(() => {
      const canvas = document.querySelector("canvas[data-mode]");
      const probe = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
      probe.drawImage(canvas, 0, 0);
      const { data } = probe.getImageData(0, 0, canvas.width, canvas.height);
      return new Uint32Array(data.buffer).reduce((hash, pixel) => (Math.imul(hash, 31) + pixel) | 0, 7);
    })()`);

  const deliver = async (name: string, body: string): Promise<void> => {
    await browser.evaluate<void>(`(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(16, 16, 32, 32);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], "${name}", { type: "image/png" }));
      ${body}
    })()`);
    await waitFor(async () => (await page.toast())?.includes(name));
  };

  const drop = (name: string): Promise<void> =>
    deliver(
      name,
      `document.body.dispatchEvent(new DragEvent("drop", {
        bubbles: true, cancelable: true, clientX: 10, clientY: 10, dataTransfer: transfer,
      }));`,
    );

  const pick = (name: string): Promise<void> =>
    deliver(
      name,
      `const input = document.querySelectorAll('input[type="file"]')[1];
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));`,
    );

  const background = async (): Promise<Params> => (await page.settled()).background;

  const undo = (): Promise<void> => page.click('main button[aria-label="Undo"]');

  const imagePanel = (): Promise<string[]> =>
    browser.evaluate<string[]>(`(() => {
      const panel = Array.from(document.querySelectorAll("#controls section"))
        .find((entry) => entry.querySelector("h5 span").textContent === "Image");
      return Array.from(panel.querySelectorAll("label, fieldset"))
        .map((entry) => entry.getAttribute("aria-label") ?? entry.textContent);
    })()`);

  test("a dropped file blends into the active pattern as one undo step", async () => {
    await open();
    expect(await imagePanel()).toEqual(["Image URL"]);
    const plain = await artwork();

    await drop("dropped.png");
    expect(await page.settled()).toEqual({ ...RIDGES, background: BLENDED });
    expect(await artwork()).not.toBe(plain);
    expect(await imagePanel()).toEqual([
      "Image URL",
      "Image use",
      "Mix",
      "Blend mode",
      "Colour mapping",
      "Fit",
    ]);

    await undo();
    expect(await page.settled()).toEqual(RIDGES);
    expect(await artwork()).toBe(plain);
  }, 60_000);

  test("the panel edits a blend and switches to the image alone and back", async () => {
    await open();
    await drop("first.png");
    await page.slide("Mix", 0.4);
    await page.onElement<void>(
      "#controls label",
      "Blend mode",
      `el.control.value = "overlay"; el.control.dispatchEvent(new Event("change", { bubbles: true }));`,
    );
    await page.click('fieldset[aria-label="Fit"] button', "Contain");
    await page.click('fieldset[aria-label="Colour mapping"] button', "Nearest");
    const edited: Params = {
      ...RIDGES.background,
      imageMix: 0.4,
      imageBlend: "overlay",
      fit: "contain",
      colorMap: "nearest",
    };
    expect(await background()).toEqual(edited);

    await page.click(IMAGE_USE, "Blend with pattern");
    expect(await background()).toEqual(edited);
    await page.click(IMAGE_USE, "Image only");
    const alone = { ...edited, imageMix: 1, imageBlend: "mix" };
    expect(await background()).toEqual(alone);
    expect(await page.onElement(IMAGE_USE, "Image only", "return el.ariaPressed;")).toBe("true");
    await undo();
    expect(await background()).toEqual(edited);

    await page.click(IMAGE_USE, "Image only");
    await page.click(IMAGE_USE, "Blend with pattern");
    expect(await background()).toEqual({ ...alone, imageMix: 0.65 });

    await page.click(`${IMAGE_ROW} button`, "Replace");
    await pick("second.png");
    expect(await background()).toEqual({ ...alone, imageMix: 0.65 });
    expect(await page.onElement(`${IMAGE_ROW} [title]`, null, "return el.title;")).toBe(
      "second.png",
    );

    const shown = await artwork();
    await page.click('button[aria-label="Remove image"]');
    await waitFor(async () => (await artwork()) !== shown);
    expect(await imagePanel()).toEqual(["Image URL"]);
  }, 60_000);

  test("variations, shuffle, and reset keep a blend, and the image pattern can return to one", async () => {
    await open();
    await drop("kept.png");
    await page.slide("Mix", 0.8);
    const blend = { imageMix: 0.8, imageBlend: "mix", fit: "cover", colorMap: "ramp" };

    for (const [selector, text] of [
      ["[data-variation]", undefined],
      ['[data-region="toolbar"] button', "Randomize"],
      ["#controls header button", "Reset"],
    ] as const) {
      await page.click(selector, text);
      expect(await background(), text ?? selector).toMatchObject(blend);
    }

    await page.click(IMAGE_TILE);
    expect((await background()).pattern).toBe("image");
    expect(await imagePanel()).toEqual(["Image URL", "Image use", "Colour mapping", "Fit"]);
    await page.click(IMAGE_USE, "Blend with pattern");
    expect(await background()).toMatchObject({ pattern: "aurora", imageMix: 0.65 });
  }, 60_000);

  test("shuffle on the image pattern rolls both colour maps and keeps the fit", async () => {
    await open();
    await page.click(IMAGE_TILE);
    await pick("rolled.png");
    await page.click('fieldset[aria-label="Fit"] button', "Contain");
    await browser.evaluate<void>(`(() => {
      let roll = 0;
      Math.random = () => (++roll % 20) / 20;
    })()`);

    const pressed = (label: string): Promise<string> =>
      page.onElement(
        `fieldset[aria-label="${label}"] [aria-pressed="true"]`,
        null,
        "return el.textContent;",
      );
    const maps = new Set<string>();
    for (let i = 0; i < 12; i++) {
      await page.click('[data-region="toolbar"] button', "Randomize");
      await page.frames(2);
      maps.add(await pressed("Colour mapping"));
      expect(await pressed("Fit")).toBe("Contain");
    }
    expect(maps).toEqual(new Set(["Nearest colour", "Luminance ramp"]));
    expect((await background()).pattern).toBe("image");
  }, 60_000);

  test("the Image tile shows a loaded image like a file chosen through the tile", async () => {
    await open();
    await drop("loaded.png");
    await page.click(IMAGE_TILE);
    const image: Params = { ...BLENDED, ...IMAGE_NEUTRAL };
    expect(await background()).toEqual(image);

    await undo();
    expect(await background()).toEqual(BLENDED);
    await page.click('button[aria-label="Remove image"]');
    await page.click(IMAGE_TILE);
    expect(await background()).toEqual(BLENDED);
    await pick("tile.png");
    expect(await background()).toEqual(image);

    await page.slide("Scale", 3);
    await page.click(IMAGE_TILE);
    expect(await background()).toEqual({ ...image, scale: 3 });
  }, 60_000);

  test("Choose image in the panel blends even after the Image tile was dismissed", async () => {
    await open();
    await page.click(IMAGE_TILE);
    await page.click("#controls button", "Choose image");
    await pick("panel.png");
    expect(await background()).toEqual(BLENDED);
  }, 60_000);

  test("a long file name fits the panel at every window size", async () => {
    await open();
    await probe.install();
    await drop(LONG_NAME);

    for (const pattern of ["ridges", "image"]) {
      await page.resize(1440, 900);
      await page.click(`#patterns [data-pattern="${pattern}"]`);

      for (const [width, height] of [
        [375, 812],
        [768, 1024],
        [1024, 700],
        [1440, 900],
      ] as const) {
        const at = `${pattern} at ${width}x${height}`;
        await page.resize(width, height);
        await page.frames(3);
        if (width < 900) {
          await page.click('[popovertarget="controls"]');
          await page.frames(2);
        }

        expect(await probe.overflow("html"), at).toEqual({ scroll: width, client: width });
        const controls = await probe.box("#controls");
        expect(controls.left, at).toBeGreaterThanOrEqual(0);
        expect(controls.right, at).toBe(width);
        const { scroll, client } = await probe.overflow("#controls > div");
        expect(scroll, at).toBeLessThanOrEqual(client);
        const report = await probe.report("#controls");
        expect(report, at).toMatchObject({ clipped: [], overlaps: [] });
        expect(
          report.sizes.map(({ name }) => name),
          at,
        ).toEqual(expect.arrayContaining(["Replace", "Remove image", "Image only", "Cover"]));
        expect(
          await page.onElement<boolean>(
            `${IMAGE_ROW} [title]`,
            null,
            `return el.title === "${LONG_NAME}" && el.scrollWidth > el.clientWidth;`,
          ),
          at,
        ).toBe(true);

        if (width < 900) {
          await page.click('#controls [aria-label="Close"]');
        }
      }
    }
  }, 60_000);
});
