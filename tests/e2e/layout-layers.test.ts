import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type LayoutProbe, layoutProbe } from "./layout-probe.ts";
import { AGENT, type StudioPage, studioPage } from "./studio-page.ts";

const MOVES = ["translate", "scale", "rotate", "transform"];

const SIZES = ["width", "height", "inset", "top", "right", "bottom", "left", "margin", "padding"];

const MOTION = `(() => {
  const split = (list) => list.split(/,(?![^(]*\\))/).map((part) => part.trim());
  const parts = [null, "::before", "::after", "::backdrop", "::-webkit-slider-thumb"];
  window.motion = {
    transitions: () =>
      Array.from(document.querySelectorAll("*")).flatMap((el) => parts.flatMap((part) => {
        const style = getComputedStyle(el, part);
        const durations = split(style.transitionDuration);
        const easings = split(style.transitionTimingFunction);
        return split(style.transitionProperty).map((property, i) => ({
          property,
          runs: Number.parseFloat(durations[i % durations.length]) > 0,
          linear: easings[i % easings.length].startsWith("linear("),
        }));
      })).filter(({ runs }) => runs),
    keyframes: () =>
      Array.from(document.styleSheets).flatMap(function rules(at) {
        return at instanceof CSSKeyframesRule
          ? [[at.name, [...new Set(Array.from(at.cssRules).flatMap(({ style }) => Array.from(style)))].join()]]
          : Array.from(at.cssRules ?? []).flatMap(rules);
      }),
    entrance: (selector) =>
      (document.querySelector(selector)?.getAnimations() ?? []).flatMap(({ effect }) =>
        effect.getKeyframes().flatMap(({ offset, computedOffset, easing, composite, ...values }) =>
          Object.entries(values).map(([name, value]) => name + " " + value + " " + easing.split("(")[0]))),
  };
})()`;

const LAYERS = `(() => {
  const middle = (box) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const at = ([x, y]) => document.elementFromPoint(x, y);
  window.layers = {
    covers: (selector) => {
      const el = document.querySelector(selector);
      return el.contains(at(middle(el.getBoundingClientRect())));
    },
    coversWhenSolid: (selector) => {
      const el = document.querySelector(selector);
      el.style.pointerEvents = "auto";
      const covers = window.layers.covers(selector);
      el.style.pointerEvents = "";
      return covers;
    },
    meet: (a, b) => {
      const [one, two] = [a, b].map((selector) => document.querySelector(selector).getBoundingClientRect());
      return one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom;
    },
  };
})()`;

type Transition = { property: string; linear: boolean };

describe.runIf(findChromeBinary() !== null)("studio layers (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let probe: LayoutProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: AGENT });
    studio = studioPage(browser);
    probe = layoutProbe(browser);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(async () => {
    await studio.touch(false);
    await browser.emulateMedia({});
    await studio.resize(1440, 900);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const open = async (width: number, height: number, motion = "reduce"): Promise<void> => {
    await browser.emulateMedia({ "prefers-reduced-motion": motion });
    await studio.resize(width, height);
    await studio.open(site.url, DEFAULT_DESIGN);
    await probe.install();
    await browser.evaluate<void>(MOTION);
    await browser.evaluate<void>(LAYERS);
    await waitFor(() => browser.evaluate<boolean>("Boolean(window.ask)"));
  };

  const work = (id: number, note: string): Promise<void> =>
    browser.evaluate<void>(`work(${id}, ${JSON.stringify(note)})`);

  const drawers = (): Promise<string[]> =>
    browser.evaluate(
      `Array.from(document.querySelectorAll(":is(nav, aside):popover-open"), ({ id }) => id)`,
    );

  const focused = (): Promise<string | null> =>
    browser.evaluate(`document.activeElement.getAttribute("popovertarget")`);

  const layers = (name: string, ...selectors: readonly string[]): Promise<boolean> =>
    browser.evaluate(`layers.${name}(...${JSON.stringify(selectors)})`);

  const inFocusMode = (): Promise<boolean> =>
    studio.onElement(
      '[aria-label="Focus"]',
      null,
      `return el.getAttribute("aria-pressed") === "true";`,
    );

  const entrance = (selector: string): Promise<string[]> =>
    browser.evaluate(`motion.entrance(${JSON.stringify(selector)})`);

  test.each([
    { id: "controls", width: 375, height: 812, over: ["header button", "Randomize"] },
    { id: "controls", width: 899, height: 900, over: ["header button", "Randomize"] },
    { id: "patterns", width: 375, height: 812, over: ["[aria-label=Mode] button", "Background"] },
    { id: "patterns", width: 1100, height: 800, over: ["#controls header button", "Reset"] },
  ] as const)(
    "the $id button opens its drawer at $width and Close, Escape, and a press on the backdrop only close it",
    async ({ id, width, height, over: [selector, text] }) => {
      await open(width, height);
      await studio.slide("Scale", 3);
      const design = await studio.settled();
      const trigger = `[popovertarget="${id}"]`;
      expect(await drawers()).toEqual([]);

      for (const close of [
        () => studio.tap(`#${id} [aria-label="Close"]`),
        () => browser.press("Escape"),
      ]) {
        await studio.tap(trigger);
        expect(await drawers()).toEqual([id]);
        expect(await layers("covers", `#${id}`)).toBe(true);
        await close();
        expect(await drawers()).toEqual([]);
        expect(await focused()).toBe(id);
      }

      await studio.tap(trigger);
      await studio.tap(
        await studio.onElement<{ x: number; y: number }>(
          selector,
          text,
          "const { right, top, height } = el.getBoundingClientRect(); return { x: right - 6, y: top + height / 2 };",
        ),
      );
      expect(await drawers()).toEqual([]);
      expect(await studio.settled()).toEqual(design);
    },
    60_000,
  );

  test("the patterns drawer paints every thumbnail and closes when a pattern is chosen", async () => {
    await open(1024, 700);
    await studio.tap('[popovertarget="patterns"]');
    const painted = await browser.evaluate<boolean[]>(`(async () => {
      const thumbs = Array.from(document.querySelectorAll("#patterns canvas"));
      for (const thumb of thumbs) {
        thumb.scrollIntoView({ block: "nearest" });
        for (let i = 0; thumb.width === 300 && i < 60; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
      }
      return thumbs.map((thumb) => thumb.width !== 300);
    })()`);
    expect(painted).toEqual(Array.from({ length: 24 }, () => true));

    await studio.tap('[data-pattern="rings"]');
    expect(await drawers()).toEqual([]);
    expect(await focused()).toBe("patterns");
    expect((await studio.settled()).avatar.pattern).toBe("rings");

    await studio.tap('[popovertarget="patterns"]');
    await studio.resize(1101, 700);
    await waitFor(async () => (await drawers()).length === 0);
    expect((await probe.box("#patterns")).left).toBe(0);
  }, 60_000);

  test("Focus is entered and left by touch, keeps its button on screen, and outlives a drawer", async () => {
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
    ] as const) {
      await open(width, height);
      await studio.touch(true);
      const touch = async (): Promise<void> => {
        const { top, bottom, right } = await probe.box('[aria-label="Focus"]');
        expect(Math.min(top, height - bottom, width - right)).toBeGreaterThanOrEqual(0);
        const { x, y } = await studio.pointAt('[aria-label="Focus"]');
        await browser.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      };
      const extras = (): Promise<boolean[]> =>
        browser.evaluate(
          `['[data-region="output"]', "main [aria-expanded]"].map((selector) => document.querySelector(selector).checkVisibility())`,
        );

      expect(await extras()).toEqual([true, true]);
      await touch();
      await waitFor(inFocusMode);
      expect(await extras()).toEqual([false, false]);

      await studio.tap('[popovertarget="controls"]');
      expect(await drawers()).toEqual(["controls"]);
      await browser.press("Escape");
      expect(await drawers()).toEqual([]);
      expect(await inFocusMode()).toBe(true);
      await touch();
      await waitFor(async () => !(await inFocusMode()));
    }
  }, 60_000);

  test("Focus gives the stage the full width at once and slides out inert panes", async () => {
    await open(1440, 900, "no-preference");
    const panes = (): Promise<{ inert: boolean; hidden: boolean }[]> =>
      browser.evaluate(`Array.from(document.querySelectorAll("#patterns, #controls"), (el) => ({
        inert: el.inert, hidden: getComputedStyle(el).visibility === "hidden",
      }))`);
    const settled = (): Promise<void> =>
      browser.evaluate(
        "Promise.all(document.getAnimations().map(({ finished }) => finished)).then(() => {})",
      );
    await settled();

    await browser.send("Animation.setPlaybackRate", { playbackRate: 0.1 });
    await studio.click('[aria-label="Focus"]');
    await studio.frames(2);
    expect((await probe.box("main")).width).toBe(1440);
    expect(await panes()).toEqual(Array(2).fill({ inert: true, hidden: false }));
    expect((await probe.box("#patterns")).width).toBe(252);
    await browser.send("Animation.setPlaybackRate", { playbackRate: 1 });
    await settled();
    expect(await panes()).toEqual(Array(2).fill({ inert: true, hidden: true }));
    expect((await probe.box("#patterns")).right).toBe(0);
    expect((await probe.box("#controls")).left).toBe(1440);

    await browser.press("Escape");
    await studio.frames(2);
    expect((await probe.box("main")).width).toBe(872);
    await settled();
    expect(await panes()).toEqual(Array(2).fill({ inert: false, hidden: false }));
    expect((await probe.box("#patterns")).left).toBe(0);
  }, 60_000);

  test("a toast clears the export bar, lets clicks through, and shows with the menu above a drawer", async () => {
    await open(1440, 900);
    const toast = '[role="status"]';
    await studio.slide("Scale", 3);
    await studio.click("#controls header button", "Reset");
    expect(await layers("meet", toast, '[data-region="export"]')).toBe(false);
    expect(await layers("meet", toast, '[data-region="toolbar"]')).toBe(false);
    expect(await layers("covers", `${toast} > span`)).toBe(false);
    expect(await layers("coversWhenSolid", toast)).toBe(true);
    await studio.tap(`${toast} button`);
    expect((await studio.settled()).avatar.scale).toBe(3);

    await studio.resize(375, 812);
    await studio.tap('[popovertarget="patterns"]');
    await studio.openMenu("#patterns header");
    expect(await layers("covers", '[role="menu"]')).toBe(true);
    await studio.click('[role="menuitem"]', "Copy link");
    await waitFor(async () => (await studio.toast()) !== null);
    expect(await layers("meet", toast, "#patterns")).toBe(true);
    expect(await layers("coversWhenSolid", toast)).toBe(true);
  }, 60_000);

  test("the activity feed scrolls and stays below the toolbar and its tooltips", async () => {
    await open(1024, 500);
    for (let id = 1; id <= 6; id++) {
      await work(
        id,
        "a note that is long enough to need more than one line in the feed ".repeat(2),
      );
    }
    const feed = '[aria-label="Agent activity"]';
    await waitFor(async () => {
      const { scroll, client } = await browser.evaluate<{ scroll: number; client: number }>(
        `(({ scrollHeight, clientHeight }) => ({ scroll: scrollHeight, client: clientHeight }))(document.querySelector('${feed}'))`,
      );
      return scroll > client;
    });

    const scrolled = (): Promise<number> => studio.onElement(feed, null, "return el.scrollTop;");
    expect(await scrolled()).toBe(0);
    await browser.send("Input.dispatchMouseEvent", {
      ...(await studio.pointAt(feed)),
      type: "mouseWheel",
      deltaX: 0,
      deltaY: 60,
    });
    await waitFor(async () => (await scrolled()) > 0);

    const randomize = 'header [data-tip^="Randomize"]';
    await browser.hoverAt(randomize);
    await waitFor(() =>
      browser.evaluate<boolean>(`Boolean(document.querySelector("[role=tooltip]:popover-open"))`),
    );
    const hit = await browser.evaluate<string>(`(() => {
      const feed = document.querySelector('${feed}');
      feed.style.cssText = "top: -40px; left: 0; width: 100%";
      document.querySelector("[role=tooltip]").style.pointerEvents = "auto";
      const box = document.querySelector('${randomize}').getBoundingClientRect();
      const under = document.querySelector('[data-region="toolbar"]').getBoundingClientRect().bottom - 2;
      return [box.bottom + 12, under].map((y) =>
        document.elementFromPoint(box.left + box.width / 2, y).closest("[role=tooltip], [data-region=toolbar]")).map((el) =>
        el?.dataset.region ?? el?.role ?? "feed").join();
    })()`);
    expect(hit).toBe("tooltip,toolbar");
  }, 60_000);

  test("entrances only fade or rise and every easing suits what it moves", async () => {
    await open(1440, 900, "no-preference");
    await work(1, "preview");
    await waitFor(async () => (await entrance('[aria-label="Agent activity"]')).length > 0);
    const rise = [
      "opacity 0 cubic-bezier",
      "opacity 1 cubic-bezier",
      "translate 0px 8px linear",
      "translate none linear",
    ];
    expect((await entrance('[aria-label="Agent activity"]')).sort()).toEqual(rise);

    await studio.slide("Scale", 3);
    await studio.click("#controls header button", "Reset");
    expect((await entrance('[role="status"]')).sort()).toEqual(rise);

    await studio.click("[data-agent]");
    const fade = ["opacity 0 cubic-bezier", "opacity 1 cubic-bezier"];
    expect((await entrance("dialog")).sort()).toEqual(fade);
    await browser.press("Escape");
    await waitFor(() => browser.evaluate<boolean>(`document.querySelector("dialog") === null`));

    await browser.evaluate<void>(`window.dispatchEvent(new DragEvent("dragover", {
      dataTransfer: (() => {
        const files = new DataTransfer();
        files.items.add(new File(["x"], "x.png", { type: "image/png" }));
        return files;
      })(),
    }))`);
    await waitFor(async () => (await entrance('[data-region="drop"]')).length > 0);
    expect((await entrance('[data-region="drop"]')).sort()).toEqual(fade);

    const keyframes = await browser.evaluate<[string, string][]>("motion.keyframes()");
    expect(Object.fromEntries(keyframes)).toEqual({
      fade: "opacity",
      rise: "translate",
      zoom: "scale",
      pulse: "opacity",
      working: "outline-color",
    });

    for (const width of [1440, 800]) {
      await studio.resize(width, 900);
      await studio.frames(2);
      const transitions = await browser.evaluate<Transition[]>("motion.transitions()");
      const properties = new Set(transitions.map(({ property }) => property));
      expect(
        [...properties].filter(
          (name) => /^(all|grid)/.test(name) || SIZES.some((size) => name.includes(size)),
        ),
      ).toEqual([]);
      expect(properties.has("translate")).toBe(true);
      const eased = transitions.filter(({ linear }) => linear).map(({ property }) => property);
      expect(eased.length).toBeGreaterThan(0);
      expect(eased.filter((name) => name === "opacity" || name.includes("color"))).toEqual([]);
    }
  }, 60_000);

  test("reduced motion shows each final state at once", async () => {
    await open(800, 900);
    expect(
      (await browser.evaluate<Transition[]>("motion.transitions()"))
        .map(({ property }) => property)
        .filter((property) => MOVES.includes(property)),
    ).toEqual([]);

    await browser.evaluate<void>(`document.querySelector('[popovertarget="controls"]').click()`);
    expect((await probe.box("#controls")).right).toBe(800);
    expect(await entrance("#controls")).toEqual([]);
    await studio.slide("Scale", 3);
    await studio.click("#controls header button", "Reset");
    expect(await entrance('[role="status"]')).not.toContain("translate 0px 8px linear");
    expect(await studio.toast()).toBe("Design resetUndo");
    await studio.click('#controls [aria-label="Close"]');
    expect(await drawers()).toEqual([]);

    await studio.resize(1440, 900);
    await studio.click('[aria-label="Focus"]');
    expect((await probe.box("#patterns")).right).toBe(0);
    expect((await probe.box("main")).width).toBe(1440);
  }, 60_000);

  test("Pause and Animate change the label and the other toggles keep theirs", async () => {
    await open(1440, 900);
    const toggles = (): Promise<string[]> =>
      browser.evaluate(
        `Array.from(document.querySelectorAll('[aria-label="Quick toggles"] button'), (el) => el.ariaLabel + " " + el.getAttribute("aria-pressed"))`,
      );
    expect(await toggles()).toEqual([
      "Animate null",
      "Pointer false",
      "Dither true",
      "Invert false",
      "Focus false",
    ]);

    await studio.onElement<void>('[aria-label="Animate"]', null, "el.focus();");
    await browser.press(" ");
    expect((await studio.settled()).avatar.animate).toBe(true);
    expect((await toggles())[0]).toBe("Pause null");
    await browser.press("Enter");
    expect((await studio.settled()).avatar.animate).toBe(false);

    for (const name of ["Pointer", "Dither", "Invert"]) {
      await studio.click(`[aria-label="Quick toggles"] [aria-label="${name}"]`);
    }
    expect(await toggles()).toEqual([
      "Animate null",
      "Pointer true",
      "Dither false",
      "Invert true",
      "Focus false",
    ]);
  }, 60_000);
});
