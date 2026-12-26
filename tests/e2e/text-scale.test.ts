import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design, type Mode, type Params } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type LayoutProbe, layoutProbe } from "./layout-probe.ts";
import { AGENT, type StudioPage, studioPage } from "./studio-page.ts";

const LONG_NAME = "a-very-long-logo-file-name-exported-from-a-design-tool-final-version-2.svg";

const DOUBLED = 32;

type View = { readonly width: number; readonly height: number; readonly text: number };

const VIEWS = [
  { width: 375, height: 812, text: DOUBLED },
  { width: 768, height: 1024, text: DOUBLED },
  { width: 1024, height: 700, text: DOUBLED },
  { width: 1440, height: 900, text: DOUBLED },
  { width: 720, height: 450, text: 16 },
  { width: 320, height: 812, text: 16 },
] as const;

const SCROLLERS = [
  "html",
  "[data-region=column]",
  "[data-region=toolbar]",
  "main",
  "#patterns > div",
  "#controls > div",
];

const busiest: Partial<Params> = { animate: true, ditherMotion: "flow", interact: "lens" };

const design = (mode: Mode, params: Partial<Params> = busiest): Design => ({
  ...DEFAULT_DESIGN,
  mode,
  avatar: { ...DEFAULT_DESIGN.avatar, ...params },
  background: { ...DEFAULT_DESIGN.background, ...params },
});

describe.runIf(findChromeBinary() !== null)("studio text size (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let probe: LayoutProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: AGENT });
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    studio = studioPage(browser);
    probe = layoutProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await studio.textSize(16);
    await studio.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (opened: Design): Promise<void> => {
    await studio.open(site.url, opened);
    await probe.install();
    await waitFor(() => browser.evaluate<boolean>("Boolean(window.ask)"));
    await browser.evaluate<void>(
      `document.querySelectorAll("details:not([open]) > summary").forEach((el) => el.click())`,
    );
  };

  const show = async ({ width, height, text }: View): Promise<void> => {
    await studio.textSize(text);
    await studio.resize(width, height);
    await studio.frames(4);
  };

  test.each(["avatar", "background"] as const)(
    "%s cuts no text, overlaps no controls, and never scrolls sideways with doubled text or zoom",
    async (mode) => {
      await open(design(mode));
      await studio.addLogo(LONG_NAME);

      for (const view of VIEWS) {
        await show(view);
        const at = `${view.width}x${view.height} at ${view.text}px`;
        expect(await browser.evaluate("getComputedStyle(document.body).fontSize"), at).toBe(
          view.text === DOUBLED ? "26px" : "13px",
        );

        const fits = async (root: string, truncated: readonly string[] = []): Promise<void> => {
          expect(await probe.report(root), `${root} ${at}`).toMatchObject({
            clipped: [],
            overlaps: [],
          });
          expect(await probe.cutText(root), `${root} ${at}`).toEqual(truncated);
          for (const scroller of SCROLLERS) {
            const { scroll, client } = await probe.overflow(scroller);
            expect(scroll, `${scroller} ${at}`).toBeLessThanOrEqual(client);
          }
        };

        await fits("[data-region=column]");
        for (const id of ["patterns", "controls"]) {
          await studio.click(`[popovertarget="${id}"]`);
          await studio.frames(3);
          await fits(`#${id}`, id === "controls" ? [LONG_NAME] : []);
          await browser.press("Escape");
        }
      }
    },
    60_000,
  );

  test("menus, tooltips, the empty state, and the agent dialog fit a phone with doubled text", async () => {
    await show(VIEWS[0]);
    await open(design("avatar", { pattern: "image" }));
    const fits = async (root: string): Promise<void> => {
      const { left, right } = await probe.box(root);
      expect(left, root).toBeGreaterThanOrEqual(0);
      expect(right, root).toBeLessThanOrEqual(375);
      expect(await probe.cutText(root), root).toEqual([]);
    };

    const picker = await probe.box("[data-region=frame] > button");
    expect(picker.right).toBeLessThanOrEqual((await probe.box("[data-region=frame]")).right);
    await fits("[data-region=frame] > button");

    await studio.openMenu("canvas[data-mode]");
    await fits("[role=menu]");
    await studio.click("[role=menuitem]", "Pattern");
    await studio.frames(3);
    await fits("[role=menu] [role=menu]");
    await browser.press("Escape");
    await browser.press("Escape");

    await browser.hoverAt('[data-tip^="Randomize"]');
    await waitFor(() =>
      browser.evaluate<boolean>(`Boolean(document.querySelector("[role=tooltip]:popover-open"))`),
    );
    await fits("[role=tooltip]");

    await studio.onElement("h1", null, "el.focus();");
    await fits("h1");
    await browser.evaluate<void>(`work(1, "a note about the preview")`);
    await studio.click("[data-agent]");
    await studio.frames(3);
    await fits("dialog");
    await browser.press("Escape");
  }, 60_000);

  test("Load has the top and height of its field with and without an error", async () => {
    for (const text of [16, DOUBLED]) {
      await studio.textSize(text);
      await open(design("avatar"));
      if (text === DOUBLED) {
        await studio.click('[popovertarget="controls"]');
      }
      for (const error of [false, true]) {
        if (error) {
          await studio.onElement("#controls label[for]", "Logo URL", "el.control.focus();");
          await browser.send("Input.insertText", { text: "ftp://example.com" });
          await browser.press("Enter");
          await waitFor(() =>
            browser.evaluate<boolean>(
              `Boolean(document.querySelector('#controls [role="alert"]'))`,
            ),
          );
        }
        const [field, load] = await browser.evaluate<{ top: number; height: number }[]>(`(() => {
          const load = document.querySelector('[aria-label="Load Logo URL"]');
          return [load.previousElementSibling, load].map((el) => el.getBoundingClientRect())
            .map(({ top, height }) => ({ top, height }));
        })()`);
        expect(load, `${text}px, ${error ? "with" : "without"} an error`).toEqual(field);
        expect(load?.height).toBeGreaterThan(text);
      }
      await browser.evaluate<void>("document.activeElement.blur()");
    }
  }, 60_000);

  test.each([
    [320, 568, 16],
    [375, 481, 16],
    [375, 1000, DOUBLED],
    [1024, 481, 16],
  ])(
    "using the sticky toolbar at %ix%i with %ipx text never scrolls the canvas column",
    async (width, height, text) => {
      await show({ width, height, text });
      await open(design("avatar", { seed: 4, invert: false, animate: false }));
      await studio.onElement('main [aria-expanded="false"]', "Variations", "el.click();");
      const bottom = await studio.onElement<number>(
        "[data-region=column]",
        null,
        "el.scrollTop = el.scrollHeight; return el.scrollTop;",
      );
      expect(bottom).toBeGreaterThan(0);
      expect((await probe.box("[data-region=toolbar]")).top).toBe(0);

      const click = async (control: string): Promise<void> => {
        const at = await probe.box(`[data-region=toolbar] ${control}`);
        await studio.tap({ x: (at.left + at.right) / 2, y: (at.top + at.bottom) / 2 });
      };
      for (const [step, use] of [
        ["click Seed", () => click("input")],
        ["type in Seed", () => browser.send("Input.insertText", { text: "1" })],
        ["tab to the next control", () => browser.press("Tab")],
        ["click Invert", () => click('[aria-label="Invert"]')],
        ["click Animate", () => click('[aria-label="Animate"]')],
      ] as const) {
        await use();
        await studio.frames(2);
        expect(
          await studio.onElement("[data-region=column]", null, "return el.scrollTop;"),
          step,
        ).toBe(bottom);
      }
      const { seed, invert, animate } = (await studio.settled()).avatar;
      expect({ seed, invert, animate }).toEqual({ seed: 41, invert: true, animate: true });
    },
    60_000,
  );

  test("a toast stays in the window after a low window has scrolled the toolbar away", async () => {
    await show(VIEWS[4]);
    await open(design("avatar"));
    await studio.onElement("[data-region=column]", null, "el.scrollTop = el.scrollHeight;");
    expect((await probe.box("[data-region=toolbar]")).top).toBeLessThan(0);
    await studio.click('[aria-label="Copy share link"]');
    await waitFor(async () => (await studio.toast()) !== null);
    const { top, bottom } = await probe.box("[role=status]");
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(450);
  }, 60_000);
});
