import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const AGENT = `(() => {
  const { fetch } = window;
  window.fetch = (...args) =>
    args[0] === "/__health"
      ? Promise.resolve(Response.json({ app: "dithered", ok: true }))
      : fetch(...args);
  window.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      window.ask = (message) => this.onmessage({ data: JSON.stringify(message) });
      setTimeout(() => this.onopen());
    }
    send() {}
    close() {}
  };
  window.VideoEncoder = class {
    static isConfigSupported = () => new Promise(() => {});
  };
})()`;

const COLORS = `(() => {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a], under) => [r, g, b].map((c, i) => c * a + under[i] * (1 - a));
  const backdrop = (el) =>
    el ? over(rgba(getComputedStyle(el).backgroundColor), backdrop(el.parentElement)) : [255, 255, 255];
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const opacity = (el) => (el ? Number(getComputedStyle(el).opacity) * opacity(el.parentElement) : 1);
  const contrast = (color, el, behind = el) => {
    const under = backdrop(behind);
    const [r, g, b, a] = rgba(color);
    const [high, low] = [luminance(over([r, g, b, a * opacity(el)], under)), luminance(under)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  const shown = (el) =>
    el.checkVisibility({ visibilityProperty: true }) && !el.closest(":disabled, [aria-disabled=true]");
  const measured = () => {
    const found = [];
    const add = (what, min, color, el, behind) => {
      if (shown(el)) found.push({ what, min, ratio: contrast(color, el, behind) });
    };
    const texts = document.createTreeWalker(document.querySelector("#root"), NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { data, parentElement: el } = texts.currentNode;
      if (data.trim() && el.tagName !== "OPTION") add(data.trim(), 4.5, getComputedStyle(el).color, el);
    }
    for (const el of document.querySelectorAll("select, input:is([type=text], [type=number])")) {
      const empty = el.placeholder && !el.value;
      add(el.value || el.placeholder, 4.5, getComputedStyle(el, empty ? "::placeholder" : null).color, el);
    }
    for (const el of document.querySelectorAll("svg")) add("icon", 3, getComputedStyle(el).stroke, el);
    for (const el of document.querySelectorAll("h5 button")) {
      add("chevron " + el.textContent, 3, getComputedStyle(el, "::after").borderRightColor, el);
    }
    for (const el of document.querySelectorAll("[data-agent] i, [aria-live] i")) {
      add("status dot", 3, getComputedStyle(el).backgroundColor, el, el.parentElement);
    }
    return found;
  };
  window.colors = { hex: (color) => "#" + rgba(color).slice(0, 3).map((c) => c.toString(16).padStart(2, "0")).join(""), contrast, measured };
})()`;

type Measured = { what: string; min: number; ratio: number };

const VARIATION = "[data-variation]";

const PALETTE_PRESET = "section button[aria-label][aria-pressed]:has(> i)";

const RUNNING = {
  badge: "[data-agent] i",
  row: '[aria-label="Agent activity"] li:last-child > i',
  stage: "canvas[data-mode]",
  caption: '[role="dialog"] [aria-live] i',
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
      ask({
        id: 1,
        request: {
          type: "render_video", mode: "avatar", width: 64, height: 64,
          format: "webm", seconds: 1, fps: 12, cycles: 1,
        },
        note: "preview",
      });
    })()`);
    await waitFor(
      async () =>
        (await studio.onElement("[data-agent]", null, "return el.dataset.agent;")) === "busy",
    );
  };

  const addLogo = async (): Promise<void> => {
    await browser.evaluate<void>(`(() => {
      const logo = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>';
      const files = new DataTransfer();
      files.items.add(new File([logo], "logo.svg", { type: "image/svg+xml" }));
      const picker = document.querySelector('input[type="file"]');
      picker.files = files.files;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await waitFor(() =>
      browser.evaluate<boolean>(`Boolean(document.querySelector('[aria-label="Remove logo"]'))`),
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
        `document.querySelectorAll('h5 button[aria-expanded="false"]').forEach((el) => el.click())`,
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

      await addLogo();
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
      await expectReadable("agent canvas", ["preview", "read-only. Esc closes", "status dot"]);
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
      for (const selector of [VARIATION, PALETTE_PRESET]) {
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
      .map((el) => el.dataset.mode ? "art" : el.matches("label:has(> input[type=color]), label > input[type=color]") ? "swatch" : el.matches(${JSON.stringify(`${PALETTE_PRESET} > i`)}) ? "preset" : el.outerHTML))]`);
    expect(kept.sort()).toEqual(["art", "preset", "swatch"]);

    expect(
      await browser.evaluate<string[]>(`Array.from(document.querySelectorAll("button:enabled"))
        .filter((el) => el.textContent && colors.contrast(getComputedStyle(el).color, el, document.body) < 4.5)
        .map((el) => el.textContent)`),
    ).toEqual([]);
    expect(await sliderTrack()).toBeGreaterThanOrEqual(3);

    await studio.openMenu("canvas[data-mode]");
    expect(await style('[role="menu"]', "outline-style")).toBe("solid");
    expect(await style('[role="menuitem"]:focus', "outline-style")).toBe("solid");
  }, 60_000);
});
