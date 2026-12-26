import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { COLORS } from "./color-probe.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type LayoutProbe, layoutProbe } from "./layout-probe.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const FAULT = `Number.prototype.toFixed = () => { throw new Error("forced render error"); };`;

const SAVED: Design = {
  ...DEFAULT_DESIGN,
  avatar: { ...DEFAULT_DESIGN.avatar, pattern: "rings", seed: 77 },
};

const VIEWPORTS = [
  [375, 812],
  [768, 1024],
  [1024, 700],
  [1440, 900],
] as const;

describe.runIf(findChromeBinary() !== null)("studio error screen (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let probe: LayoutProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
  });

  afterAll(async () => {
    await site.close();
  });

  afterEach(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    studio = studioPage(browser);
    probe = layoutProbe(browser);
    await studio.open(site.url, SAVED);
    expect(await studio.settled()).toEqual(SAVED);
  }, 60_000);

  const expectErrorScreen = async (): Promise<void> => {
    await waitFor(() =>
      browser.evaluate<boolean>(`Boolean(document.querySelector('[role="alert"]'))`),
    );
    expect(await browser.evaluate<string>("document.body.innerText")).toMatch(
      /The studio stopped working[\s\S]+Reload/,
    );
    expect(await browser.evaluate<number>("document.querySelectorAll('canvas').length")).toBe(0);
    await probe.install();
    await browser.evaluate<void>(COLORS);
    await studio.touch(true);

    const backgrounds = new Set<string>();
    for (const scheme of ["light", "dark"]) {
      await browser.emulateMedia({ "prefers-color-scheme": scheme });
      for (const [width, height] of VIEWPORTS) {
        await studio.resize(width, height);
        await studio.frames(2);
        const at = `${scheme} ${width}x${height}`;

        const { clipped, sizes } = await probe.report("#root");
        expect(clipped, at).toEqual([]);
        expect(sizes, at).toEqual([{ name: "Reload", width: expect.any(Number), height: 40 }]);
        expect(sizes[0]?.width, at).toBeGreaterThanOrEqual(40);
        expect(await probe.cutText("#root"), at).toEqual([]);
        const { scroll, client } = await probe.overflow("html");
        expect(scroll, at).toBeLessThanOrEqual(client);
      }

      const texts = await browser.evaluate<{ ratio: number }[]>("colors.measured()");
      expect(texts).toHaveLength(3);
      for (const { ratio } of texts) {
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      }
      backgrounds.add(
        await browser.evaluate(`getComputedStyle(document.querySelector("main")).backgroundColor`),
      );
    }
    expect(backgrounds.size).toBe(2);

    expect(browser.errors()).toEqual({
      consoleErrors: [],
      pageErrors: [expect.stringContaining("forced render error")],
    });
  };

  const reload = async (): Promise<void> => {
    await browser.evaluate<void>("window.stale = true");
    await studio.tap('[role="alert"] button');
    await waitFor(() =>
      browser.evaluate<boolean>(
        `!window.stale && Boolean(document.querySelector("canvas[data-mode]"))`,
      ),
    );
    expect(await studio.settled()).toEqual(SAVED);
    expect(browser.errors().pageErrors).toHaveLength(1);
  };

  test("replaces a studio that cannot draw on load, and Reload brings it back", async () => {
    const { identifier } = await browser.send("Page.addScriptToEvaluateOnNewDocument", {
      source: FAULT,
    });
    await browser.navigate("about:blank");
    await browser.navigate(site.url);
    await expectErrorScreen();

    await browser.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    await reload();
  }, 60_000);

  test("replaces a studio that fails after an edit, and Reload opens the saved design", async () => {
    await browser.evaluate<void>(FAULT);
    await browser.press("]");
    await expectErrorScreen();
    await reload();
  }, 60_000);
});
