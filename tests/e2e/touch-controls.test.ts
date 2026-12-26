import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type OverlayProbe, overlayProbe } from "./overlay-probe.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const RESETS = '#controls button[aria-label^="Reset "]';

const MORE = '[aria-label="More actions"]';

const CANVAS = "canvas[data-mode]";

const scrolled = (params: Partial<Design["avatar"]> = {}): Design => ({
  ...DEFAULT_DESIGN,
  avatar: { ...DEFAULT_DESIGN.avatar, animate: true, drive: "scroll", ...params },
});

describe.runIf(findChromeBinary() !== null)("studio controls (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let overlay: OverlayProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    studio = studioPage(browser);
    overlay = overlayProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await browser.send("Emulation.setEmitTouchEventsForMouse", { enabled: false });
    await studio.touch(false);
    await browser.emulateMedia({});
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (width: number, height: number, design = DEFAULT_DESIGN): Promise<void> => {
    await studio.resize(width, height);
    await studio.open(site.url, design);
    await overlay.install();
  };

  const visible = (selector: string): Promise<string[]> =>
    browser.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => el.getAttribute("aria-label") ?? el.textContent)`);

  const pixels = async (): Promise<string> => {
    await studio.frames(3);
    return await browser.evaluate<string>(
      `document.querySelector("${CANVAS}").toDataURL().slice(-4000)`,
    );
  };

  const slider = (label: string): Promise<number> =>
    studio.onElement(
      "label[for]",
      label,
      "return Number(el.control.value) / Number(el.control.max);",
    );

  test("a tap opens no tooltip and hides the shortcut legend, a mouse shows both", async () => {
    const isTipShown = (): Promise<boolean> => overlay.holds('[role="tooltip"]:popover-open');
    const legend = async (): Promise<boolean> =>
      (await visible("#controls p:has(kbd)")).some((text) => text.includes("randomize"));

    await studio.touch(true);
    await open(375, 812);
    await studio.touchTap('[aria-label="Copy share link"]');
    await studio.wait(900);
    expect(await isTipShown()).toBe(false);
    await studio.touchTap('[popovertarget="controls"]');
    await waitFor(() => overlay.holds("#controls:popover-open"));
    expect(await legend()).toBe(false);

    await studio.touch(false);
    await open(1440, 900);
    expect(await legend()).toBe(true);
    await browser.hoverAt('[aria-label="Copy share link"]');
    await waitFor(isTipShown);
  }, 60_000);

  test("touch alone copies a PNG through More actions and a second press closes the menu", async () => {
    await studio.touch(true);
    await open(375, 812);
    await browser.evaluate<void>("navigator.clipboard.write = () => Promise.resolve()");
    const expanded = async (is: boolean): Promise<boolean> =>
      waitFor(() => overlay.holds(`${MORE}[aria-expanded="${is}"]`));

    await expanded(false);
    await studio.touchTap(MORE);
    await expanded(true);
    expect(await overlay.menus()).toBe(1);
    await studio.touchTap(MORE);
    await expanded(false);
    expect(await overlay.menus()).toBe(0);

    await studio.touchTap(MORE);
    await expanded(true);
    const { x, y } = await studio.onElement<{ x: number; y: number }>(
      '[role="menuitem"]',
      "Copy PNG",
      "const { x, y, width, height } = el.getBoundingClientRect(); return { x: x + width / 2, y: y + height / 2 };",
    );
    await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await waitFor(async () => /copied/i.test((await studio.toast()) ?? ""));
    await expanded(false);
  }, 60_000);

  test("a long press opens its menu once the touch ends or is cancelled, and the menu stays", async () => {
    await studio.touch(true);
    await open(375, 812);
    await browser.send("Emulation.setEmitTouchEventsForMouse", {
      enabled: true,
      configuration: "mobile",
    });
    const menusOpen = (count: number): Promise<boolean> =>
      waitFor(async () => (await overlay.menus()) === count);

    const longPress = async (selector: string, isCancelled = false): Promise<void> => {
      const point = await studio.pointAt(selector);
      const finger = (type: string): Promise<unknown> =>
        browser.send("Input.emulateTouchFromMouseEvent", {
          type,
          x: Math.round(point.x),
          y: Math.round(point.y),
          button: "left",
        });

      await Promise.all([
        browser.evaluate<void>(`new Promise((resolve) =>
          window.addEventListener("contextmenu", () => resolve(), { once: true }))`),
        finger("mousePressed"),
      ]);
      await studio.frames(2);
      expect(await overlay.menus(), `${selector} while held`).toBe(0);
      await (isCancelled
        ? browser.send("Emulation.setEmitTouchEventsForMouse", { enabled: false })
        : finger("mouseReleased"));
      await menusOpen(1);
      await studio.wait(200);
      expect(await overlay.menus(), selector).toBe(1);
      await browser.press("Escape");
      await menusOpen(0);
    };

    await longPress(CANVAS);
    await longPress('[data-region="output"]');
    await studio.click('[popovertarget="patterns"]');
    await overlay.settled();
    await longPress('[data-pattern="rings"]');
    await longPress('[data-pattern="rings"]', true);
    expect(await overlay.holds("#patterns:popover-open")).toBe(true);
  }, 60_000);

  test("a changed slider offers a reset that restores its default and keeps the row still", async () => {
    for (const mode of ["avatar", "background"] as const) {
      await open(1440, 900, { ...DEFAULT_DESIGN, mode });
      expect(await visible(RESETS)).toEqual([]);
    }

    await studio.touch(true);
    await open(375, 812);
    await studio.touchTap('[popovertarget="controls"]');
    await waitFor(() => overlay.holds("#controls:popover-open"));
    await overlay.settled();
    const row = (): Promise<number> =>
      studio.onElement(
        "#controls label[for]",
        "Scale",
        "return el.parentElement.getBoundingClientRect().height;",
      );
    const height = await row();
    await studio.slide("Scale", 3);
    await waitFor(async () => (await visible(RESETS)).join() === "Reset Scale");
    expect(await row()).toBe(height);
    const size = await studio.onElement<number>(
      '[aria-label="Reset Scale"]',
      null,
      "const { width, height } = el.getBoundingClientRect(); return Math.min(width, height);",
    );
    expect(size).toBeGreaterThanOrEqual(40);

    await studio.touchTap('[aria-label="Reset Scale"]');
    await waitFor(async () => (await visible(RESETS)).length === 0);
    expect((await studio.settled()).avatar.scale).toBe(DEFAULT_DESIGN.avatar.scale);
    expect(await row()).toBe(height);
    expect(
      await browser.evaluate(`document.activeElement.labels?.[0]?.textContent ?? "nothing"`),
    ).toBe("Scale");
  }, 60_000);

  test("the scroll preview moves the canvas, follows the wheel, and shows only when it applies", async () => {
    const preview = (): Promise<string[]> =>
      visible("main label[for]").then((labels) => labels.filter((text) => text.includes("Scroll")));

    await open(1440, 900, scrolled());
    expect(await preview()).toEqual(["Scroll preview"]);
    const still = await pixels();
    await studio.slide("Scroll preview", 2);
    const moved = await pixels();
    expect(moved).not.toBe(still);
    const before = await slider("Scroll preview");
    expect(before).toBeCloseTo(2 / (Math.PI * 2), 2);

    await studio.wheel(await studio.pointAt(CANVAS), 200);
    await waitFor(async () => (await slider("Scroll preview")) > before);
    expect(await pixels()).not.toBe(moved);
    await studio.click('[aria-label="Reset Scroll preview"]');
    await waitFor(async () => (await slider("Scroll preview")) === 0);
    expect(await pixels()).toBe(still);

    for (const params of [{ drive: "time" }, { animate: false }] as const) {
      await open(1440, 900, scrolled(params));
      expect(await preview()).toEqual([]);
    }
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    await open(1440, 900, scrolled());
    expect(await preview()).toEqual([]);
  }, 60_000);

  test("inspector sections open independently, keep their state, and leave the keys alone", async () => {
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    await open(1440, 900);
    const sections = (): Promise<Record<string, boolean>> =>
      browser.evaluate(
        `Object.fromEntries(Array.from(document.querySelectorAll("#controls details"), (el) => [el.querySelector("summary > h3").textContent, el.open]))`,
      );
    const before = await sections();
    const titles = Object.keys(before);
    expect(titles.length).toBeGreaterThanOrEqual(8);
    expect(Object.values(before).filter(Boolean).length).toBeGreaterThan(1);

    const summary = (title: string, body: string): Promise<boolean> =>
      studio.onElement("#controls summary", title, body);
    const [first = "", second = ""] = titles;
    for (const title of [first, second]) {
      await summary(title, "el.focus(); return true;");
      await browser.press("Enter");
    }
    const changed = { ...before, [first]: !before[first], [second]: !before[second] };
    expect(await sections()).toEqual(changed);

    const { avatar } = await studio.settled();
    await studio.slide("Scale", 3);
    for (const key of ["ArrowDown", "ArrowRight", "ArrowLeft", "ArrowUp"]) {
      await browser.press(key);
    }
    expect((await studio.settled()).avatar).toEqual({ ...avatar, scale: 3 });
    expect(await sections()).toEqual(changed);

    const marker = await summary(
      second,
      `const before = getComputedStyle(el, "::before");
      return before.content !== "none" && Number.parseFloat(before.borderRightWidth) > 0 &&
        el.querySelector("h3").getBoundingClientRect().left > el.getBoundingClientRect().left + 12;`,
    );
    expect(marker).toBe(true);
  }, 60_000);

  test.each([
    { motion: "no-preference", isAnimated: true },
    { motion: "reduce", isAnimated: false },
  ])("a section changes height with motion $motion", async ({ motion, isAnimated }) => {
    await browser.emulateMedia({ "prefers-reduced-motion": motion });
    await open(1440, 900);
    const heights = await browser.evaluate<number[]>(`(async () => {
      const section = Array.from(document.querySelectorAll("#controls details"))
        .find((el) => el.open && el.offsetHeight > 200);
      const seen = [section.offsetHeight];
      section.querySelector("summary").click();
      for (let i = 0; i < 40; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        seen.push(section.offsetHeight);
      }
      return seen;
    })()`);
    const [full = 0] = heights;
    const closed = Math.min(...heights);
    const between = heights.filter((height) => height > closed + 2 && height < full - 2);
    expect(heights.at(-1)).toBe(closed);
    expect(closed).toBeLessThan(60);
    expect(between.length > 0).toBe(isAnimated);
  });

  test("the seed field and a colour swatch show their focus ring on their own box", async () => {
    await open(1440, 900);
    const ring = (selector: string): Promise<string> =>
      studio.onElement(
        selector,
        null,
        "const { outlineStyle, outlineWidth } = getComputedStyle(el); return outlineStyle + ' ' + outlineWidth;",
      );
    for (const [box, input] of [
      ["header label:has(> input[type=number])", "header input[type=number]"],
      ["#controls label:has(> input[type=color])", "#controls input[type=color]"],
    ] as const) {
      expect(await ring(box)).toMatch(/^none/);
      await studio.onElement(input, null, "el.focus({ focusVisible: true });");
      expect(await ring(box)).toBe("solid 2px");
      await studio.onElement(input, null, "el.blur();");
      expect(await ring(box)).toMatch(/^none/);
    }
  });
});
