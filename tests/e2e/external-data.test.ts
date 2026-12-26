import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN } from "../../src/core/params.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import {
  makeTempDir,
  removeTempDirs,
  spawnServeProcess,
  startStaticSpaServer,
  waitFor,
} from "./harness.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const SOCKET = `(() => {
  const Native = window.WebSocket;
  window.WebSocket = class extends Native {
    constructor(...args) {
      super(...args);
      window.studioSocket = this;
    }
  };
})()`;

const NO_WEBGL2 = `(() => {
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    return kind === "webgl2" ? null : getContext.call(this, kind, ...rest);
  };
})()`;

describe.runIf(findChromeBinary() !== null)("studio external data (headless Chromium)", () => {
  const tempDirs: string[] = [];
  let browser: CdpBrowserSession;
  let studio: StudioPage;

  beforeAll(async () => {
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: SOCKET });
    studio = studioPage(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await removeTempDirs(tempDirs);
  });

  afterEach(() => {
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  test("opens on the defaults when every saved value is malformed", async () => {
    const site = await startStaticSpaServer();

    try {
      await studio.open(site.url, DEFAULT_DESIGN);
      await studio.settled();
      await browser.evaluate<void>(`(() => {
        localStorage.setItem("dither.design", "%%% not a design %%%");
        localStorage.setItem("dither.logo", JSON.stringify({ name: 1, url: 5 }));
        localStorage.setItem("dithered:theme", "sepia");
      })()`);
      await studio.open(site.url);

      expect(await studio.settled()).toEqual(DEFAULT_DESIGN);
      expect(
        await browser.evaluate(`({
          theme: document.querySelector('[aria-label="Match system"]').getAttribute("aria-pressed"),
          logo: document.querySelector('[aria-label="Remove logo"]') !== null,
        })`),
      ).toEqual({ theme: "true", logo: false });
    } finally {
      await site.close();
    }
  }, 60_000);

  test("refuses malformed server frames in the activity log and stays connected", async () => {
    const dir = await makeTempDir("dithered-e2e-frames-");
    tempDirs.push(dir);
    const serve = await spawnServeProcess({ stateFile: join(dir, "state.json") });
    const activity = (): Promise<string> =>
      browser.evaluate(
        `document.querySelector('[aria-label="Agent activity"]')?.textContent ?? ""`,
      );

    try {
      await browser.navigate(serve.url);
      await waitFor(async () => (await probeServerHealth(serve.url))?.tabs === 1);

      for (const frame of [
        "{",
        JSON.stringify({ type: "state_sync", revision: 9, design: { mode: "background" } }),
      ]) {
        await browser.evaluate<void>(
          `studioSocket.dispatchEvent(new MessageEvent("message", { data: ${JSON.stringify(frame)} }))`,
        );
      }
      const refused = await waitFor(async () => {
        const text = await activity();
        return text.split("Refused an invalid server message").length === 3 ? text : null;
      });
      expect(refused).toContain("design.avatar: Missing key");

      const api = new HttpBackend(serve.url);
      await api.setDesign({ params: { seed: 123 }, note: "still connected" });
      await waitFor(async () => (await activity()).includes("still connected"));
      expect(await studio.settled()).toMatchObject({ mode: "avatar", avatar: { seed: 123 } });
      expect((await probeServerHealth(serve.url))?.tabs).toBe(1);
    } finally {
      await serve.close();
    }
  }, 60_000);

  test("names WebGL2 on the stage when the browser has none", async () => {
    const site = await startStaticSpaServer();
    const bare = await openCdpBrowser({ width: 1440, height: 900 });

    try {
      await bare.send("Page.addScriptToEvaluateOnNewDocument", { source: NO_WEBGL2 });
      await bare.navigate(site.url);
      await waitFor(() =>
        bare.evaluate<boolean>(
          `document.querySelector("main").textContent.includes("WebGL2 is not available in this browser")`,
        ),
      );
      expect(bare.errors().pageErrors).toEqual([]);
    } finally {
      await bare.close();
      await site.close();
    }
  }, 60_000);
});
