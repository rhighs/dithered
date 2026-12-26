import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import {
  makeTempDir,
  removeTempDirs,
  type StaticSpaServer,
  spawnServeProcess,
  startStaticSpaServer,
  waitFor,
} from "./harness.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const ODD_BACKGROUND: Design = {
  ...DEFAULT_DESIGN,
  mode: "background",
  format: { id: "custom", width: 65, height: 33 },
};

const CATCH_DOWNLOADS = `(() => {
  window.saved = [];
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) saved.push(this.download);
  };
})()`;

describe.runIf(findChromeBinary() !== null)("studio exports (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    studio = studioPage(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(() => {
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const openStudio = async (design: Design = DEFAULT_DESIGN): Promise<void> => {
    await studio.open(site.url, design);
    await browser.evaluate<void>(CATCH_DOWNLOADS);
  };

  const saved = (): Promise<string[]> => browser.evaluate("window.saved");

  const toastShows = (text: string): Promise<true> =>
    waitFor(async () => (await studio.toast()) === text || null, 30_000, 20);

  test("render_video at an odd size returns the even size of the encoded track", async () => {
    const dir = await makeTempDir("dithered-e2e-video-");
    const serve = await spawnServeProcess({ stateFile: join(dir, "state.json") });

    try {
      await studio.open(serve.url);
      await waitFor(async () => (await probeServerHealth(serve.url, 400))?.tabs === 1);

      const video = await new HttpBackend(serve.url).renderVideo({
        width: 65,
        height: 33,
        format: "webm",
        seconds: 1,
        fps: 12,
      });
      expect(video).toMatchObject({ mime: "video/webm", width: 64, height: 32 });
      expect(
        await browser.evaluate(`(async () => {
          const video = document.createElement("video");
          video.src = "data:video/webm;base64,${video.data}";
          await new Promise((resolve, reject) => {
            video.onloadeddata = resolve;
            video.onerror = () => reject(new Error(video.error.message));
          });
          return [video.videoWidth, video.videoHeight];
        })()`),
      ).toEqual([64, 32]);
      expect(
        await browser.evaluate(
          `document.querySelector('[aria-label="Agent activity"] li > div > :last-child').textContent`,
        ),
      ).toBe("64×32, 1s at 12fps");
    } finally {
      await browser.navigate("about:blank");
      await serve.close();
      await removeTempDirs([dir]);
    }
  }, 60_000);

  test("a saved video is named after its even size and runs once at a time", async () => {
    await openStudio(ODD_BACKGROUND);
    await studio.click('fieldset[aria-label="Container"] button', "WebM");
    await studio.click('fieldset[aria-label="Frame rate"] button', "24");
    await studio.slide("Length", 1);
    await browser.evaluate<void>(`(() => {
      const press = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "v", bubbles: true }));
      press();
      press();
    })()`);
    await toastShows("Saved 64×32 WEBM");
    const { pattern, seed } = ODD_BACKGROUND.background;
    expect(await saved()).toEqual([`dither-${pattern}-${seed}-64x32.webm`]);

    await studio.slide("Length", 30);
    await studio.click("main button", "WEBM");
    await waitFor(() =>
      browser.evaluate<boolean>(`document.querySelector('[data-tip="Cancel"]') !== null`),
    );
    await studio.click('[data-tip="Cancel"]');
    await waitFor(() =>
      browser.evaluate<boolean>(`document.querySelector('[data-tip="Cancel"]') === null`),
    );
    await studio.wait(300);
    expect(await saved()).toHaveLength(1);
  }, 60_000);

  test("failed exports and clipboard writes each show their own toast", async () => {
    await openStudio();
    await browser.evaluate<void>(`(() => {
      HTMLCanvasElement.prototype.toBlob = (done) => done(null);
      navigator.clipboard.writeText = () => Promise.reject(new DOMException("Denied", "NotAllowedError"));
    })()`);

    for (const [name, message] of [
      ["Copy embed HTML", "Clipboard unavailable"],
      ["Copy PNG", "png: canvas produced no data"],
      ["Copy link", "Clipboard unavailable"],
      ["Save PNG", "png: canvas produced no data"],
    ] as const) {
      await studio.openMenu("canvas[data-mode]");
      await studio.click('[role="menuitem"]', name);
      await toastShows(message);
    }
    expect(await saved()).toEqual([]);
  }, 60_000);

  test("the demo page download names its file in a toast", async () => {
    await openStudio();
    await studio.click("section button", "Demo page");
    const { pattern, seed } = DEFAULT_DESIGN.avatar;
    await toastShows(`Saved dither-${pattern}-${seed}.html`);
    expect(await saved()).toEqual([`dither-${pattern}-${seed}.html`]);
  }, 60_000);

  test("a second toast stays for its full time, even with the same text", async () => {
    await openStudio();
    await browser.evaluate<void>(`navigator.clipboard.writeText = () => Promise.resolve()`);

    await studio.click("section button", "Copy HTML");
    for (let copies = 0; copies < 2; copies++) {
      await studio.wait(1500);
      await studio.click('button[aria-label="Copy share link"]');
    }
    await studio.wait(1000);
    expect(await studio.toast()).toBe("Link copied");
    await waitFor(async () => (await studio.toast()) === null, 3000, 50);
  }, 60_000);
});
