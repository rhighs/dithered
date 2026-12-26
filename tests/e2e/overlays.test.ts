import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { type StaticSpaServer, startStaticSpaServer, waitFor } from "./harness.ts";
import { type OverlayProbe, overlayProbe } from "./overlay-probe.ts";
import { WITHOUT_CLOSEDBY, withPlatform } from "./platform-lab.ts";
import { AGENT, type StudioPage, studioPage } from "./studio-page.ts";

const DRAG = `(() => {
  const files = () => {
    const data = new DataTransfer();
    const mark = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>';
    data.items.add(new File([mark], "mark.svg", { type: "image/svg+xml" }));
    return data;
  };
  window.drag = (type, x, y) => {
    const target = document.elementFromPoint(x, y);
    const event = new DragEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: files(),
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  window.paste = () =>
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: files() }),
    );
})()`;

const DROP = '[data-region="drop"]';

const TOAST = '[role="status"]';

describe.runIf(findChromeBinary() !== null)("studio overlays (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;
  let studio: StudioPage;
  let overlay: OverlayProbe;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: AGENT });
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
    await browser.evaluate<void>(DRAG);
    await waitFor(() => browser.evaluate<boolean>("Boolean(window.ask)"));
  };

  const drag = (type: string, x: number, y: number): Promise<boolean> =>
    browser.evaluate(`drag("${type}", ${x}, ${y})`);

  const isHot = (): Promise<boolean> => overlay.holds(`${DROP} [data-hot]`);

  const isTopAt = (selector: string, x: number, y: number): Promise<boolean> =>
    studio.onElement(
      selector,
      null,
      `el.style.pointerEvents = "auto";
      const isTop = el.contains(document.elementFromPoint(${x}, ${y}));
      el.style.pointerEvents = "";
      return isTop;`,
    );

  const inFocusMode = (): Promise<boolean> =>
    overlay.holds('[aria-label="Focus"][aria-pressed="true"]');

  const watchAgent = async (): Promise<void> => {
    await studio.tap("[data-agent]");
    await waitFor(() => overlay.holds("dialog:modal canvas"));
    await overlay.settled();
  };

  const agentClosed = async (): Promise<void> => {
    await waitFor(async () => !(await overlay.holds("dialog")));
    expect(await overlay.holds("[data-agent]:focus")).toBe(true);
  };

  test.each([
    { id: "patterns", width: 375, height: 812 },
    { id: "controls", width: 375, height: 812 },
    { id: "patterns", width: 800, height: 900 },
    { id: "controls", width: 800, height: 900 },
  ])(
    "a dragged file covers the $id drawer at $width and marks the logo zone only when it would drop there",
    async ({ id, width, height }) => {
      await open(width, height);
      await studio.tap(`[popovertarget="${id}"]`);
      const box = await studio.onElement<{ x: number; y: number }>(
        `#${id}`,
        null,
        "const { left, top, width, height } = el.getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 };",
      );
      await drag("dragover", box.x, box.y);
      await waitFor(() => overlay.holds(`${DROP}:popover-open`));
      expect(await isTopAt(DROP, box.x, box.y)).toBe(true);

      const zone = await studio.onElement<{ x: number; y: number }>(
        `${DROP} > :last-child`,
        null,
        "const { left, top, width, height } = el.getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 };",
      );
      for (const [at, hot] of [
        [zone, true],
        [{ x: 30, y: 30 }, false],
        [zone, true],
      ] as const) {
        await drag("dragover", at.x, at.y);
        await waitFor(async () => (await isHot()) === hot);
      }

      if (id === "controls") {
        const field = await studio.pointAt('#controls [data-drop-target="logo"]');
        await drag("dragover", 30, 30);
        await waitFor(async () => !(await isHot()));
        await drag("dragover", field.x, field.y);
        await waitFor(isHot);
        await drag("dragover", zone.x, zone.y);
      }

      await drag("drop", zone.x, zone.y);
      await waitFor(async () => (await studio.toast()) === "Logo: mark.svg");
      expect(await overlay.holds(DROP)).toBe(false);
      expect(await overlay.holds(`#${id}:popover-open ${TOAST}:popover-open`)).toBe(true);

      await drag("dragover", 30, 30);
      await waitFor(() => overlay.holds(`${DROP}:popover-open`));
      expect(await isHot()).toBe(false);
      await drag("drop", 30, 30);
      await waitFor(async () => (await studio.toast()) === "Dithering mark.svg");
    },
    60_000,
  );

  test.each([
    { name: "with closedby", sources: [] },
    { name: "without closedby", sources: [WITHOUT_CLOSEDBY] },
  ])(
    "the agent canvas is a modal dialog, $name, that keeps the studio still and gives focus back",
    async ({ sources }) => {
      await withPlatform(browser, sources, async () => {
        await open(1440, 900);
        expect(await browser.evaluate(`"closedBy" in HTMLDialogElement.prototype`)).toBe(
          sources.length === 0,
        );
        await studio.click('[aria-label="Focus"]');
        await waitFor(inFocusMode);
        const design = await studio.settled();

        await watchAgent();
        const { nodes } = await browser.send("Accessibility.getFullAXTree");
        const tree = JSON.stringify(nodes);
        expect(tree).toContain("Agent canvas, read-only");
        expect(await overlay.holds("dialog button:focus")).toBe(true);
        expect(await overlay.focused()).toBe("Close");

        for (const key of ["r", "1", "2", "f"]) {
          await browser.press(key);
        }
        expect(await drag("dragover", 700, 400)).toBe(true);
        expect(await overlay.holds(DROP)).toBe(false);
        expect(await drag("drop", 700, 400)).toBe(true);
        await browser.evaluate<void>("paste()");
        expect(await studio.settled()).toEqual(design);
        expect(await inFocusMode()).toBe(true);
        expect(await studio.toast()).toBeNull();
        expect(await overlay.holds('[aria-label="Remove image"], [aria-label="Remove logo"]')).toBe(
          false,
        );

        await studio.rightClick(700, 400);
        await studio.wait(100);
        expect(await overlay.menus()).toBe(0);
        await studio.tap("dialog canvas");
        await studio.wait(100);
        expect(await overlay.holds("dialog:modal")).toBe(true);

        await browser.press("Escape");
        await agentClosed();
        expect(await inFocusMode()).toBe(true);

        await watchAgent();
        await studio.tap("dialog button");
        await agentClosed();

        await watchAgent();
        await studio.tap({ x: 3, y: 450 });
        await agentClosed();
        expect(await studio.settled()).toEqual(design);
      });
    },
    60_000,
  );

  test("the agent canvas fits a phone, wraps its caption, and keeps Close on screen", async () => {
    await open(375, 812);
    await browser.evaluate<void>(
      `ask({ notice: "a note that is long enough to need more than one line under the canvas", level: "ok" })`,
    );
    await watchAgent();
    const fitted = await browser.evaluate<{
      margin: number;
      lines: number;
      inside: boolean[];
      zoomed: boolean;
    }>(`(() => {
      const canvas = overlay.box(document.querySelector("dialog canvas"));
      const text = document.querySelector("dialog [aria-live]");
      return {
        margin: Math.round(canvas.left),
        lines: Math.round(text.offsetHeight / Number.parseFloat(getComputedStyle(text).lineHeight)),
        inside: ["dialog canvas", "dialog [aria-live]", "dialog button"].map((selector) =>
          overlay.inside(overlay.box(document.querySelector(selector)))),
        zoomed: document.querySelector("dialog").scrollHeight > document.querySelector("dialog").clientHeight,
      };
    })()`);
    expect(fitted).toEqual({
      margin: 12,
      lines: expect.any(Number),
      inside: [true, true, true],
      zoomed: false,
    });
    expect(fitted.lines).toBeGreaterThanOrEqual(2);
    await studio.tap("dialog button");
    await agentClosed();
  }, 60_000);

  test("a toast raised before or during the agent canvas shows above it and lets presses through", async () => {
    await open(1440, 900);
    await browser.evaluate<void>(
      "navigator.clipboard.writeText = () => new Promise((resolve) => { window.copied = resolve; })",
    );
    for (const isDuring of [false, true]) {
      await studio.click('[aria-label="Copy share link"]');
      if (!isDuring) {
        await browser.evaluate<void>("copied()");
        await waitFor(async () => (await studio.toast()) === "Link copied");
      }
      await watchAgent();
      if (isDuring) {
        await waitFor(async () => (await studio.toast()) === null);
        await browser.evaluate<void>("copied()");
      }
      await waitFor(() => overlay.holds(`dialog ${TOAST}:popover-open`));
      const text = await studio.pointAt(`${TOAST} > span`);
      expect(await isTopAt(TOAST, text.x, text.y)).toBe(true);
      expect(
        await browser.evaluate(
          `document.elementFromPoint(${text.x}, ${text.y}).closest("${TOAST.replaceAll('"', "'")}")`,
        ),
      ).toBeNull();
      await browser.press("Escape");
      await agentClosed();
    }
  }, 60_000);

  test("no layer sets a z-index and only the toolbar and the activity feed keep one", async () => {
    await open(375, 812);
    await browser.evaluate<void>(`ask({ notice: "hello", level: "ok" })`);
    await waitFor(() => overlay.holds('[aria-label="Agent activity"]'));
    await studio.click("#controls header button", "Reset");
    await studio.tap('[popovertarget="controls"]');
    await studio.openMenu("#controls header");
    await drag("dragover", 30, 30);
    await waitFor(() => overlay.holds(DROP));
    const raised = await browser.evaluate<string[]>(`Array.from(document.querySelectorAll("*"))
      .filter((el) => getComputedStyle(el).zIndex !== "auto")
      .map((el) => el.dataset.region ?? el.getAttribute("aria-label") ?? el.outerHTML.slice(0, 80))`);
    expect(raised.sort()).toEqual(["Agent activity", "toolbar"]);
    expect(
      await browser.evaluate(
        `Array.from(document.querySelectorAll("${DROP.replaceAll('"', "'")}, [role=menu], #controls"), (el) => el.matches(":popover-open"))`,
      ),
    ).toEqual([true, true, true]);
  }, 60_000);
});
