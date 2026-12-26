import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import {
  carriedParams,
  DEFAULT_DESIGN,
  type Design,
  decode,
  encode,
  IMAGE_NEUTRAL,
} from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import {
  makeTempDir,
  removeTempDirs,
  type StaticSpaServer,
  spawnServeProcess,
  startStaticSpaServer,
  waitFor,
} from "./harness.ts";

const LOGO = { logo: true, logoSize: 0.8, logoTone: 0.2, logoMix: 0.7, logoHalo: 0.1, logoX: 0.4 };

const BACKGROUND_WITH_LOGO: Design = {
  ...DEFAULT_DESIGN,
  mode: "background",
  background: { ...DEFAULT_DESIGN.background, ...LOGO, contrast: 2 },
};

const IMAGE_WITH_LOGO: Design = {
  ...DEFAULT_DESIGN,
  avatar: { ...DEFAULT_DESIGN.avatar, ...LOGO, pattern: "image", fit: "contain", contrast: 2 },
};

describe.runIf(findChromeBinary() !== null)("studio editing (headless Chromium)", () => {
  let site: StaticSpaServer;
  let browser: CdpBrowserSession;

  beforeAll(async () => {
    site = await startStaticSpaServer();
    browser = await openCdpBrowser({ width: 1440, height: 900 });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
  });

  afterEach(() => {
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  const settled = async (): Promise<Design> => {
    const stored = await browser.evaluate<string>(
      `new Promise((resolve) => setTimeout(() => resolve(localStorage.getItem("dither.design") ?? ""), 300))`,
    );
    return defined(decode(stored), "stored design");
  };

  const openStudio = async (design: Design = DEFAULT_DESIGN): Promise<void> => {
    await browser.navigate("about:blank");
    await browser.send("Storage.clearDataForOrigin", { origin: site.url, storageTypes: "all" });
    await browser.navigate(`${site.url}/#${encode(design)}`);
    await waitFor(() =>
      browser.evaluate<boolean>(`localStorage.getItem("dither.design") !== null`),
    );
    expect(await settled()).toEqual(design);
  };

  const onElement = async <T>(selector: string, text: string | null, body: string): Promise<T> =>
    await browser.evaluate<T>(`(() => {
      const matches = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
      const text = ${JSON.stringify(text)};
      const el = text === null ? matches[0] : matches.find((entry) => entry.textContent.includes(text));
      if (!el) throw new Error("No element for " + ${JSON.stringify(`${selector} ${text ?? ""}`)});
      ${body}
    })()`);

  const click = (selector: string, text: string | null = null): Promise<void> =>
    onElement<void>(selector, text, "el.click();");

  const focus = (selector: string, text: string | null = null): Promise<void> =>
    onElement<void>(selector, text, "el.focus();");

  const focusField = (label: string): Promise<void> =>
    onElement<void>("details label[for]", label, "el.control.focus();");

  const history = (): Promise<{ undo: boolean; redo: boolean }> =>
    browser.evaluate(`({
      undo: !document.querySelector('button[aria-label="Undo"]').ariaDisabled,
      redo: !document.querySelector('button[aria-label="Redo"]').ariaDisabled,
    })`);

  const undo = (times = 1): Promise<void> => browser.press("z", { ctrl: true, times });

  const redo = (times = 1): Promise<void> => browser.press("Z", { ctrl: true, shift: true, times });

  const toastText = (): Promise<string | null> =>
    browser.evaluate(`document.querySelector('[role="status"]')?.textContent ?? null`);

  const openMenu = async (selector: string): Promise<void> => {
    await onElement<void>(
      selector,
      null,
      `const { x, y } = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent("contextmenu", {
        bubbles: true, cancelable: true, clientX: x + 5, clientY: y + 5,
      }));`,
    );
    await waitFor(() =>
      browser.evaluate<boolean>(`Boolean(document.activeElement?.matches('[role^="menuitem"]'))`),
    );
  };

  test("held undo and redo keys walk every edit back and forward", async () => {
    await openStudio();

    for (const key of ["r", "d", "i", "ArrowRight", "p"]) {
      await browser.press(key);
    }
    const edited = await settled();
    expect(edited).not.toEqual(DEFAULT_DESIGN);

    await undo(4);
    expect(await history()).toEqual({ undo: true, redo: true });
    await undo();
    expect(await history()).toEqual({ undo: false, redo: true });
    expect(await settled()).toEqual(DEFAULT_DESIGN);

    await redo(4);
    expect(await history()).toEqual({ undo: true, redo: true });
    await redo();
    expect(await history()).toEqual({ undo: true, redo: false });
    expect(await settled()).toEqual(edited);
  }, 60_000);

  test("undo steps follow the edited parameter and active options add none", async () => {
    await openStudio();
    const undoDisabled = await onElement<(string | null)[]>(
      '[data-region="toolbar"] input[type="number"]',
      null,
      `return ["43", "42"].map((value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return document.querySelector('button[aria-label="Undo"]').ariaDisabled;
      });`,
    );
    expect(undoDisabled).toEqual([null, "true"]);
    expect(await settled()).toEqual(DEFAULT_DESIGN);
    expect(await history()).toEqual({ undo: false, redo: false });

    await browser.press("]", { times: 3 });
    await browser.press("i");
    expect((await settled()).avatar).toMatchObject({ seed: 45, invert: true });

    await undo();
    expect((await settled()).avatar).toMatchObject({ seed: 45, invert: false });
    await undo();
    expect(await settled()).toEqual(DEFAULT_DESIGN);
    expect(await history()).toEqual({ undo: false, redo: true });

    await click('[data-pattern][aria-selected="true"]');
    await click('fieldset[aria-label="Mode"] button[aria-pressed="true"]');
    expect(await history()).toEqual({ undo: false, redo: true });

    await click('fieldset[aria-label="Mode"] button', "Background");
    await click("details button", "Full HD");
    expect(await history()).toEqual({ undo: false, redo: true });

    await click("details button", "iPhone");
    expect((await settled()).format).toEqual({ id: "iphone", width: 1179, height: 2556 });
    await undo();
    expect((await settled()).format).toEqual(DEFAULT_DESIGN.format);
    await redo();
    expect((await settled()).format.id).toBe("iphone");
  }, 60_000);

  test("custom sizes commit on Enter or blur and are discarded on Escape or an empty value", async () => {
    const background: Design = { ...DEFAULT_DESIGN, mode: "background" };
    await openStudio(background);

    const width = 'input[aria-label="Width"]';
    const edit = async (keys: readonly string[]): Promise<void> => {
      await onElement<void>(width, null, "el.focus(); el.select();");
      for (const key of ["Backspace", ...keys]) {
        await browser.press(key);
      }
    };
    const shown = (): Promise<string> => onElement<string>(width, null, "return el.value;");

    await edit(["5", "0", "0"]);
    expect(await shown()).toBe("500");
    expect(await settled()).toEqual(background);
    expect(await history()).toEqual({ undo: false, redo: false });

    await browser.press("Enter");
    expect((await settled()).format).toEqual({ id: "custom", width: 500, height: 1080 });
    await click('button[aria-label="Undo"]');
    expect(await settled()).toEqual(background);
    expect(await history()).toEqual({ undo: false, redo: true });

    await edit([]);
    await focus('input[aria-label="Height"]');
    expect(await shown()).toBe("1920");
    await edit(["7", "Escape"]);
    expect(await shown()).toBe("1920");
    await focus('input[aria-label="Height"]');
    expect(await settled()).toEqual(background);
    expect(await history()).toEqual({ undo: false, redo: true });

    await edit(["5"]);
    await focus('input[aria-label="Height"]');
    expect(await shown()).toBe("16");
    expect((await settled()).format).toEqual({ id: "custom", width: 16, height: 1080 });
  }, 60_000);

  test("shortcuts share the keyboard with the focused control", async () => {
    await openStudio();

    for (const label of ["Scale", "Dither"]) {
      const before = await settled();
      await focusField(label);
      await browser.press("r");
      expect(await settled(), label).not.toEqual(before);
      await undo();
      expect(await settled(), label).toEqual(before);
      await browser.press("ArrowRight");
      expect((await settled()).avatar.pattern, label).toBe("warp");
    }

    await focusField("Scale");
    expect((await settled()).avatar.scale).toBeGreaterThan(DEFAULT_DESIGN.avatar.scale);
    await browser.press(" ");
    expect((await settled()).avatar.animate).toBe(true);

    await focus('button[role="switch"]', "Invert");
    await browser.press(" ");
    expect((await settled()).avatar).toMatchObject({ invert: true, animate: true });

    await focus('fieldset[aria-label="Cell style"] button[aria-pressed="true"]');
    await browser.press("ArrowRight");
    expect((await settled()).avatar).toMatchObject({ cellStyle: "round", pattern: "warp" });

    const before = await settled();
    await browser.press("R");
    expect(await settled()).not.toEqual(before);
  }, 60_000);

  test("an open menu keeps every shortcut from firing", async () => {
    await openStudio();
    await browser.press("i");
    const before = await settled();

    await openMenu("canvas[data-mode]");
    for (const key of ["r", "d", "2", "]"]) {
      await browser.press(key);
    }
    await undo();
    expect(await settled()).toEqual(before);

    await browser.press("Escape");
    await undo();
    expect(await settled()).toEqual(DEFAULT_DESIGN);
  }, 60_000);

  test("undo labels follow the platform", async () => {
    const userAgent = await browser.evaluate<string>("navigator.userAgent");
    const labels = async (platform: string): Promise<unknown> => {
      await browser.send("Emulation.setUserAgentOverride", { userAgent, platform });
      await openStudio();
      await openMenu("canvas[data-mode]");
      return await browser.evaluate(`({
        toolbar: ["Undo", "Redo"].map((name) => document.querySelector('button[aria-label="' + name + '"]').dataset.tip),
        legend: Array.from(document.querySelectorAll("kbd")).slice(-2).map((key) => key.textContent),
        menu: Array.from(document.querySelectorAll('[role="menuitem"]'))
          .filter((item) => /^(Undo|Redo)$/.test(item.children[1].textContent))
          .map((item) => item.children[2].textContent),
      })`);
    };

    for (const [platform, keys] of [
      ["MacIntel", ["⌘Z", "⇧⌘Z"]],
      ["Win32", ["Ctrl+Z", "Ctrl+Shift+Z"]],
    ] as const) {
      expect(await labels(platform)).toEqual({
        toolbar: [`Undo (${keys[0]})`, `Redo (${keys[1]})`],
        legend: keys,
        menu: keys,
      });
    }
  }, 60_000);

  test("a share hash set in an open tab loads as one undo step", async () => {
    await openStudio();
    const shared: Design = {
      ...DEFAULT_DESIGN,
      mode: "background",
      background: { ...DEFAULT_DESIGN.background, pattern: "rings", seed: 7 },
    };

    await browser.evaluate<void>(`location.hash = "not-a-design"`);
    expect(await settled()).toEqual(DEFAULT_DESIGN);
    expect(await history()).toEqual({ undo: false, redo: false });

    await browser.evaluate<void>(`location.hash = ${JSON.stringify(encode(shared))}`);
    expect(await settled()).toEqual(shared);

    await browser.press("]");
    expect((await settled()).background).toEqual({ ...shared.background, seed: 8 });
    await undo(2);
    expect(await settled()).toEqual(DEFAULT_DESIGN);
    expect(await history()).toEqual({ undo: false, redo: true });
  }, 60_000);

  test("removing a colour keeps the palette shift and every slider inside its range", async () => {
    await openStudio({
      ...DEFAULT_DESIGN,
      avatar: { ...DEFAULT_DESIGN.avatar, shift: 4, scale: 12, cells: 4 },
    });
    await click('button[aria-label="Remove colour"]');
    const { palette, shift } = (await settled()).avatar;
    expect(palette).toHaveLength(4);
    expect(shift).toBe(0);

    const percents = await browser.evaluate<number[]>(
      `Array.from(document.querySelectorAll('input[type="range"]')).map((el) => Number.parseFloat(el.style.getPropertyValue("--pct")))`,
    );
    expect(percents).toContain(100);
    expect(percents.every((pct) => pct >= 0 && pct <= 100)).toBe(true);
  }, 60_000);

  test("variations and reset keep the logo, and reset can be undone from its toast", async () => {
    await openStudio(BACKGROUND_WITH_LOGO);
    await click("[data-variation]");
    const { background } = await settled();
    expect(background).toMatchObject(LOGO);
    expect(background.contrast).not.toBe(2);

    await openStudio(IMAGE_WITH_LOGO);
    await click("[data-variation]");
    expect((await settled()).avatar).toMatchObject({ ...LOGO, fit: "contain" });
    await undo();

    await click("#controls header button", "Reset");
    expect(await toastText()).toBe("Design resetUndo");
    expect(
      await browser.evaluate<number>(`(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        return rect('[data-region="output"]').top - rect('[role="status"]').bottom;
      })()`),
    ).toBeGreaterThan(0);
    expect((await settled()).avatar).toEqual({
      ...DEFAULT_DESIGN.avatar,
      ...IMAGE_NEUTRAL,
      ...carriedParams(IMAGE_WITH_LOGO.avatar),
    });

    await click('[role="status"] button', "Undo");
    expect(await settled()).toEqual(IMAGE_WITH_LOGO);
    expect(await toastText()).toBeNull();

    await click("#controls header button", "Reset");
    await browser.press("i");
    expect(await toastText()).toBeNull();
  }, 60_000);

  test("Image waits for a picture before the pattern changes", async () => {
    const checker: Design = {
      ...DEFAULT_DESIGN,
      avatar: { ...DEFAULT_DESIGN.avatar, pattern: "checker" },
    };
    await openStudio(checker);
    await browser.evaluate<void>(`(() => {
      window.pickerOpened = 0;
      const click = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () {
        if (this.type === "file") window.pickerOpened++;
        else click.call(this);
      };
    })()`);

    await click('[data-pattern="image"]');
    await onElement<void>(
      "details label[for]",
      "Pattern",
      `el.control.value = "image"; el.control.dispatchEvent(new Event("change", { bubbles: true }));`,
    );
    expect(
      await onElement<string>("details label[for]", "Pattern", "return el.control.value;"),
    ).toBe("checker");
    await openMenu('[data-pattern="image"]');
    expect(
      await onElement<string>(
        '[role="menuitem"]',
        "Randomize with Image",
        `return el.getAttribute("aria-disabled");`,
      ),
    ).toBe("true");
    await click('[role="menuitemcheckbox"]', "Use Image");
    expect(await browser.evaluate<number>("window.pickerOpened")).toBe(3);
    expect(await settled()).toEqual(checker);
    expect(await history()).toEqual({ undo: false, redo: false });

    await browser.press("ArrowRight");
    expect((await settled()).avatar.pattern).toBe("folds");
    await browser.press("ArrowLeft");
    expect((await settled()).avatar.pattern).toBe("checker");

    const sections = await browser.evaluate<string[]>(
      `Array.from(document.querySelectorAll("details h3")).map((el) => el.textContent)`,
    );
    expect(sections).toEqual(expect.arrayContaining(["Image", "Interaction"]));
    await onElement<void>("details label", "Image URL", "");

    await browser.evaluate<void>(`(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 8;
      canvas.height = 8;
      canvas.getContext("2d").fillRect(0, 0, 4, 8);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], "chosen.png", { type: "image/png" }));
      const input = document.querySelectorAll('input[type="file"]')[1];
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await waitFor(async () => (await settled()).avatar.pattern === "image");
    await browser.press("ArrowLeft");
    await browser.press("ArrowRight");
    expect((await settled()).avatar.pattern).toBe("image");
  }, 60_000);

  test("consecutive API undo calls step back and the open tab follows", async () => {
    const dirs = [await makeTempDir("dithered-e2e-undo-")];
    const serve = await spawnServeProcess({ stateFile: join(defined(dirs[0], "dir"), "s.json") });

    try {
      await browser.navigate(serve.url);
      await waitFor(async () => (await probeServerHealth(serve.url, 400))?.tabs === 1);

      const api = new HttpBackend(serve.url);
      for (const seed of [1, 2, 3]) {
        await api.setDesign({ params: { seed } });
      }
      expect((await api.undo({})).design.avatar.seed).toBe(2);
      expect((await api.undo({})).design.avatar.seed).toBe(1);

      await waitFor(() =>
        browser.evaluate<boolean>(
          `document.querySelector('[data-region="toolbar"] input[type="number"]').value === "1"`,
        ),
      );
    } finally {
      await browser.navigate("about:blank");
      await serve.close();
      await removeTempDirs(dirs);
    }
  }, 60_000);
});
