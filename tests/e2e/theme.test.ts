import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { COLORS } from "./color-probe.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { AGENT, type StudioPage, studioPage } from "./studio-page.ts";

type Measured = { what: string; min: number; ratio: number };

const VARIATION = "[data-variation]";

const NAMED_PALETTE = "details button[aria-label][aria-pressed]:has(> i)";

const RUNNING = {
  badge: "[data-agent] i",
  row: '[aria-label="Agent activity"] li:last-child > i',
  stage: "canvas[data-mode]",
  caption: "dialog [aria-live] i",
};

const still = (mode: Design["mode"]): Design => ({
  ...DEFAULT_DESIGN,
  mode,
  background: { ...DEFAULT_DESIGN.background, animate: false },
});

describe.runIf(findChromeBinary() !== null)("studio theme (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: AGENT });
    studio = studioPage(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await browser.emulateMedia({});
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (design: Design = still("avatar")): Promise<void> => {
    await studio.open(site.url, design);
    await browser.evaluate<void>(COLORS);
    await waitFor(() => browser.evaluate<boolean>(`Boolean(window.ask)`));
  };

  const style = (selector: string, prop: string): Promise<string> =>
    browser.evaluate(
      `getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue("${prop}")`,
    );

  const startWork = async (): Promise<void> => {
    await browser.evaluate<void>(`(() => {
      ask({ notice: "calmer", level: "ok" });
      ask({ notice: 1 });
      work(1, "preview");
    })()`);
    await waitFor(
      async () =>
        (await studio.onElement("[data-agent]", null, "return el.dataset.agent;")) === "busy",
    );
  };

  const sliderTrack = async (): Promise<number> => {
    const clip = await browser.evaluate(`(() => {
      const slider = document.querySelector('input[type="range"]');
      slider.scrollIntoView({ block: "center" });
      const { right, y, height } = slider.getBoundingClientRect();
      return { x: right - 4, y: y + height / 2, width: 1, height: 1, scale: 1 };
    })()`);
    const { data } = await browser.send("Page.captureScreenshot", { format: "png", clip });
    return await browser.evaluate<number>(`(async () => {
      const shot = new Image();
      shot.src = "data:image/png;base64,${data}";
      await shot.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(shot, 0, 0);
      return colors.contrast("rgb(" + ctx.getImageData(0, 0, 1, 1).data.slice(0, 3).join() + ")", document.body);
    })()`);
  };

  const expectReadable = async (view: string, includes: readonly string[]): Promise<void> => {
    await studio.wait(400);
    const measured = await browser.evaluate<Measured[]>("colors.measured()");
    for (const text of includes) {
      expect(
        measured.some(({ what }) => what.includes(text)),
        `${view} shows ${text}`,
      ).toBe(true);
    }
    expect(
      measured.filter(({ min, ratio }) => ratio < min),
      view,
    ).toEqual([]);
  };

  test.each(["light", "dark"])(
    "text and icons are readable in the %s theme",
    async (scheme) => {
      await browser.emulateMedia({
        "prefers-color-scheme": scheme,
        "prefers-reduced-motion": "reduce",
      });

      await open(still("background"));
      await browser.evaluate<void>(
        `document.querySelectorAll('details:not([open]) > summary').forEach((el) => el.click())`,
      );
      await expectReadable("background", [
        "patterns",
        "Full HD",
        "1920×1080",
        "https://",
        "chevron",
        "icon",
      ]);

      await browser.evaluate<void>(`window.dispatchEvent(new DragEvent("dragover", {
      dataTransfer: (() => {
        const files = new DataTransfer();
        files.items.add(new File(["x"], "x.png", { type: "image/png" }));
        return files;
      })(),
    }))`);
      await expectReadable("drop overlay", ["Drop to dither", "Drop as logo"]);

      await open({ ...still("avatar"), avatar: { ...DEFAULT_DESIGN.avatar, pattern: "image" } });
      await expectReadable("avatar without an image", [
        "Drop an image",
        "Transparent outside shape",
      ]);

      await studio.addLogo("logo.svg");
      await studio.openMenu("canvas[data-mode]");
      await studio.onElement("[role=menuitem]", "Remove logo", "el.focus();");
      await expectReadable("context menu", ["Remove logo", "Space", "›", "✓"]);
      await browser.press("Escape");

      await startWork();
      await expectReadable("activity feed", [
        "calmer",
        "Refused an invalid server message",
        "Encoding WEBM",
        "status dot",
      ]);

      await studio.click("[data-agent]");
      await expectReadable("agent canvas", ["preview", "read-only", "Close", "status dot"]);
    },
    60_000,
  );

  test.each(["light", "dark"])(
    "the video progress bar stands out from its button in %s",
    async (scheme) => {
      await browser.emulateMedia({
        "prefers-color-scheme": scheme,
        "prefers-reduced-motion": "reduce",
      });
      await open();
      await studio.click('[data-region="export"] > button', "MP4");
      const { text, ratio, clear } = await studio.onElement<{
        text: string;
        ratio: number;
        clear: boolean;
      }>(
        '[data-region="export"] > button',
        "Cancel",
        `const bar = el.querySelector("i");
        const label = document.createRange();
        label.selectNodeContents(el.querySelector("svg").nextSibling);
        const { bottom } = el.getBoundingClientRect();
        return {
          text: el.innerText.trim(),
          ratio: colors.contrast(getComputedStyle(bar).backgroundColor, el),
          clear: label.getBoundingClientRect().bottom <= bottom - el.clientTop - bar.offsetHeight,
        };`,
      );
      expect(text).toMatch(/^Cancel/);
      expect(ratio).toBeGreaterThanOrEqual(3);
      expect(clear).toBe(true);
      await studio.click('[data-region="export"] > button', "Cancel");
    },
    60_000,
  );

  test("fields, pickers, and panes look the same in every browser theme", async () => {
    await browser.emulateMedia({ "prefers-color-scheme": "dark" });
    await open(still("background"));
    await studio.click('[aria-label="Light"]');

    for (const [field, value] of [
      ["header input", "42"],
      ['[aria-label="Width"]', "1920"],
      ['[aria-label="Height"]', "1080"],
    ] as const) {
      const corner = await studio.onElement<{ x: number; y: number }>(
        field,
        null,
        `el.scrollIntoView({ block: "center" });
        const { right, top } = el.getBoundingClientRect();
        return { x: right - 12, y: top + 9 };`,
      );
      await studio.tap(corner);
      expect(await studio.onElement(field, null, "return el.value;"), field).toBe(value);
    }
    expect(
      await browser.evaluate(`["#patterns > div", "#controls > div"].map((pane) =>
        getComputedStyle(document.querySelector(pane)).scrollbarWidth)`),
    ).toEqual(["thin", "thin"]);

    expect(await style("#controls select", "appearance")).toBe("none");
    expect(
      await studio.onElement<number>(
        "#controls select",
        null,
        `const arrow = getComputedStyle(el.parentElement, "::after").borderRightColor;
        return colors.contrast(arrow, el);`,
      ),
    ).toBeGreaterThanOrEqual(3);

    const pickers = await browser.evaluate<string[]>(`(() => {
      const look = ["border", "borderRadius", "color", "backgroundColor", "font", "height", "width"];
      return Array.from(document.querySelectorAll("#controls [data-drop-target]"), (el) =>
        look.map((name) => getComputedStyle(el)[name]).join());
    })()`);
    expect(pickers).toHaveLength(2);
    expect(new Set(pickers).size).toBe(1);
    expect(pickers[0]).toContain("dashed");

    const checks = (): Promise<string> => style("canvas[data-mode]", "background-image");
    expect(await checks()).toBe("none");
    await studio.click('[aria-label="Mode"] button', "Avatar");
    expect(await checks()).toContain("conic-gradient");
  }, 60_000);

  test.each(["light", "dark"])(
    "section headers and switches react to the pointer in %s",
    async (scheme) => {
      await browser.emulateMedia({
        "prefers-color-scheme": scheme,
        "prefers-reduced-motion": "reduce",
      });
      await open();
      for (const [target, part, prop] of [
        ["#controls summary", "#controls summary", "background-color"],
        ['[role="switch"]', '[role="switch"]', "color"],
        ['[role="switch"]', '[role="switch"] > i', "background-color"],
      ] as const) {
        await browser.moveTo(700, 400);
        const before = await style(part, prop);
        await browser.hoverAt(target);
        expect(await style(part, prop), `${part} ${prop}`).not.toBe(before);
      }
    },
    60_000,
  );

  test("System, Light, and Dark each set the colour scheme, the canvas, and the browser colour", async () => {
    const applied = (): Promise<{ scheme: string; canvas: string; browser: string[] }> =>
      browser.evaluate(`(() => ({
        scheme: getComputedStyle(document.documentElement).colorScheme,
        canvas: colors.hex(getComputedStyle(document.querySelector("#root > div")).backgroundColor),
        browser: Array.from(document.querySelectorAll('meta[name="theme-color"]'))
          .filter((meta) => matchMedia(meta.media).matches)
          .map((meta) => meta.content),
      }))()`);
    const light = { canvas: "#ebebee", browser: ["#ebebee"] };
    const dark = { canvas: "#0d0d0f", browser: ["#0d0d0f"] };

    for (const [system, resolved] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      await browser.emulateMedia({ "prefers-color-scheme": system });
      await open();
      expect(await applied(), system).toEqual({ scheme: "light dark", ...resolved });

      await studio.click('[aria-label="Dark"]');
      expect(await applied(), `Dark on ${system}`).toEqual({ scheme: "dark", ...dark });
      await studio.click('[aria-label="Light"]');
      expect(await applied(), `Light on ${system}`).toEqual({ scheme: "light", ...light });
      await studio.click('[aria-label="Match system"]');
      expect(await applied(), `System on ${system}`).toEqual({ scheme: "light dark", ...resolved });
    }
  }, 60_000);

  test("reduced motion stops the running indicators and the hover movement", async () => {
    const seen = async (): Promise<Record<string, string[]>> => {
      await open();
      await startWork();
      await studio.click("[data-agent]");
      const animations = await Promise.all(
        Object.values(RUNNING).map((selector) => style(selector, "animation-name")),
      );
      const visible = await browser.evaluate<string[]>(`${JSON.stringify(Object.values(RUNNING))}
        .map((selector) => document.querySelector(selector))
        .map((el) => String(el.checkVisibility() && el.getBoundingClientRect().width > 0 && (el.dataset.mode ? getComputedStyle(el).outlineStyle === "solid" : colors.contrast(getComputedStyle(el).backgroundColor, el, el.parentElement) >= 3)))`);
      await browser.press("Escape");

      const moved: string[] = [];
      for (const selector of [VARIATION, NAMED_PALETTE]) {
        await browser.hoverAt(selector);
        await waitFor(() =>
          studio.onElement<boolean>(selector, null, `return el.matches(":hover");`),
        );
        await studio.onElement(
          selector,
          null,
          "return Promise.all(el.getAnimations().map(({ finished }) => finished)).then(() => {});",
        );
        moved.push(
          ...(await Promise.all(
            ["translate", "scale", "transform"].map((prop) => style(selector, prop)),
          )),
        );
      }

      return { animations, visible, moved };
    };

    const visible = ["true", "true", "true", "true"];
    await browser.emulateMedia({ "prefers-reduced-motion": "reduce" });
    expect(await seen()).toEqual({
      animations: ["none", "none", "none", "none"],
      visible,
      moved: ["none", "none", "none", "none", "none", "none"],
    });

    await browser.emulateMedia({ "prefers-reduced-motion": "no-preference" });
    expect(await seen()).toEqual({
      animations: ["pulse", "pulse", "working", "pulse"],
      visible: expect.anything(),
      moved: ["0px -2px", "none", "none", "none", "1.06", "none"],
    });
  }, 60_000);

  test.each(["light", "dark"])(
    "more contrast strengthens borders and muted text in %s",
    async (scheme) => {
      const strengths = async (contrast: string): Promise<number[]> => {
        await browser.emulateMedia({
          "prefers-color-scheme": scheme,
          "prefers-contrast": contrast,
        });
        return await browser.evaluate<number[]>(`(() => {
        const toolbar = document.querySelector('[data-region="toolbar"]');
        const output = document.querySelector('[data-region="output"]');
        return [
          colors.contrast(getComputedStyle(toolbar).borderBottomColor, toolbar),
          colors.contrast(getComputedStyle(output).color, output),
        ];
      })()`);
      };

      await open();
      const [border = 0, muted = 0] = await strengths("no-preference");
      const [strongBorder, strongMuted] = await strengths("more");
      expect(border).toBeLessThan(3);
      expect(strongBorder).toBeGreaterThanOrEqual(3);
      expect(strongMuted).toBeGreaterThan(muted + 1);
    },
    60_000,
  );

  test("forced colours outline what is pressed, selected, or checked and keep only the art and swatches", async () => {
    await browser.emulateMedia({ "forced-colors": "active" });
    await open(still("background"));
    await studio.click('[role="switch"]', "Animate");
    await studio.wait(300);

    const states = await browser.evaluate<{ on: string[]; off: string[] }>(`(() => {
      const outlines = (value) => [...new Set(["aria-pressed", "aria-selected", "aria-checked"]
        .flatMap((name) => Array.from(document.querySelectorAll("[" + name + "=" + value + "]")))
        .map((el) => getComputedStyle(el))
        .map(({ outlineStyle, outlineWidth }) => outlineStyle + " " + outlineWidth))];
      return { on: outlines("true"), off: outlines("false").filter((outline) => !outline.startsWith("none")) };
    })()`);
    expect(states).toEqual({ on: ["solid 2px"], off: [] });

    const kept = await browser.evaluate<
      string[]
    >(`[...new Set(Array.from(document.querySelectorAll("*"))
      .filter((el) => getComputedStyle(el).forcedColorAdjust === "none")
      .map((el) => el.dataset.mode ? "art" : el.matches("label:has(> input[type=color]), label > input[type=color]") ? "swatch" : el.matches(${JSON.stringify(`${NAMED_PALETTE} > i`)}) ? "palette" : el.outerHTML))]`);
    expect(kept.sort()).toEqual(["art", "palette", "swatch"]);

    expect(
      await browser.evaluate<
        string[]
      >(`Array.from(document.querySelectorAll("button:not(:disabled, [aria-disabled=true])"))
        .filter((el) => el.textContent && colors.contrast(getComputedStyle(el).color, el, document.body) < 4.5)
        .map((el) => el.textContent)`),
    ).toEqual([]);
    expect(await sliderTrack()).toBeGreaterThanOrEqual(3);

    await studio.openMenu("canvas[data-mode]");
    expect(await style('[role="menu"]', "outline-style")).toBe("solid");
    expect(await style('[role="menuitem"]:focus', "outline-style")).toBe("solid");
  }, 60_000);
});
