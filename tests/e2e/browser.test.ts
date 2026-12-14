import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { decode } from "../../src/core/params.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import {
  makeTempDir,
  removeTempDirs,
  type SpawnedServe,
  type StaticSpaServer,
  spawnServeProcess,
  startStaticSpaServer,
  waitFor,
} from "./harness.ts";

const tempDirs: string[] = [];

const cleanups: (() => Promise<void>)[] = [];

type CanvasSample = {
  readonly width: number;
  readonly height: number;
  readonly visible: boolean;
  readonly nonTransparentPixels: number;
  readonly distinctColors: number;
};

const SAMPLE_CANVAS_EXPR = `(() => {
  const canvas = document.querySelector("canvas.avatar");
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const visible = rect.width > 0 && rect.height > 0 && getComputedStyle(canvas).display !== "none";
  if (!visible || canvas.width === 0 || canvas.height === 0) {
    return { width: canvas.width, height: canvas.height, visible, nonTransparentPixels: 0, distinctColors: 0 };
  }
  const probe = document.createElement("canvas");
  probe.width = 48;
  probe.height = 48;
  const ctx = probe.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(canvas, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const colors = new Set();
  let nonTransparentPixels = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] ?? 0;
    if (a > 0) {
      nonTransparentPixels++;
      colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    }
  }
  return {
    width: canvas.width,
    height: canvas.height,
    visible,
    nonTransparentPixels,
    distinctColors: colors.size,
  };
})()`;

async function clickModeTab(browser: CdpBrowserSession, label: string): Promise<void> {
  const clicked = await browser.evaluate<boolean>(`(() => {
    const buttons = Array.from(document.querySelectorAll('fieldset[aria-label="Mode"] button'));
    const target = buttons.find((button) => button.textContent?.trim() === ${JSON.stringify(label)});
    if (!target) return false;
    target.click();
    return true;
  })()`);
  expect(clicked).toBe(true);
}

async function setSeedInput(browser: CdpBrowserSession, seed: number): Promise<void> {
  const updated = await browser.evaluate<boolean>(`(() => {
    const input = document.querySelector('.seed input[type="number"]');
    if (!(input instanceof HTMLInputElement)) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setter) return false;
    setter.call(input, ${JSON.stringify(String(seed))});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  expect(updated).toBe(true);
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const task = cleanups.pop();
    if (task) {
      await task();
    }
  }

  await removeTempDirs(tempDirs);
});

describe.runIf(findChromeBinary() !== null)("browser studio end-to-end (headless Chromium)", () => {
  test("serves SPA over dithered serve with WebGL2 rendering, 3 modes, and two-way /ws sync", async () => {
    const dir = await makeTempDir("dithered-e2e-browser-");
    tempDirs.push(dir);
    const stateFile = join(dir, "state.json");

    const serve: SpawnedServe = await spawnServeProcess({ stateFile });
    cleanups.push(() => serve.close());

    const browser = await openCdpBrowser({ width: 1280, height: 800 });
    cleanups.push(() => browser.close());

    await browser.navigate(serve.url);

    const tabs = await waitFor(async () => {
      const labels = await browser.evaluate<string[]>(
        `Array.from(document.querySelectorAll('fieldset[aria-label="Mode"] button')).map((btn) => btn.textContent?.trim() ?? "")`,
      );
      return labels.length > 0 ? labels : null;
    });
    expect(tabs).toEqual(["Avatar", "Background", "Landing"]);

    const bodyText = await browser.evaluate<string>(`document.body.innerText`);
    expect(bodyText).not.toMatch(/\b(pitch\s+deck|slides|deck)\b/i);

    await waitFor(async () => {
      const health = await probeServerHealth(serve.url, 400);
      return health?.tabs === 1 ? health : null;
    });

    const connectedBadge = await waitFor(async () => {
      return await browser.evaluate<boolean>(
        `Boolean(document.querySelector("button.agent.connected"))`,
      );
    });
    expect(connectedBadge).toBe(true);

    const avatarSample = await waitFor(async () => {
      const sample = await browser.evaluate<CanvasSample | null>(SAMPLE_CANVAS_EXPR);
      return sample && sample.nonTransparentPixels > 100 && sample.distinctColors > 1
        ? sample
        : null;
    });
    expect(avatarSample.visible).toBe(true);
    expect(avatarSample.width).toBeGreaterThan(0);
    expect(avatarSample.height).toBeGreaterThan(0);

    await clickModeTab(browser, "Background");
    const backgroundSample = await waitFor(async () => {
      const isBg = await browser.evaluate<boolean>(
        `Boolean(document.querySelector("canvas.avatar.background"))`,
      );
      if (!isBg) {
        return null;
      }
      const sample = await browser.evaluate<CanvasSample | null>(SAMPLE_CANVAS_EXPR);
      return sample && sample.nonTransparentPixels > 100 ? sample : null;
    });
    expect(backgroundSample.visible).toBe(true);

    await clickModeTab(browser, "Landing");
    const iframeDoc = await waitFor(async () => {
      const srcdoc = await browser.evaluate<string>(
        `document.querySelector('iframe[title="Landing page preview"]')?.getAttribute("srcdoc") ?? ""`,
      );
      return srcdoc.includes("<html") || srcdoc.includes("<!doctype html>") ? srcdoc : null;
    });
    expect(iframeDoc.length).toBeGreaterThan(200);

    await clickModeTab(browser, "Avatar");
    const clickedPattern = await browser.evaluate<boolean>(`(() => {
      const tile = document.querySelector('button.tile[data-pattern="rings"]');
      if (!(tile instanceof HTMLButtonElement)) return false;
      tile.click();
      return true;
    })()`);
    expect(clickedPattern).toBe(true);
    await setSeedInput(browser, 137);

    const api = new HttpBackend(serve.url);
    const pushedDesign = await waitFor(async () => {
      const current = await api.getDesign();
      return current.design.mode === "avatar" &&
        current.design.avatar.pattern === "rings" &&
        current.design.avatar.seed === 137
        ? current.design
        : null;
    });
    expect(pushedDesign.avatar.seed).toBe(137);

    await api.setDesign({
      mode: "background",
      preset: "badge-grid",
      params: { seed: 246 },
      note: "server live sync",
    });

    const syncedUi = await waitFor(async () => {
      const snapshot = await browser.evaluate<{
        activeTab: string;
        seed: string;
        pattern: string;
        feedText: string;
      }>(`(() => {
        const activeButton = document.querySelector('fieldset[aria-label="Mode"] button[aria-pressed="true"]');
        const seedInput = document.querySelector('.seed input[type="number"]');
        const selectedTile = document.querySelector('button.tile[aria-selected="true"]');
        const feed = document.querySelector("ol.feed");
        return {
          activeTab: activeButton?.textContent?.trim() ?? "",
          seed: seedInput instanceof HTMLInputElement ? seedInput.value : "",
          pattern: selectedTile?.getAttribute("data-pattern") ?? "",
          feedText: feed?.textContent ?? "",
        };
      })()`);

      return snapshot.activeTab === "Background" &&
        snapshot.seed === "246" &&
        snapshot.pattern === "checker" &&
        snapshot.feedText.includes("server live sync")
        ? snapshot
        : null;
    });
    expect(syncedUi.pattern).toBe("checker");

    await api.setLanding({
      patch: { headline: "Synced Live Headline" },
      note: "landing push",
    });

    const syncedLanding = await waitFor(async () => {
      const srcdoc = await browser.evaluate<string>(
        `document.querySelector('iframe[title="Landing page preview"]')?.getAttribute("srcdoc") ?? ""`,
      );
      return srcdoc.includes("Synced Live Headline") ? srcdoc : null;
    });
    expect(syncedLanding).toContain("Synced Live Headline");

    const { consoleErrors, pageErrors } = browser.errors();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  }, 90_000);

  test("runs cleanly in static-only mode without /ws or /api/v1 and persists in localStorage", async () => {
    const staticServer: StaticSpaServer = await startStaticSpaServer();
    cleanups.push(() => staticServer.close());

    const browser = await openCdpBrowser({ width: 1280, height: 800 });
    cleanups.push(() => browser.close());

    await browser.navigate(staticServer.url);

    const tabs = await waitFor(async () => {
      const labels = await browser.evaluate<string[]>(
        `Array.from(document.querySelectorAll('fieldset[aria-label="Mode"] button')).map((btn) => btn.textContent?.trim() ?? "")`,
      );
      return labels.length > 0 ? labels : null;
    });
    expect(tabs).toEqual(["Avatar", "Background", "Landing"]);

    const sample = await waitFor(async () => {
      const probe = await browser.evaluate<CanvasSample | null>(SAMPLE_CANVAS_EXPR);
      return probe && probe.nonTransparentPixels > 100 && probe.distinctColors > 1 ? probe : null;
    });
    expect(sample.visible).toBe(true);

    const hasAgentBadge = await browser.evaluate<boolean>(
      `Boolean(document.querySelector("button.agent"))`,
    );
    expect(hasAgentBadge).toBe(false);

    const beforeDesign = await waitFor(async () => {
      const saved = await browser.evaluate<string | null>(
        `window.localStorage.getItem("dither.design")`,
      );
      return saved && saved.length > 8 ? saved : null;
    });

    const clickedWaves = await browser.evaluate<boolean>(`(() => {
      const tile = document.querySelector('button.tile[data-pattern="waves"]');
      if (!(tile instanceof HTMLButtonElement)) return false;
      tile.click();
      return true;
    })()`);
    expect(clickedWaves).toBe(true);
    await setSeedInput(browser, 512);

    const storedDesign = await waitFor(async () => {
      const saved = await browser.evaluate<string | null>(
        `window.localStorage.getItem("dither.design")`,
      );
      if (!saved || saved === beforeDesign) {
        return null;
      }
      const decoded = decode(saved);
      return decoded?.avatar.pattern === "waves" && decoded?.avatar.seed === 512 ? decoded : null;
    });
    expect(storedDesign.avatar.pattern).toBe("waves");
    expect(storedDesign.avatar.seed).toBe(512);

    await browser.navigate("about:blank");
    await browser.navigate(`${staticServer.url}/`);

    const restored = await waitFor(async () => {
      const snapshot = await browser.evaluate<{ pattern: string; seed: string }>(`(() => {
        const selectedTile = document.querySelector('button.tile[aria-selected="true"]');
        const seedInput = document.querySelector('.seed input[type="number"]');
        return {
          pattern: selectedTile?.getAttribute("data-pattern") ?? "",
          seed: seedInput instanceof HTMLInputElement ? seedInput.value : "",
        };
      })()`);

      return snapshot.pattern === "waves" && snapshot.seed === "512" ? snapshot : null;
    });
    expect(restored).toEqual({ pattern: "waves", seed: "512" });

    const { consoleErrors, pageErrors } = browser.errors();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  }, 90_000);
});
