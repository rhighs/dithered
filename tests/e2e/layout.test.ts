import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design, formatOf, type Params } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { DIST_DIR, type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type LayoutProbe, layoutProbe } from "./layout-probe.ts";
import { AGENT, type StudioPage, studioPage } from "./studio-page.ts";

const EIGHT = [
  "#0b1020",
  "#1f3a5f",
  "#2f6f8f",
  "#4fb3a5",
  "#a8d8a0",
  "#f2e29b",
  "#f09a5b",
  "#d94f4f",
];

const LONG_NAME = "a-very-long-logo-file-name-exported-from-a-design-tool-final-version-2.svg";

const LONG_TITLE = "a-very-long-preset-name-that-no-toolbar-can-show-in-full";

const still: Partial<Params> = { animate: false, palette: EIGHT };

const avatar: Design = {
  ...DEFAULT_DESIGN,
  avatar: { ...DEFAULT_DESIGN.avatar, ...still },
  background: { ...DEFAULT_DESIGN.background, ...still },
};

const background = (format: Parameters<typeof formatOf>[0]): Design => ({
  ...avatar,
  mode: "background",
  format: formatOf(format),
});

const DESIGNS: Readonly<Record<string, Design>> = {
  Avatar: avatar,
  "Full HD": background("desktop-hd"),
  "X header": background("x-header"),
  Reel: background("reel"),
};

const VIEWPORTS = [
  [320, 640],
  [375, 812],
  [768, 1024],
  [899, 900],
  [1024, 700],
  [1440, 900],
  [2560, 1080],
] as const;

const PANES = [
  { id: "patterns", column: 1101 },
  { id: "controls", column: 900 },
] as const;

const SWEEP = `(() => {
  const problems = [];
  const check = (ok, what) => { if (!ok) problems.push(innerWidth + ": " + what); };
  const box = (selector) => document.querySelector(selector).getBoundingClientRect();
  const all = (selector) => Array.from(document.querySelectorAll(selector)).filter((el) => el.checkVisibility());
  const main = box("main");
  const bar = document.querySelector('[data-region="toolbar"]');
  const page = document.documentElement;

  check(page.scrollWidth <= page.clientWidth, "page scrolls sideways");
  check(innerWidth >= 900 || main.width === innerWidth, "main is " + main.width);
  check(bar.scrollWidth <= bar.clientWidth, "toolbar is " + bar.scrollWidth + " in " + bar.clientWidth);
  for (const el of all('[data-region="toolbar"] :is(button, input)')) {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    check(left >= main.left && right <= main.right && top >= 0 && bottom <= innerHeight, "outside: " + layout.named(el));
  }

  const seed = document.querySelector('[data-region="toolbar"] input');
  const seedBox = seed.parentElement.getBoundingClientRect();
  check(seedBox.width >= 100 && seed.getBoundingClientRect().right <= seedBox.right, "seed is " + seedBox.width);
  for (const name of ["Undo", "Redo"]) {
    const { width, height } = box('[data-region="toolbar"] [aria-label="' + name + '"]');
    check(width >= 28 && height >= 28, name + " is " + width);
  }
  for (const tab of all('[aria-label="Mode"] button')) {
    const text = document.createRange();
    text.selectNodeContents(tab);
    check((tab.clientWidth - text.getBoundingClientRect().width) / 2 >= 8, "tight tab " + tab.textContent);
  }

  check(box('[aria-label="Export size"]').width <= 260, "size selector is too wide");
  for (const el of all('[data-region="export"] button')) {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    check(left >= main.left && right <= main.right && el.contains(hit), "export: " + layout.named(el));
  }

  for (const [id, column] of [["patterns", 1101], ["controls", 900]]) {
    const pane = document.getElementById(id);
    const inline = innerWidth >= column;
    check(pane.checkVisibility() === inline && pane.popover === (inline ? null : "auto"), id + " pane");
    check(all('[popovertarget="' + id + '"]').length === (inline ? 0 : 1), id + " button");
  }
  return problems;
})()`;

describe.runIf(findChromeBinary() !== null)("studio layout (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let probe: LayoutProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    studio = studioPage(browser);
    probe = layoutProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await studio.touch(false);
    await studio.safeArea({});
    await studio.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (design: Design): Promise<void> => {
    await studio.open(site.url, design);
    await probe.install();
  };

  const resize = async (width: number, height: number): Promise<void> => {
    await studio.resize(width, height);
    await studio.frames(3);
  };

  const askAgent = async (request: Record<string, unknown>): Promise<void> => {
    await waitFor(() => browser.evaluate<boolean>("Boolean(window.ask)"));
    await browser.evaluate<void>(`void ask(${JSON.stringify({ id: 1, request })})`);
    await studio.frames(3);
  };

  const withAgent = async (run: () => Promise<void>): Promise<void> => {
    const { identifier } = await browser.send("Page.addScriptToEvaluateOnNewDocument", {
      source: AGENT,
    });
    try {
      await run();
    } finally {
      await browser.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }
  };

  const eachPane = async (
    width: number,
    run: (id: (typeof PANES)[number]["id"]) => Promise<void>,
  ): Promise<void> => {
    for (const { id, column } of PANES) {
      const drawer = width < column;
      if (drawer) {
        await studio.click(`[popovertarget="${id}"]`);
        await studio.frames(2);
      }
      await run(id);
      if (drawer) {
        await studio.click(`#${id} [aria-label="Close"]`);
      }
    }
  };

  test.each(Object.entries(DESIGNS))(
    "%s fits every viewport with nothing clipped, overlapping, or scrolling sideways",
    async (_name, design) => {
      await withAgent(async () => {
        await open(design);
        await studio.addLogo(LONG_NAME);
        await askAgent({ type: "render_image" });
        await browser.evaluate<void>(
          `document.querySelectorAll('h5 button[aria-expanded="false"]').forEach((el) => el.click())`,
        );

        for (const [width, height] of VIEWPORTS) {
          await resize(width, height);
          const at = `${width}x${height}`;
          const stage = await probe.report("main");
          expect(stage, at).toMatchObject({ clipped: [], overlaps: [] });
          expect(stage.count, at).toBeGreaterThan(20);
          expect((await probe.box("#controls")).right, at).toBe(width >= 900 ? width : 0);

          const frame = await probe.box('[data-region="frame"]');
          const canvas = await probe.box("canvas[data-mode]");
          expect(canvas.left, at).toBeGreaterThan(frame.left + 6);
          expect(canvas.right, at).toBeLessThan(frame.right - 6);
          expect(canvas.top, at).toBeGreaterThan(frame.top + 6);
          expect(canvas.bottom, at).toBeLessThan(frame.bottom - 6);

          await eachPane(width, async (id) => {
            const scroller = `#${id} > div`;
            const where = `${id} at ${at}`;
            const report = await probe.report(`#${id}`);
            expect(report, where).toMatchObject({ clipped: [], overlaps: [] });
            expect(report.count, where).toBeGreaterThanOrEqual(24);
            if (width === 375 && id === "controls") {
              const seen = (await probe.box("#controls")).top - canvas.top;
              expect(seen / canvas.height, where).toBeGreaterThanOrEqual(0.5);
            }
            for (const scrollbar of ["0px", "15px"]) {
              await studio.onElement<void>(
                scroller,
                null,
                `el.style.marginRight = "${scrollbar}";`,
              );
              const { scroll, client } = await probe.overflow(scroller);
              expect(scroll, `${where} with a ${scrollbar} scrollbar`).toBeLessThanOrEqual(client);
            }
            await studio.onElement<void>(scroller, null, `el.style.marginRight = "";`);
          });
        }

        if (design.mode === "avatar") {
          expect((await probe.box("canvas[data-mode]")).width).toBeGreaterThan(480);
        }
      });
    },
    60_000,
  );

  test("the toolbar, export bar, and panes fit at every width with and without an agent", async () => {
    const sweep = async (): Promise<string[]> => {
      const problems: string[] = [];
      const steps = Array.from({ length: 40 }, (_, i) => 320 + i * 30);
      for (const width of [...steps, 375, 899, 1100, 1101, 1500]) {
        await resize(width, 1000);
        problems.push(...(await browser.evaluate<string[]>(SWEEP)));
      }
      return problems;
    };
    const rows = async (width: number): Promise<number> => {
      await resize(width, 900);
      return await browser.evaluate<number>(`(() => {
        const tops = layout.controls('[data-region="toolbar"]').map((el) => el.getBoundingClientRect());
        return tops.filter(({ top }, i) => !tops.slice(0, i).some((b) => top < b.bottom)).length;
      })()`);
    };

    await open(avatar);
    expect(await sweep()).toEqual([]);

    await withAgent(async () => {
      await open(avatar);
      await askAgent({ type: "set_design", preset: LONG_TITLE });
      await browser.evaluate<void>(
        `void ask({ id: 2, request: { type: "render_image" }, note: "" })`,
      );
      expect(await sweep()).toEqual([]);
      expect(await rows(1440)).toBe(1);
      expect(await rows(375)).toBeLessThanOrEqual(3);
    });
  }, 90_000);

  test("controls are at least 40px for touch and in narrow windows and keep their size for a mouse", async () => {
    const small = async (width: number): Promise<string[]> => {
      const reports = [await probe.report("main")];
      await eachPane(width, async (id) => {
        reports.push(await probe.report(`#${id}`));
      });
      await studio.openMenu("canvas[data-mode]");
      reports.push(await probe.report('[role="menu"]'));
      await browser.press("Escape");
      return reports
        .flatMap(({ sizes }) => sizes)
        .filter((size) => size.width < 40 || size.height < 40)
        .map((size) => `${size.name} ${size.width}x${size.height}`);
    };
    const size = async (selector: string): Promise<string> => {
      const { width, height } = await probe.box(selector);
      return `${Math.round(width)}x${Math.round(height)}`;
    };
    const thumb = (): Promise<string> =>
      browser.evaluate(
        `getComputedStyle(document.documentElement).getPropertyValue("--spacing-thumb")`,
      );

    for (const design of [avatar, background("reel")]) {
      await open(design);
      await studio.addLogo(LONG_NAME);
      await browser.evaluate<void>(
        `document.querySelectorAll('h5 button[aria-expanded="false"]').forEach((el) => el.click())`,
      );

      for (const [touch, width, height] of [
        [true, 375, 812],
        [true, 768, 1024],
        [true, 1024, 700],
        [false, 768, 1024],
      ] as const) {
        await studio.touch(touch);
        await resize(width, height);
        expect(await small(width), `${width} ${touch ? "touch" : "mouse"}`).toEqual([]);
        expect(await thumb()).toBe("24px");
      }

      for (const [width, height] of [
        [1024, 700],
        [1440, 900],
      ] as const) {
        await resize(width, height);
        expect(await thumb()).toBe("14px");
        expect(await size('main [aria-label="Undo"]')).toBe("28x28");
        expect(await size('main [aria-label="Copy share link"]')).toBe("28x28");
        expect(await size('main [aria-label="Focus"]')).toBe("28x24");
        expect(await size('[aria-label="Remove logo"]')).toBe("24x24");
        expect(await size('label:has(> [aria-label="Colour 1"])')).toBe("24x24");
        expect((await probe.box('[aria-label="Mode"] button')).height).toBe(24);
        expect((await probe.box('input[type="range"]')).height).toBe(24);
      }
    }
  }, 60_000);

  test("every edge control stays clear of the safe areas", async () => {
    const styles = (await readdir(join(DIST_DIR, "assets"))).find((name) => name.endsWith(".css"));
    const css = await readFile(join(DIST_DIR, "assets", defined(styles, "stylesheet")), "utf8");
    expect(css).toMatch(/\{height:100vh\}.*@supports \(height:100dvh\)\{[^}]*\{height:100dvh\}/s);

    await withAgent(async () => {
      await open(avatar);
      expect(
        await browser.evaluate<string>(`document.querySelector('meta[name="viewport"]').content`),
      ).toContain("viewport-fit=cover");

      await studio.safeArea({ top: 44, bottom: 34 });
      await resize(375, 812);
      const clear = async (selector: string): Promise<void> => {
        const { top, bottom } = await probe.box(selector);
        expect(top, selector).toBeGreaterThanOrEqual(44);
        expect(bottom, selector).toBeLessThanOrEqual(812 - 34);
      };

      await clear('[data-region="toolbar"]');
      await clear('[data-region="export"]');
      await eachPane(375, async (id) => {
        await clear(`#${id} > header`);
        await clear(`#${id} > div`);
      });

      await studio.click("#controls header button", "Reset");
      await studio.slide("Scale", 3);
      await studio.click("#controls header button", "Reset");
      await clear('[role="status"]');

      await waitFor(() =>
        browser.evaluate<boolean>(`Boolean(document.querySelector("[data-agent]"))`),
      );
      await studio.click("[data-agent]");
      await clear('[role="dialog"] canvas');
      await clear('[role="dialog"] [aria-live]');
      await browser.press("Escape");
    });
  }, 60_000);

  test("parts inside main and the panes follow the width of their container", async () => {
    await open(background("desktop-hd"));
    const columns = (): Promise<number> =>
      studio.onElement(
        "section button:has(canvas)",
        null,
        `return getComputedStyle(el.parentElement).gridTemplateColumns.split(" ").length;`,
      );
    expect(
      await browser.evaluate<string[]>(
        `["main", "#patterns > div", "#controls > div"].map((selector) => getComputedStyle(document.querySelector(selector)).containerType)`,
      ),
    ).toEqual(["inline-size", "inline-size", "inline-size"]);
    expect(await columns()).toBe(2);

    await resize(620, 900);
    await studio.click('[popovertarget="controls"]');
    expect(await columns()).toBe(4);
  }, 60_000);
});
