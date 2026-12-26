import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, cdpRecord, openCdpBrowser } from "./cdp-browser.ts";
import { COLORS } from "./color-probe.ts";
import { FOCUS, type Stop } from "./focus-probe.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type StudioPage, studioPage } from "./studio-page.ts";

const still = (mode: Design["mode"]): Design => ({
  ...DEFAULT_DESIGN,
  mode,
  background: { ...DEFAULT_DESIGN.background, animate: false },
});

describe.runIf(findChromeBinary() !== null)("studio accessibility (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    studio = studioPage(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await browser.emulateMedia({});
    await studio.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (design: Design, scheme = "light"): Promise<void> => {
    await browser.emulateMedia({
      "prefers-color-scheme": scheme,
      "prefers-reduced-motion": "reduce",
    });
    await studio.open(site.url, design);
    await browser.evaluate<void>(COLORS);
    await browser.evaluate<void>(FOCUS);
  };

  const expand = (): Promise<void> =>
    browser.evaluate(
      `document.querySelectorAll("details:not([open]) > summary").forEach((el) => el.click())`,
    );

  const tabThrough = async (backwards = false): Promise<Stop[]> => {
    const stops: Stop[] = [];
    for (;;) {
      await browser.press("Tab", { shift: backwards });
      const stop = await browser.evaluate<Stop | null>("focusProbe.stop()");
      if (stops.length > 0 && (!stop || stop.isFirst)) {
        return stops;
      }
      if (stop) {
        stops.push(stop);
      }
    }
  };

  const focused = (): Promise<string> => browser.evaluate("focusProbe.stop()?.name ?? ''");

  const pressed = (group: string): Promise<string> =>
    studio.onElement(
      `[aria-label="${group}"] :is([aria-pressed=true], [aria-selected=true])`,
      null,
      "return el.ariaLabel ?? el.textContent;",
    );

  const canUndo = (): Promise<boolean> =>
    studio.onElement('[aria-label="Undo"]', null, "return el.ariaDisabled === null;");

  test.each([
    ["avatar", "light"],
    ["avatar", "dark"],
    ["background", "light"],
    ["background", "dark"],
  ] as const)(
    "every tab stop in %s shows a whole focus ring in the %s theme",
    async (mode, scheme) => {
      await open(still(mode), scheme);
      await studio.addLogo("logo.svg");
      await expand();
      const stops = await tabThrough();
      expect(stops.filter(({ problems }) => problems.length > 0)).toEqual([]);
      expect(stops.length).toBeGreaterThan(120);
      expect(stops[0]?.name).toBe("Skip to canvas");
      expect(stops.filter(({ name }) => name === "Seed")).toHaveLength(1);
      for (const group of ["Mode", "Theme", "Pattern"]) {
        expect(stops.filter((stop) => stop.group === group)).toHaveLength(1);
      }

      await studio.openMenu("canvas[data-mode]");
      expect((await browser.evaluate<Stop>("focusProbe.stop()")).problems).toEqual([]);
      await browser.press("Escape");
      await studio.slide("Scale", 3);
      await studio.click("#controls header button", "Reset");
      expect(
        await studio.onElement<number>(
          '[role="status"] button',
          null,
          "return colors.contrast(getComputedStyle(el).outlineColor, el);",
        ),
      ).toBeGreaterThanOrEqual(3);
    },
    60_000,
  );

  test("a pressed neighbour never covers the focus ring", async () => {
    await open(still("background"));
    await studio.click("#controls button", "QHD");
    for (const [selector, text, name] of [
      ['[aria-label="Animate"]', null, "Animate"],
      ['[aria-label="Pointer"]', null, "Pointer"],
      ["#controls button", "Full HD", "Full HD1920×1080"],
    ] as const) {
      await studio.onElement(selector, text, "el.focus();");
      expect(await focused()).toBe(name);
      const clip = await browser.evaluate("focusProbe.clip()");
      const { data } = await browser.send("Page.captureScreenshot", { format: "png", clip });
      expect(
        await browser.evaluate(`focusProbe.paintedSides(${JSON.stringify(data)})`),
        name,
      ).toEqual(["top", "right", "bottom", "left"]);
    }
  }, 60_000);

  test.each([
    ["avatar", 800, 500],
    ["background", 720, 450],
    ["avatar", 320, 568],
  ] as const)(
    "the canvas column scrolls each whole focus ring into view in %s at %ix%i",
    async (mode, width, height) => {
      await studio.resize(width, height);
      await open(still(mode));
      await studio.click("main h2 button");
      for (const backwards of [false, true]) {
        const stops = await tabThrough(backwards);
        expect(stops.length).toBeGreaterThan(25);
        expect(stops.filter(({ problems }) => problems.length > 0)).toEqual([]);
      }
    },
    60_000,
  );

  test("a drawer header shows the whole focus ring of its buttons", async () => {
    await open(still("avatar"));
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
    ] as const) {
      await studio.resize(width, height);
      await studio.frames(3);
      for (const [id, names] of [
        ["patterns", ["Close"]],
        ["controls", ["Reset", "Close"]],
      ] as const) {
        await studio.onElement(`[popovertarget="${id}"]`, null, "el.focus();");
        await browser.press("Enter");
        await studio.frames(3);
        for (const name of names) {
          await browser.press("Tab");
          const { name: reached, problems } = await browser.evaluate<Stop>("focusProbe.stop()");
          expect(reached, `${id} ${width}`).toBe(name);
          expect(problems, `${id} ${name} ${width}`).toEqual([]);
        }
        await browser.press("Escape");
      }
    }
  }, 60_000);

  test("the skip link moves focus to the canvas heading and leaves the design in the address", async () => {
    await open(still("background"));
    const hash = await browser.evaluate<string>("location.hash");
    await browser.press("Tab");
    expect(await focused()).toBe("Skip to canvas");
    expect(await browser.evaluate("focusProbe.isShown()")).toBe(true);
    await browser.press("Enter");
    expect(await browser.evaluate("document.activeElement.tagName")).toBe("H1");
    expect(await focused()).toBe("Background canvas, Aurora");
    expect(await browser.evaluate("focusProbe.isShown()")).toBe(true);
    await browser.press("Tab");
    expect(await focused()).toBe("Variations");
    expect(await browser.evaluate("focusProbe.isShown('h1')")).toBe(false);
    expect(await browser.evaluate("location.hash")).toBe(hash);
  }, 60_000);

  test("Mode and Theme select with the arrow keys, Home, and End", async () => {
    await open(still("avatar"));
    for (const [group, steps] of [
      ["Mode", { ArrowRight: "Background", Home: "Avatar", End: "Background", ArrowUp: "Avatar" }],
      ["Theme", { Home: "Light", ArrowLeft: "Dark", ArrowDown: "Light", End: "Dark" }],
    ] as const) {
      await studio.onElement(`[aria-label="${group}"] [tabindex="0"]`, null, "el.focus();");
      for (const [key, name] of Object.entries(steps)) {
        await browser.press(key);
        expect(await focused(), `${group} ${key}`).toBe(name);
        expect(await pressed(group), `${group} ${key}`).toBe(name);
      }
    }
    await studio.click('[aria-label="Match system"]');
  }, 60_000);

  test("arrows only move the focus in the pattern list and Enter or Space selects", async () => {
    await open(still("avatar"));
    const design = await studio.settled();
    await studio.onElement('[role="option"][tabindex="0"]', null, "el.focus();");
    expect(await focused()).toBe("Domain warp");

    for (const [key, name] of [
      ["ArrowDown", "Cracks"],
      ["ArrowLeft", "Cells"],
      ["ArrowUp", "Noise"],
      ["Home", "Image"],
      ["ArrowUp", "Galaxy"],
      ["End", "Horizon"],
      ["ArrowRight", "Image"],
      ["ArrowRight", "Linear"],
    ] as const) {
      await browser.press(key);
      expect(await focused(), key).toBe(name);
      expect((await browser.evaluate<Stop>("focusProbe.stop()")).problems, key).toEqual([]);
    }
    expect(await studio.settled()).toEqual(design);
    expect(await canUndo()).toBe(false);

    await browser.press("Tab", { shift: true });
    await browser.press("Tab");
    expect(await focused()).toBe("Domain warp");

    for (const [move, key, name] of [
      ["ArrowLeft", "Enter", "Noise"],
      ["ArrowUp", " ", "Radial"],
    ] as const) {
      await browser.press(move);
      await browser.press(key);
      expect(await pressed("Pattern"), key).toBe(name);
      expect(await focused(), key).toBe(name);
    }
    expect(await canUndo()).toBe(true);
  }, 60_000);

  test("landmarks hold all text, headings step down one level, and only the canvas is an image", async () => {
    for (const mode of ["avatar", "background"] as const) {
      await open(still(mode));
      await expand();
      const { nodes } = await browser.send("Accessibility.getFullAXTree");
      const tree = (Array.isArray(nodes) ? nodes : [])
        .map(cdpRecord)
        .filter(({ ignored }) => ignored !== true)
        .map(({ role, name }) => ({
          role: role ? String(cdpRecord(role)["value"]) : "",
          name: name ? String(cdpRecord(name)["value"]) : "",
        }));
      const named = (...roles: string[]): string[] =>
        tree.filter(({ role }) => roles.includes(role)).map(({ role, name }) => `${role} ${name}`);
      expect(named("banner", "navigation", "main", "complementary").sort()).toEqual([
        "banner ",
        "complementary Inspector",
        "main Canvas",
        "navigation Patterns",
      ]);
      expect(named("image", "Canvas", "toolbar")).toEqual([
        mode === "avatar" ? "image warp avatar" : "image aurora background",
      ]);

      const levels = await browser.evaluate<number[]>(
        `Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6"), (el) => Number(el.tagName[1]))`,
      );
      expect(levels.filter((level) => level === 1)).toHaveLength(1);
      expect(levels.filter((level, i) => level > (levels[i - 1] ?? 0) + 1)).toEqual([]);
      expect(await browser.evaluate("document.querySelectorAll('main > h1').length")).toBe(1);
      expect(await browser.evaluate("focusProbe.looseText()")).toEqual(["Skip to canvas"]);
    }

    await studio.openMenu("canvas[data-mode]");
    expect(
      await browser.evaluate(`Array.from(document.querySelectorAll('[role="menu"] > button'))
        .filter((el) => (el.firstElementChild.textContent === "✓") !== (el.ariaChecked === "true")
          || (el.role === "menuitemcheckbox") !== (el.ariaChecked !== null))
        .map((el) => el.textContent)`),
    ).toEqual([]);
    expect(
      await studio.onElement('[role="menuitemcheckbox"]', "Dither", "return el.ariaChecked;"),
    ).toBe("true");
  }, 60_000);

  test("settings without an effect are off until the setting they depend on is on", async () => {
    const enabled = (): Promise<string[]> =>
      browser.evaluate(`Array.from(document.querySelectorAll("#controls :is(label[for], fieldset[aria-label], [role=switch])"))
        .filter((el) => !(el.control ?? el.querySelector("button") ?? el).matches(":disabled"))
        .map((el) => el.ariaLabel ?? el.textContent)`);
    const switched = async (toggle: () => Promise<void>): Promise<string[]> => {
      const before = await enabled();
      await toggle();
      const after = await enabled();
      await toggle();
      expect(await enabled()).toEqual(before);
      return before.filter((name) => !after.includes(name));
    };

    await open({
      ...DEFAULT_DESIGN,
      avatar: { ...DEFAULT_DESIGN.avatar, animate: true, ditherMotion: "flow" },
    });
    await studio.addLogo("logo.svg");
    expect(await switched(() => studio.click('[aria-label="Dither"]'))).toEqual([
      "Spread",
      "Dither motion",
      "Dither speed",
    ]);
    expect(await switched(() => studio.click('[role="switch"]', "Animate"))).toEqual([
      "Driven by",
      "Speed",
    ]);
    expect(await switched(() => studio.click('[role="switch"]', "Show logo"))).toEqual([
      "Size",
      "Tone",
      "Solid",
      "Halo",
      "X",
      "Y",
      "Keep the logo's own shading",
    ]);
  }, 60_000);

  test("a control that runs out keeps the focus and does nothing when pressed again", async () => {
    await open(still("avatar"));
    const colours = (): Promise<number> =>
      browser.evaluate(`document.querySelectorAll('input[aria-label^="Colour "]').length`);
    const exhaust = async (name: string, presses: number): Promise<void> => {
      await studio.onElement(`[aria-label="${name}"]`, null, "el.focus();");
      for (let i = 0; i < presses; i++) {
        await browser.press(i % 2 === 0 ? "Enter" : " ");
      }
      const design = await studio.settled();
      expect(await focused()).toBe(name);
      expect(
        await studio.onElement(`[aria-label="${name}"]`, null, "return el.ariaDisabled;"),
      ).toBe("true");
      await browser.press("Enter");
      await browser.press(" ");
      expect(await studio.settled()).toEqual(design);
      expect(await focused()).toBe(name);
    };

    await exhaust("Add colour", 3);
    expect(await colours()).toBe(8);
    await exhaust("Undo", 3);
    expect(await colours()).toBe(5);
    await exhaust("Redo", 3);
    expect(await colours()).toBe(8);
    await exhaust("Remove colour", 6);
    expect(await colours()).toBe(2);
  }, 60_000);

  test("loading a URL keeps the focus on the control that was used", async () => {
    await open(still("avatar"));
    await browser.evaluate<void>(`(() => {
      window.requests = 0;
      window.fetch = async () => {
        window.requests++;
        await new Promise((resolve) => { window.answer = resolve; });
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>';
        return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
      };
    })()`);
    for (const [kind, control] of [
      ["Logo URL", "Load Logo URL"],
      ["Image URL", "Image URL"],
    ] as const) {
      await browser.evaluate<void>("window.requests = 0");
      await studio.onElement("#controls label[for]", kind, "el.control.focus();");
      await browser.send("Input.insertText", { text: "https://example.com/art.svg" });
      if (control !== kind) {
        await browser.press("Tab");
      }
      await browser.press("Enter");
      await waitFor(() => browser.evaluate<boolean>("window.requests === 1"));
      expect(await focused()).toBe(control);
      await browser.press("Enter");
      await browser.evaluate<void>("answer()");
      await waitFor(() =>
        browser.evaluate<boolean>(
          `Boolean(document.querySelector('[aria-label="Remove ${kind === "Logo URL" ? "logo" : "image"}"]'))`,
        ),
      );
      await studio.wait(100);
      expect(await focused()).toBe(control);
      await browser.press("Enter");
      expect(await browser.evaluate("window.requests")).toBe(1);
    }
  }, 60_000);

  test("Tab never enters a collapsed pane or a closed drawer", async () => {
    await open(still("avatar"));
    for (const focus of [false, true]) {
      await studio.onElement(
        '[aria-label="Focus"]',
        null,
        `if ((el.ariaPressed === "true") !== ${focus}) el.click();`,
      );
      for (const [width, height] of [
        [375, 812],
        [768, 1024],
        [1024, 700],
        [1440, 900],
      ] as const) {
        await studio.resize(width, height);
        await studio.frames(3);
        await browser.evaluate<void>("document.activeElement.blur()");
        const stops = await tabThrough();
        const at = `${width}x${height} ${focus ? "in Focus" : ""}`;
        expect([...new Set(stops.map(({ region }) => region).filter(Boolean))], at).toEqual([
          ...(width >= 1101 && !focus ? ["Patterns"] : []),
          "Canvas",
          ...(width >= 900 && !focus ? ["Inspector"] : []),
        ]);
        expect(stops.filter(({ problems }) => problems.length > 0)).toEqual([]);
      }
    }
  }, 60_000);
});
