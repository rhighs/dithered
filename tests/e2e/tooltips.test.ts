import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, cdpRecord, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type OverlayProbe, overlayProbe } from "./overlay-probe.ts";
import { WITHOUT_ANCHORS, WITHOUT_DELAYS, WITHOUT_INTEREST, withPlatform } from "./platform-lab.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const SIZES = [
  { width: 375, height: 812, drawer: true },
  { width: 768, height: 1024, drawer: true },
  { width: 1024, height: 700, drawer: false },
  { width: 1440, height: 900, drawer: false },
] as const;

const TIPS = `(() => {
  const tooltip = document.querySelector('[role="tooltip"]');
  const until = async (ready) => {
    for (let i = 0; i < 180 && !ready(); i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  const shows = (text) => tooltip.matches(":popover-open") && tooltip.textContent === text;
  window.tips = {
    shows,
    find: (root) =>
      Array.from(document.querySelectorAll(root + " [data-tip]"))
        .filter((el) => !el.matches(":disabled") && el.checkVisibility({ visibilityProperty: true })),
    centre: (el) => {
      el.scrollIntoView({ block: "center" });
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    },
    problems: async (el, how) => {
      const text = el.dataset.tip;
      const name = how + " " + (el.getAttribute("aria-label") ?? el.textContent) + ": ";
      await until(() => shows(text));
      if (!shows(text)) return [name + "shows " + JSON.stringify(tooltip.textContent)];
      await until(() => tooltip.getAnimations().length === 0);
      const box = overlay.box(tooltip);
      const control = overlay.box(el);
      const gap = Math.max(box.top - control.bottom, control.top - box.bottom);
      const found = [];
      if (gap > 8 || box.left > control.right || box.right < control.left) found.push(name + "is away from its control");
      if (!overlay.inside(box)) found.push(name + "leaves the window");
      if (overlay.meet(box, control)) found.push(name + "covers its control");
      if (overlay.scrollbars() !== "0,0") found.push(name + "adds a scrollbar");
      if (box.right - box.left > 241 || tooltip.scrollWidth > tooltip.clientWidth) found.push(name + "does not wrap");
      return found;
    },
    gone: () => until(() => !tooltip.matches(":popover-open")),
  };
})()`;

describe.runIf(findChromeBinary() !== null)("studio tooltips (headless Chromium)", () => {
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

  const open = async (width: number, height: number, mode: Design["mode"]): Promise<void> => {
    await studio.resize(width, height);
    await studio.open(site.url, { ...DEFAULT_DESIGN, mode });
    await overlay.install();
    await browser.evaluate<void>(TIPS);
    await browser.evaluate<void>(
      `document.querySelectorAll("details:not([open]) > summary").forEach((el) => el.click())`,
    );
    await browser.moveTo(1, height - 1);
    await browser.press("Escape");
  };

  const problemsIn = async (root: string): Promise<{ count: number; problems: string[] }> => {
    const count = await browser.evaluate<number>(`tips.find("${root}").length`);
    const problems: string[] = [];
    for (let i = 0; i < count; i++) {
      const el = `tips.find("${root}")[${i}]`;
      const { x, y } = await browser.evaluate<{ x: number; y: number }>(`tips.centre(${el})`);
      await browser.moveTo(x, y);
      problems.push(...(await browser.evaluate<string[]>(`tips.problems(${el}, "hover")`)));
    }

    await browser.moveTo(1, 1);
    await browser.evaluate<void>("tips.gone()");
    problems.push(
      ...(await browser.evaluate<string[]>(`(async () => {
        const problems = [];
        for (const el of tips.find("${root}")) {
          el.focus({ focusVisible: true });
          problems.push(...(await tips.problems(el, "focus")));
        }
        document.activeElement.blur();
        await tips.gone();
        return problems;
      })()`)),
    );
    return { count, problems };
  };

  test.each([
    { name: "shown by the browser", sources: [WITHOUT_DELAYS] },
    {
      name: "shown and placed by script",
      sources: [WITHOUT_DELAYS, WITHOUT_INTEREST, WITHOUT_ANCHORS],
    },
  ])(
    "every tooltip, $name, stays inside the window and beside its control",
    async ({ sources }) => {
      await withPlatform(browser, sources, async () => {
        for (const { width, height, drawer } of SIZES) {
          for (const mode of ["avatar", "background"] as const) {
            await open(width, height, mode);
            const view = `${mode} at ${width}x${height}`;
            const main = await problemsIn("[data-region=column]");
            expect(main.problems, view).toEqual([]);
            expect(main.count, view).toBeGreaterThanOrEqual(mode === "avatar" ? 15 : 13);

            if (drawer) {
              await studio.tap('[popovertarget="controls"]');
              await waitFor(() => overlay.holds("#controls:popover-open"));
            }
            const inspector = await problemsIn("#controls");
            expect(inspector.problems, view).toEqual([]);
            expect(inspector.count, view).toBeGreaterThanOrEqual(8);
          }
        }
      });
    },
    180_000,
  );

  test("a tooltip opens upward from the export bar and describes only its own button", async () => {
    await withPlatform(browser, [WITHOUT_DELAYS], async () => {
      await open(1024, 400, "avatar");
      const described = async (): Promise<string[]> => {
        const { nodes } = await browser.send("Accessibility.getFullAXTree");
        const buttons = (Array.isArray(nodes) ? nodes : [])
          .map(cdpRecord)
          .filter(({ role }) => cdpRecord(role)["value"] === "button");
        return buttons.map(({ name, description }) =>
          [name, description].map((part) => (part ? cdpRecord(part)["value"] : "")).join(" | "),
        );
      };

      const before = await described();
      expect(before).toContain("HTML | Live snippet for any web page");
      expect(before).toContain("Copy share link | ");
      for (const name of ["Live snippet for any web page", "Save PNG (S)"]) {
        const button = `main [data-tip="${name}"]`;
        await browser.evaluate<void>(
          `document.querySelector("[data-region=column]").scrollTo(0, 0)`,
        );
        const { x, y } = await studio.pointAt(button);
        await browser.moveTo(x, y);
        await waitFor(
          async () => (await studio.onElement('[role="tooltip"]', name, "return true;")) === true,
        );
        await browser.evaluate<void>(
          `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`,
        );
        expect(await described()).toEqual(before);
        expect(
          await browser.evaluate(
            `overlay.box(document.querySelector('[role="tooltip"]')).bottom <= overlay.box(document.querySelector('${button}')).top`,
          ),
        ).toBe(true);
      }
    });
  }, 60_000);

  test.each([
    { name: "shown by the browser", sources: [] },
    { name: "shown and placed by script", sources: [WITHOUT_INTEREST, WITHOUT_ANCHORS] },
  ])(
    "a tooltip, $name, passes hover and clicks to the control under it",
    async ({ sources }) => {
      await withPlatform(browser, sources, async () => {
        await open(1440, 900, "avatar");
        const above = '#controls [aria-label="Midnight"]';
        const below = '#controls [aria-label="Lagoon"]';
        await browser.hoverAt(above);
        await waitFor(() => browser.evaluate(`tips.shows("Midnight")`));
        const target = await studio.pointAt(below);
        expect(
          await browser.evaluate(`(({ left, top, right, bottom }) =>
            left < ${target.x} && right > ${target.x} && top < ${target.y} && bottom > ${target.y}
          )(overlay.box(document.querySelector('[role="tooltip"]')))`),
        ).toBe(true);

        await studio.tap(target);
        await waitFor(() => overlay.holds(`${below}[aria-pressed="true"]`));

        await browser.hoverAt(above);
        await waitFor(() => browser.evaluate(`tips.shows("Midnight")`));
        await browser.moveTo(target.x, target.y);
        await waitFor(() => browser.evaluate(`tips.shows("Lagoon")`));
      });
    },
    60_000,
  );

  test("Escape and leaving the control hide a tooltip and a menu button shows none while open", async () => {
    await withPlatform(browser, [WITHOUT_DELAYS], async () => {
      await open(1440, 900, "avatar");
      const isShown = (): Promise<boolean> => overlay.holds('[role="tooltip"]:popover-open');
      const more = '[aria-label="More actions"]';
      await browser.hoverAt(more);
      await waitFor(isShown);
      await browser.press("Escape");
      await waitFor(async () => !(await isShown()));

      await browser.moveTo(1, 1);
      await browser.hoverAt(more);
      await waitFor(isShown);
      await browser.moveTo(1, 1);
      await waitFor(async () => !(await isShown()));

      await studio.tap(more);
      await waitFor(async () => (await overlay.menus()) === 1);
      await studio.wait(200);
      expect(await isShown()).toBe(false);
    });
  }, 60_000);
});
