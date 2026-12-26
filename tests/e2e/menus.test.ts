import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type OverlayProbe, overlayProbe } from "./overlay-probe.ts";
import { WITHOUT_ANCHORS, withPlatform } from "./platform-lab.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const SIZES = [
  [375, 812],
  [768, 1024],
  [1024, 700],
  [1440, 900],
] as const;

const PATTERN_ITEM = '[role="menuitem"][aria-haspopup="menu"]';

type Placement = {
  inside: boolean[];
  underPointer: boolean;
  apart: boolean;
  shownOfRoot: number;
};

describe.runIf(findChromeBinary() !== null)("studio menus (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let overlay: OverlayProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    studio = studioPage(browser);
    overlay = overlayProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(() => {
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (width: number, height: number): Promise<void> => {
    await studio.resize(width, height);
    await studio.open(site.url, DEFAULT_DESIGN);
    await overlay.install();
  };

  const menusOpen = (count: number): Promise<boolean> =>
    waitFor(async () => (await overlay.menus()) === count);

  const drawers = (): Promise<string[]> =>
    browser.evaluate(
      `Array.from(document.querySelectorAll(":is(nav, aside):popover-open"), ({ id }) => id)`,
    );

  const tapText = async (selector: string, text: string): Promise<void> =>
    studio.tap(
      await studio.onElement<{ x: number; y: number }>(
        selector,
        text,
        `el.scrollIntoView({ block: "nearest" });
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };`,
      ),
    );

  test.each([
    { name: "anchored", sources: [], isAnchored: true },
    { name: "placed by script", sources: [WITHOUT_ANCHORS], isAnchored: false },
  ])(
    "a menu and its submenu, $name, stay inside every window",
    async ({ sources, isAnchored }) => {
      await withPlatform(browser, sources, async () => {
        for (const [width, height] of SIZES) {
          await open(width, height);
          expect(await browser.evaluate(`CSS.supports("position-area: block-end")`)).toBe(
            isAnchored,
          );
          for (const [x, y] of [
            [width / 2, height / 2],
            [4, 4],
            [width - 4, 4],
            [4, height - 4],
            [width - 4, height - 4],
          ] as const) {
            await studio.rightClick(x, y);
            await menusOpen(1);
            await studio.click(PATTERN_ITEM, "Pattern");
            await menusOpen(2);
            await overlay.settled();
            const placed = await browser.evaluate<Placement>(`(() => {
              const [root, submenu] = overlay.open().map(overlay.box);
              const overlap = overlay.meet(root, submenu)
                ? Math.min(root.right, submenu.right) - Math.max(root.left, submenu.left)
                : 0;
              return {
                inside: [root, submenu].map(overlay.inside),
                underPointer: ${x} >= root.left && ${x} <= root.right && ${y} >= root.top && ${y} <= root.bottom,
                apart: overlap === 0,
                shownOfRoot: root.right - root.left - overlap,
              };
            })()`);
            const at = `${x},${y} in ${width}x${height}`;
            expect(placed.inside, at).toEqual([true, true]);
            expect(placed.underPointer, at).toBe(true);
            expect(placed.shownOfRoot, at).toBeGreaterThanOrEqual(40);
            if (width >= 768 && isAnchored) {
              expect(placed.apart, at).toBe(true);
            }

            await browser.press("Escape");
            await menusOpen(1);
            await browser.press("Escape");
            await menusOpen(0);
          }
        }
      });
    },
    120_000,
  );

  test("the keyboard walks a menu, enters and leaves a submenu, and Tab closes it", async () => {
    await open(1440, 900);
    await studio.rightClick(700, 400);
    await menusOpen(1);
    expect(await overlay.focused()).toBe("Randomize");
    await browser.press("ArrowDown");
    expect(await overlay.focused()).toBe("Save PNG");

    await studio.onElement(PATTERN_ITEM, "Pattern", "el.focus();");
    for (const back of ["ArrowLeft", "Escape"]) {
      await browser.press("ArrowRight");
      await menusOpen(2);
      expect(await overlay.focused()).toBe("Linear");
      await browser.press("ArrowDown");
      expect(await overlay.focused()).toBe("Radial");
      await browser.press(back);
      await waitFor(() => overlay.holds(`${PATTERN_ITEM}[aria-expanded="false"]:focus`));
      expect(await overlay.menus()).toBe(1);
      expect(await overlay.focused()).toBe("Pattern");
    }

    await browser.press("ArrowRight");
    await menusOpen(2);
    await studio.rightClick(300, 300);
    await menusOpen(1);
    await overlay.settled();
    expect(await overlay.menus()).toBe(1);

    await browser.press("Tab");
    await menusOpen(0);
    expect((await studio.settled()).avatar.pattern).toBe(DEFAULT_DESIGN.avatar.pattern);
  }, 60_000);

  test("a pointer at rest under a menu and its submenu leaves focus to the keyboard", async () => {
    await open(375, 812);
    await studio.rightClick(187, 406);
    await menusOpen(1);
    await overlay.settled();
    const underPointer = (): Promise<string> =>
      browser.evaluate(
        `overlay.label(document.elementFromPoint(187, 406).closest('[role^="menuitem"]'))`,
      );
    expect(["", "Randomize", "Pattern"]).not.toContain(await underPointer());
    expect(await overlay.focused()).toBe("Randomize");

    await studio.onElement(PATTERN_ITEM, "Pattern", "el.focus();");
    for (const back of ["ArrowLeft", "Escape", "ArrowLeft", "Escape"]) {
      await browser.press("ArrowRight");
      await browser.press(back);
      await studio.wait(200);
      expect(await overlay.menus()).toBe(1);
      expect(await overlay.focused()).toBe("Pattern");
    }

    await browser.press("ArrowRight");
    await studio.wait(200);
    expect(await overlay.menus()).toBe(2);
    expect(["", "Linear", "Pattern"]).not.toContain(await underPointer());
    expect(await overlay.focused()).toBe("Linear");
  }, 60_000);

  test("a pointer opens a submenu, skips disabled items, and chooses from it", async () => {
    await open(1440, 900);
    await studio.rightClick(700, 300);
    await menusOpen(1);
    await browser.hoverAt('[role="menuitem"][aria-disabled="true"]');
    await studio.wait(50);
    expect(await overlay.focused()).toBe("Randomize");

    await browser.hoverAt(PATTERN_ITEM);
    await menusOpen(2);
    expect(await overlay.focused()).toBe("Pattern");
    await studio.tap(PATTERN_ITEM);
    await overlay.settled();
    expect(await overlay.menus()).toBe(2);
    await tapText('[role="menu"] [role="menu"] [role="menuitemcheckbox"]', "Rings");
    await menusOpen(0);
    expect((await studio.settled()).avatar.pattern).toBe("rings");
  }, 60_000);

  test("the wheel scrolls a menu taller than the window and closes it elsewhere", async () => {
    await open(1024, 320);
    await studio.rightClick(300, 100);
    await menusOpen(1);
    const scrolled = (): Promise<number> =>
      studio.onElement('[role="menu"]', null, "return el.scrollTop;");
    const over = await browser.evaluate<{ x: number; y: number }>(`(() => {
      const { left, top } = overlay.box(overlay.open()[0]);
      return { x: left + 40, y: top + 60 };
    })()`);
    await browser.moveTo(over.x, over.y);
    await studio.wheel(over, 80);
    await waitFor(async () => (await scrolled()) > 0);
    expect(await overlay.menus()).toBe(1);
    await studio.wheel({ x: 900, y: 200 }, 80);
    await menusOpen(0);
  }, 60_000);

  test.each([
    { id: "patterns", width: 375, height: 812 },
    { id: "controls", width: 375, height: 812 },
    { id: "patterns", width: 800, height: 900 },
    { id: "controls", width: 800, height: 900 },
  ])(
    "a menu and an Undo toast work inside the $id drawer at $width",
    async (view) => {
      const { id, width, height } = view;
      await open(width, height);
      await studio.slide("Scale", 3);
      await studio.click("#controls header button", "Reset");
      await waitFor(() => overlay.holds('[role="status"]:popover-open'));
      await studio.tap(`[popovertarget="${id}"]`);
      await waitFor(() => overlay.holds(`#${id} [role="status"]:popover-open`));
      await studio.tap('[role="status"] button');
      expect((await studio.settled()).avatar.scale).toBe(3);
      expect(await drawers()).toEqual([id]);

      await studio.onElement(`#${id} [aria-label="Close"]`, null, "el.focus();");
      await studio.openMenu(`#${id} header`);
      await browser.press("Escape");
      await menusOpen(0);
      expect(await overlay.focused()).toBe("Close");
      expect(await drawers()).toEqual([id]);

      const { x, y } = await studio.pointAt(`#${id} header > span:nth-last-of-type(1)`);
      await studio.rightClick(x, y);
      await menusOpen(1);
      await tapText('[role="menuitemcheckbox"]', "Invert");
      await menusOpen(0);
      expect((await studio.settled()).avatar.invert).toBe(true);
      expect(await drawers()).toEqual([id]);

      await studio.rightClick(x, y);
      await menusOpen(1);
      await tapText('[role="menuitem"]', "Copy PNG");
      await waitFor(() => overlay.holds('[role="status"]:popover-open'));
      await studio.tap(`#${id} [aria-label="Close"]`);
      expect(await drawers()).toEqual([]);
      await waitFor(() => overlay.holds('#root > div > [role="status"]:popover-open'));
      expect(await studio.toast()).toMatch(/PNG|Clipboard/);
    },
    60_000,
  );

  test("a toast raised in a drawer stays when the drawer turns into a column", async () => {
    await open(800, 900);
    await studio.tap('[popovertarget="controls"]');
    await studio.slide("Scale", 3);
    await studio.tap("#controls header button");
    await waitFor(() => overlay.holds('#controls [role="status"]:popover-open'));
    await studio.resize(1440, 900);
    await waitFor(() => overlay.holds('#root > div > [role="status"]:popover-open'));
    await studio.tap('[role="status"] button');
    expect((await studio.settled()).avatar.scale).toBe(3);
  }, 60_000);
});
