import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design, type Params } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { buildVariations } from "../../src/web/studio-persistence.ts";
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

const TURN = Math.PI * 2;

const LONGEST_FRAME = 0.1;

const BACKGROUND: Design = { ...DEFAULT_DESIGN, mode: "background" };

const SPY = `(() => {
  const spy = { requests: 0, phases: [], tile: 0, vtile: 0 };
  window.spy = spy;
  const request = window.requestAnimationFrame;
  window.requestAnimationFrame = (run) => {
    spy.requests++;
    return request.call(window, run);
  };
  const gl = WebGL2RenderingContext.prototype;
  const { getUniformLocation, uniform1f } = gl;
  const times = new WeakSet();
  gl.getUniformLocation = function (program, name) {
    const location = getUniformLocation.call(this, program, name);
    if (location && name === "uTime") times.add(location);
    return location;
  };
  gl.uniform1f = function (location, value) {
    if (times.has(location) && this.canvas.dataset.mode) spy.phases.push(value);
    uniform1f.call(this, location, value);
  };
  const { drawImage } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    const button = this.canvas.closest?.("[data-pattern], [data-variation]");
    if (button) spy[button.dataset.pattern ? "tile" : "vtile"]++;
    drawImage.apply(this, args);
  };
})()`;

type Paints = { tile: number; vtile: number };

const GRIDS = { tile: "[data-pattern]", vtile: "[data-variation]" };

const travelled = (from: number, to: number): number => (((to - from) % TURN) + TURN) % TURN;

const apart = (left: number, right: number): number =>
  Math.min(travelled(left, right), travelled(right, left));

describe.runIf(findChromeBinary() !== null)("studio stage (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: SPY });
    studio = studioPage(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await studio.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const spied = <T>(name: string): Promise<T> => browser.evaluate<T>(`window.spy.${name}`);

  const avatar = (params: Partial<Params>): Design => ({
    ...DEFAULT_DESIGN,
    avatar: { ...DEFAULT_DESIGN.avatar, ...params },
  });

  const paints = (): Promise<Paints> =>
    browser.evaluate(`(({ tile, vtile }) => ({ tile, vtile }))(window.spy)`);

  const restPaints = async (): Promise<Paints> => {
    let last = await paints();
    return await waitFor(async () => {
      await studio.wait(300);
      const seen = last;
      last = await paints();
      return last.tile + last.vtile > 0 && JSON.stringify(seen) === JSON.stringify(last) && last;
    });
  };

  const requestsIn = async (ms: number): Promise<number> => {
    const before = await spied<number>("requests");
    await studio.wait(ms);
    return (await spied<number>("requests")) - before;
  };

  const restStage = (): Promise<boolean> => waitFor(async () => (await requestsIn(500)) === 0);

  const lastPhase = async (): Promise<number> =>
    defined(await spied<number | null>("phases.at(-1) ?? null"), "drawn phase");

  const reachPhase = (phase: number): Promise<boolean> =>
    waitFor(async () => apart(await lastPhase(), phase) < 1e-6);

  test("an idle stage requests no frames and draws again after a change", async () => {
    await studio.open(site.url, DEFAULT_DESIGN);
    expect(await browser.evaluate("document.hasFocus()")).toBe(true);
    await restPaints();
    expect(await requestsIn(1000)).toBe(0);

    const drawn = await spied<number>("phases.length");
    await studio.slide("Scale", 3);
    await waitFor(async () => (await spied<number>("phases.length")) > drawn);
    await restPaints();
    expect(await requestsIn(1000)).toBe(0);
  }, 60_000);

  test("a speed change keeps the phase moving forward in steps of one frame", async () => {
    await studio.open(site.url, BACKGROUND);
    await studio.wait(1500);
    await browser.evaluate<void>(`(async () => {
      for (let i = 0; i <= 14; i++) {
        setSlider("Speed", 0.5 + i * 0.25);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    })()`);
    await studio.wait(500);

    const phases = await spied<number[]>("phases");
    const steps = phases.slice(1).map((phase, i) => travelled(phases[i] ?? 0, phase));
    expect(steps.length).toBeGreaterThan(20);
    expect(Math.max(...steps)).toBeLessThanOrEqual(LONGEST_FRAME * 4 + 1e-6);
    expect((await studio.settled()).background.speed).toBe(4);
  }, 60_000);

  test("every way to pause keeps the drawn frame and stores its phase in the design", async () => {
    const dir = await makeTempDir("dithered-e2e-stage-");
    const serve = await spawnServeProcess({ stateFile: join(dir, "state.json") });
    const api = new HttpBackend(serve.url);

    try {
      await api.setDesign({ mode: "background", reset: true, params: { speed: 2 } });
      await studio.open(serve.url);
      await waitFor(async () => (await probeServerHealth(serve.url, 400))?.tabs === 1);

      const toggles: Record<string, () => Promise<void>> = {
        toolbar: () => studio.click('[aria-label="Quick toggles"] button[data-tip*="Space"]'),
        Space: () => browser.press(" "),
        "context menu": async () => {
          await studio.openMenu("canvas[data-mode]");
          await studio.click('[role="menuitem"]', "Pause");
        },
        "panel switch": () => studio.click('button[role="switch"]', "Animate"),
      };

      for (const [name, pause] of Object.entries(toggles)) {
        const drawn = await spied<number>("phases.length");
        await waitFor(async () => (await spied<number>("phases.length")) > drawn + 10);
        await pause();

        const { phase } = await waitFor(async () => {
          const { design } = await api.getDesign();
          return !design.background.animate && design.background;
        });
        const phases = await waitFor(async () => {
          const seen = await spied<number[]>("phases");
          const resting = seen.findLastIndex((value) => apart(value, phase) > 1e-6);
          return seen.length - 1 - resting >= 2 && seen;
        });
        expect(phase, name).toBeGreaterThan(0);
        expect(phase, name).toBeLessThan(TURN);
        expect(phases.at(-1), name).toBe(phase);

        await studio.click('[aria-label="Quick toggles"] button[data-tip*="Space"]');
        await waitFor(async () => (await spied<number>("phases.length")) > phases.length + 2);
        const resumed = (await spied<number[]>("phases")).slice(phases.length - 1);
        const steps = resumed.slice(1).map((value, i) => travelled(resumed[i] ?? 0, value));
        expect(Math.max(...steps), name).toBeLessThanOrEqual(LONGEST_FRAME * 2 + 1e-6);
      }
    } finally {
      await browser.navigate("about:blank");
      await serve.close();
      await removeTempDirs([dir]);
    }
  }, 60_000);

  test("the wheel moves a scroll driven design unless motion is reduced", async () => {
    await studio.open(site.url, avatar({ animate: true, drive: "scroll", speed: 2, phase: 1 }));
    await restPaints();
    const wheel = async (deltaY: number): Promise<void> => {
      await studio.onElement(
        "canvas[data-mode]",
        null,
        `el.dispatchEvent(new WheelEvent("wheel", { deltaY: ${deltaY}, bubbles: true }));`,
      );
      await studio.wait(200);
    };

    expect(await lastPhase()).toBe(1);
    await wheel(100);
    await reachPhase(1.8);
    await studio.slide("Speed", 4);
    await studio.wait(200);
    expect(await lastPhase()).toBeCloseTo(1.8, 6);
    await wheel(-200);
    await reachPhase(1.8 - 3.2);

    const reduce = (value: string): Promise<unknown> =>
      browser.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value }],
      });
    const hasPreview = (): Promise<boolean> =>
      browser.evaluate(
        `Boolean(document.querySelector('main [aria-label="Reset Scroll preview"]'))`,
      );
    expect(await hasPreview()).toBe(true);
    await reduce("reduce");
    await waitFor(async () => !(await hasPreview()));
    const before = await lastPhase();
    await wheel(100);
    expect(await lastPhase()).toBe(before);
    await reduce("");
  }, 60_000);

  test("a lifted or cancelled touch ends the ripple and a mouse release does not", async () => {
    await studio.open(site.url, avatar({ interact: "ripple", animate: false }));
    await restPaints();
    const point = (type: string, pointerType: string): Promise<void> =>
      studio.onElement(
        "canvas[data-mode]",
        null,
        `const { x, y, width, height } = el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent(${JSON.stringify(type)}, {
          bubbles: true, pointerType: "${pointerType}", clientX: x + width / 2, clientY: y + height / 2,
        }));`,
      );

    for (const release of ["pointerup", "pointercancel"]) {
      await point("pointerdown", "touch");
      expect(await requestsIn(2000), release).toBeGreaterThan(3);
      await point(release, "touch");
      await restStage();
    }

    await point("pointerdown", "mouse");
    await point("pointerup", "mouse");
    await studio.wait(1500);
    expect(await requestsIn(2000)).toBeGreaterThan(3);
    await browser.press("p");
    await restStage();
    await point("pointermove", "mouse");
    expect(await requestsIn(500)).toBe(0);
  }, 60_000);

  test("motion and pointer fields repaint no thumbnails and Scale repaints only pattern tiles", async () => {
    await studio.open(site.url, avatar({ interact: "lens" }));
    const before = await restPaints();
    expect(before.tile).toBeGreaterThan(0);
    expect(before.vtile).toBe(8);

    await studio.slide("Speed", 3);
    await studio.click('[aria-label="Quick toggles"] button[data-tip*="Space"]');
    await studio.click('fieldset[aria-label="Driven by"] button', "Scroll");
    await studio.click("details button", "Swirl");
    for (const label of ["Radius", "Strength", "Smoothing"]) {
      await studio.slide(label, 0.5);
    }
    expect((await studio.settled()).avatar).toMatchObject({
      speed: 3,
      animate: true,
      drive: "scroll",
      interact: "swirl",
      interactRadius: 0.5,
      interactStrength: 0.5,
      interactEase: 0.5,
    });
    expect(await restPaints()).toEqual(before);

    await studio.slide("Scale", 3);
    expect(await restPaints()).toEqual({ tile: before.tile * 2, vtile: before.vtile });
  }, 60_000);

  test("hidden grids repaint nothing and show the current design when they return", async () => {
    const pixels = (selector: string): Promise<string[]> =>
      browser.evaluate(`Array.from(document.querySelectorAll('${selector} canvas'))
        .filter((thumb) => thumb.getBoundingClientRect().top < innerHeight - 1)
        .map((thumb) => thumb.toDataURL())`);
    const settledSize = async (width: number, height: number): Promise<void> => {
      await studio.resize(width, height);
      await restPaints();
    };

    for (const { grid, hide, show } of [
      {
        grid: "tile",
        hide: () => settledSize(1000, 900),
        show: () => settledSize(1440, 900),
      },
      {
        grid: "vtile",
        hide: () => settledSize(1440, 700),
        show: () => settledSize(1440, 900),
      },
      {
        grid: "tile",
        hide: async () => {
          await browser.press("f");
          await settledSize(1440, 900);
        },
        show: async () => {
          await browser.press("f");
          await settledSize(1440, 900);
        },
      },
    ] as const) {
      await studio.open(site.url, DEFAULT_DESIGN);
      await restPaints();
      const original = await pixels(GRIDS[grid]);
      await hide();
      const hidden = await paints();
      await browser.press("]", { times: 5 });
      expect((await studio.settled()).avatar.seed).toBe(DEFAULT_DESIGN.avatar.seed + 5);
      expect((await restPaints())[grid]).toBe(hidden[grid]);

      await show();
      await waitFor(async () => (await paints())[grid] > hidden[grid]);
      await restPaints();
      const shown = await pixels(GRIDS[grid]);
      expect(shown).not.toEqual(original);
      expect((await paints())[grid]).toBe(hidden[grid] + shown.length);

      await studio.open(site.url, await studio.settled());
      await restPaints();
      expect(shown).toEqual(await pixels(GRIDS[grid]));
    }
  }, 120_000);

  test("variations keep their slots and the menu applies the one under the pointer", async () => {
    await studio.open(site.url, DEFAULT_DESIGN);
    const slots = (): Promise<string[]> =>
      browser.evaluate(
        `Array.from(document.querySelectorAll("[data-variation]"), (button) => button.dataset.variation)`,
      );
    const before = await slots();
    expect(new Set(before).size).toBe(8);

    await studio.click("main button", "Reroll");
    await studio.wait(100);
    expect(await slots()).toEqual(before);

    const chosen = defined(
      buildVariations(DEFAULT_DESIGN.avatar, "avatar", 2).find(({ id }) => id === before[5]),
      "variation",
    );
    await studio.openMenu(`[data-variation="${before[5]}"]`);
    await studio.click('[role="menuitem"]', "Use this variation");
    expect((await studio.settled()).avatar).toEqual(chosen.params);
  }, 60_000);
});
