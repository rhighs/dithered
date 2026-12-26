import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { Params } from "../../src/core/params.ts";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { startDitheredServer } from "../../src/server/http.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import {
  DIST_DIR,
  makeTempDir,
  removeTempDirs,
  type SpawnedServe,
  spawnServeProcess,
  waitFor,
} from "./harness.ts";

const tempDirs: string[] = [];

const cleanups: (() => Promise<void>)[] = [];

async function clickButton(browser: CdpBrowserSession, selector: string): Promise<void> {
  const clicked = await browser.evaluate<boolean>(`(() => {
    const button = document.querySelector(${JSON.stringify(selector)});
    if (!(button instanceof HTMLButtonElement) || button.disabled || button.ariaDisabled) {
      return false;
    }

    button.click();
    return true;
  })()`);
  expect(clicked).toBe(true);
}

async function pressKey(
  browser: CdpBrowserSession,
  key: string,
  modifiers: { ctrlKey?: boolean; shiftKey?: boolean } = {},
): Promise<void> {
  const init = { key, bubbles: true, cancelable: true, ...modifiers };
  await browser.evaluate<void>(`(() => {
    document.activeElement?.blur?.();
    document.body.dispatchEvent(new KeyboardEvent("keydown", ${JSON.stringify(init)}));
  })()`);
}

async function menuLabels(browser: CdpBrowserSession, submenu: boolean): Promise<string[]> {
  const scope = submenu ? '[role="menu"] [role="menu"]' : ':not([role="menu"]) > [role="menu"]';
  return await browser.evaluate<string[]>(
    `Array.from(document.querySelectorAll(${JSON.stringify(`${scope} > button > :nth-child(2)`)})).map((label) => label.textContent ?? "")`,
  );
}

async function activeMode(browser: CdpBrowserSession): Promise<string> {
  return await browser.evaluate<string>(
    `document.querySelector('fieldset[aria-label="Mode"] button[aria-pressed="true"]')?.textContent?.trim() ?? ""`,
  );
}

async function connectStudio(
  browser: CdpBrowserSession,
  serve: SpawnedServe,
): Promise<HttpBackend> {
  await browser.navigate(serve.url);

  await waitFor(async () => {
    const health = await probeServerHealth(serve.url, 400);
    return health?.tabs === 1 ? health : null;
  });

  await waitFor(async () => {
    return await browser.evaluate<boolean>(
      `Boolean(document.querySelector('[data-agent="connected"]'))`,
    );
  });

  return new HttpBackend(serve.url);
}

async function clickModeTab(browser: CdpBrowserSession, label: string): Promise<void> {
  const clicked = await browser.evaluate<boolean>(`(() => {
    const buttons = Array.from(document.querySelectorAll('fieldset[aria-label="Mode"] button'));
    const target = buttons.find((button) => button.textContent?.trim() === ${JSON.stringify(label)});
    if (!target) {
      return false;
    }

    target.click();
    return true;
  })()`);
  expect(clicked).toBe(true);
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const task = cleanups.pop();
    if (task) {
      await task();
    }
  }

  await removeTempDirs(tempDirs);
});

describe.runIf(findChromeBinary() !== null)(
  "browser studio regression coverage (headless Chromium)",
  () => {
    test("preserves keyboard accessibility, toolbar bounds, undo and redo, and AgentView transitions", async () => {
      const dir = await makeTempDir("dithered-e2e-regressions-");
      tempDirs.push(dir);
      const stateFile = join(dir, "state.json");

      const serve: SpawnedServe = await spawnServeProcess({ stateFile });
      cleanups.push(() => serve.close());

      const browser = await openCdpBrowser({ width: 1120, height: 800 });
      cleanups.push(() => browser.close());

      const api = await connectStudio(browser, serve);

      const toolbarMetrics = await browser.evaluate<{
        overflows: boolean;
        themeInsideStage: boolean;
        agentInsideStage: boolean;
      }>(`(() => {
      const toolbar = document.querySelector('[data-region="toolbar"]');
      const stage = document.querySelector("main");
      const theme = document.querySelector('fieldset[aria-label="Theme"]');
      const agent = document.querySelector("[data-agent]");
      if (!toolbar || !stage || !theme || !agent) {
        return { overflows: true, themeInsideStage: false, agentInsideStage: false };
      }

      const stageRect = stage.getBoundingClientRect();
      const themeRect = theme.getBoundingClientRect();
      const agentRect = agent.getBoundingClientRect();
      return {
        overflows: toolbar.scrollWidth > toolbar.clientWidth + 1,
        themeInsideStage: themeRect.right <= stageRect.right + 1,
        agentInsideStage: agentRect.right <= stageRect.right + 1,
      };
    })()`);
      expect(toolbarMetrics).toEqual({
        overflows: false,
        themeInsideStage: true,
        agentInsideStage: true,
      });

      const beforeKeyboardDesign = (await api.getDesign()).design;

      const keyboardCheck = await browser.evaluate<{
        spacePreventedOnSwitch: boolean;
        animateChangedOnSwitchSpace: boolean;
        activeAfterArrow: string;
        focusedAfterArrow: string;
        patternAfterArrow: string;
      }>(`(async () => {
      const waitFrame = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const animateButton = document.querySelector('[aria-label="Quick toggles"] button[data-tip*="Space"]');
      const beforeAnimate = animateButton.ariaLabel;
      const invertSwitch = Array.from(document.querySelectorAll('button[role="switch"]')).find(
        (el) => el.textContent?.includes("Invert"),
      );
      if (!(invertSwitch instanceof HTMLButtonElement)) {
        return {
          spacePreventedOnSwitch: true,
          animateChangedOnSwitchSpace: true,
          activeAfterArrow: "",
          focusedAfterArrow: "",
          patternAfterArrow: "",
        };
      }

      invertSwitch.focus();
      const spaceEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
      invertSwitch.dispatchEvent(spaceEvent);
      await waitFrame();
      const afterAnimate = animateButton.ariaLabel;

      const avatarTab = document.querySelector('fieldset[aria-label="Mode"] button[aria-pressed="true"]');
      if (avatarTab instanceof HTMLButtonElement) {
        avatarTab.focus();
        avatarTab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
      }

      await waitFrame();
      const activeAfterArrow =
        document.querySelector('fieldset[aria-label="Mode"] button[aria-pressed="true"]')?.textContent?.trim() ?? "";
      const focusedAfterArrow = document.activeElement?.textContent?.trim() ?? "";
      const patternAfterArrow =
        document.querySelector('[data-pattern][aria-selected="true"]')?.getAttribute("data-pattern") ?? "";

      return {
        spacePreventedOnSwitch: spaceEvent.defaultPrevented,
        animateChangedOnSwitchSpace: beforeAnimate !== afterAnimate,
        activeAfterArrow,
        focusedAfterArrow,
        patternAfterArrow,
      };
    })()`);
      expect(keyboardCheck.spacePreventedOnSwitch).toBe(false);
      expect(keyboardCheck.animateChangedOnSwitchSpace).toBe(false);
      expect(keyboardCheck.activeAfterArrow).toBe("Background");
      expect(keyboardCheck.focusedAfterArrow).toBe("Background");
      expect(keyboardCheck.patternAfterArrow).toBe(beforeKeyboardDesign.background.pattern);

      const afterKeyboardDesign = await waitFor(async () => {
        const current = (await api.getDesign()).design;
        return current.mode === "background" ? current : null;
      });
      expect(afterKeyboardDesign.avatar.pattern).toBe(beforeKeyboardDesign.avatar.pattern);
      expect(afterKeyboardDesign.background.pattern).toBe(beforeKeyboardDesign.background.pattern);

      const clickedPattern = await browser.evaluate<boolean>(`(() => {
      const card = document.querySelector('[data-pattern="folds"]');
      if (!(card instanceof HTMLButtonElement)) {
        return false;
      }

      card.click();
      return true;
    })()`);
      expect(clickedPattern).toBe(true);

      const afterPattern = await waitFor(async () => {
        const current = (await api.getDesign()).design;
        return current.background.pattern === "folds" ? current : null;
      });
      expect(afterPattern.mode).toBe("background");
      expect(afterPattern.avatar).toEqual(beforeKeyboardDesign.avatar);

      await clickButton(browser, 'button[aria-label="Undo"]');
      const afterUndo = await waitFor(async () => {
        const current = (await api.getDesign()).design;
        return current.background.pattern === "folds" ? null : current;
      });
      expect(afterUndo.background).toEqual(afterKeyboardDesign.background);

      await clickButton(browser, 'button[aria-label="Redo"]');
      const afterRedo = await waitFor(async () => {
        const current = (await api.getDesign()).design;
        return current.background.pattern === "folds" ? current : null;
      });
      expect(afterRedo.background).toEqual(afterPattern.background);

      await clickButton(browser, "[data-agent]");
      const watchedLabel = async (label: string): Promise<boolean> =>
        await browser.evaluate<boolean>(
          `Boolean(document.querySelector('dialog canvas')) && (document.querySelector('dialog [aria-live]')?.textContent ?? "").includes(${JSON.stringify(label)})`,
        );
      expect(
        await waitFor(
          async () => await watchedLabel(`${afterRedo.format.width}×${afterRedo.format.height}`),
        ),
      ).toBe(true);

      await api.setDesign({ mode: "avatar", params: { seed: 91 }, note: "watch transition" });
      expect(await waitFor(async () => await watchedLabel("avatar, 1024×1024"))).toBe(true);

      for (const type of ["mousePressed", "mouseReleased"]) {
        const press = { type, x: 5, y: 5, button: "left", clickCount: 1 };
        await browser.send("Input.dispatchMouseEvent", press);
      }
      expect(
        await waitFor(() => browser.evaluate<boolean>(`document.querySelector("dialog") === null`)),
      ).toBe(true);
      await clickModeTab(browser, "Background");

      const { consoleErrors, pageErrors } = browser.errors();
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    }, 90_000);

    test("switches, edits, and loads media through shortcuts, the right-click menu, drop, and paste", async () => {
      const dir = await makeTempDir("dithered-e2e-input-");
      tempDirs.push(dir);

      const serve: SpawnedServe = await spawnServeProcess({ stateFile: join(dir, "state.json") });
      cleanups.push(() => serve.close());

      const browser = await openCdpBrowser({ width: 1120, height: 800 });
      cleanups.push(() => browser.close());

      const api = await connectStudio(browser, serve);

      await pressKey(browser, "2");
      expect(await waitFor(async () => (await activeMode(browser)) === "Background")).toBe(true);
      await pressKey(browser, "3");
      expect(await activeMode(browser)).toBe("Background");
      await pressKey(browser, "1");
      expect(await waitFor(async () => (await activeMode(browser)) === "Avatar")).toBe(true);

      const beforeRandomize = await waitFor(async () => {
        const current = (await api.getDesign()).design;
        return current.mode === "avatar" ? current.avatar : null;
      });
      const avatarWhen = async (matches: (json: string) => boolean): Promise<string> =>
        await waitFor(async () => {
          const json = JSON.stringify((await api.getDesign()).design.avatar);
          return matches(json) ? json : null;
        });
      const original = JSON.stringify(beforeRandomize);

      await pressKey(browser, "r");
      const randomized = await avatarWhen((json) => json !== original);
      await pressKey(browser, "z", { ctrlKey: true });
      expect(await avatarWhen((json) => json !== randomized)).toBe(original);
      await pressKey(browser, "z", { ctrlKey: true, shiftKey: true });
      expect(await avatarWhen((json) => json !== original)).toBe(randomized);

      await browser.evaluate<void>(`document.querySelector("canvas[data-mode]")?.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 300, clientY: 120 }),
      )`);
      const menu = await waitFor(async () => {
        const labels = await menuLabels(browser, false);
        return labels.length > 0 ? labels : null;
      });
      expect(menu).toEqual(expect.arrayContaining(["Randomize", "Undo", "Save PNG", "Go to"]));

      await clickButton(
        browser,
        `[role="menuitem"][data-index="${await browser.evaluate<string>(
          `Array.from(document.querySelectorAll('[role="menuitem"]')).find((entry) => entry.children[1]?.textContent === "Go to")?.dataset.index ?? ""`,
        )}"]`,
      );
      const modes = await waitFor(async () => {
        const labels = await menuLabels(browser, true);
        return labels.length > 0 ? labels : null;
      });
      expect(modes).toEqual(["Avatar", "Background"]);
      await clickButton(browser, '[role="menu"] [role="menu"] > [data-index="1"]');
      expect(await waitFor(async () => (await activeMode(browser)) === "Background")).toBe(true);

      const dropZones = await browser.evaluate<string[]>(`(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 8;
        canvas.getContext("2d")?.fillRect(0, 0, 8, 8);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const transferOf = (name) => {
          const transfer = new DataTransfer();
          transfer.items.add(new File([blob], name, { type: "image/png" }));
          return transfer;
        };
        window.transferOf = transferOf;
        document.body.dispatchEvent(new DragEvent("dragover", {
          bubbles: true, cancelable: true, clientX: 10, clientY: 10, dataTransfer: transferOf("dropped.png"),
        }));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const zones = Array.from(document.querySelectorAll('[data-region="drop"] strong')).map((entry) => entry.textContent ?? "");
        document.body.dispatchEvent(new DragEvent("drop", {
          bubbles: true, cancelable: true, clientX: 10, clientY: 10, dataTransfer: transferOf("dropped.png"),
        }));
        return zones;
      })()`);
      expect(dropZones).toEqual(["Drop to dither", "Drop as logo"]);

      const { pattern } = (await api.getDesign()).design.background;
      const imageNamed = async (name: string): Promise<Params> =>
        await waitFor(async () => {
          const current = await api.getState();
          return current.media.image?.name === name ? current.design.background : null;
        });
      expect(await imageNamed("dropped.png")).toMatchObject({ pattern, imageMix: 0.65 });

      await browser.evaluate<void>(`document.body.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true, cancelable: true, clipboardData: window.transferOf("pasted.png"),
      }))`);
      expect(await imageNamed("pasted.png")).toMatchObject({ pattern, imageMix: 0.65 });

      const { consoleErrors, pageErrors } = browser.errors();
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    }, 90_000);

    test("opens one socket when resume events overlap", async () => {
      const dir = await makeTempDir("dithered-e2e-resume-");
      tempDirs.push(dir);
      const stateFile = join(dir, "state.json");

      let server = await startDitheredServer({ port: 0, stateFile, distDir: DIST_DIR });
      cleanups.push(() => server.close());

      const browser = await openCdpBrowser({ width: 1120, height: 800 });
      cleanups.push(() => browser.close());

      await browser.navigate(server.url);
      expect(await waitFor(() => server.bridge.tabCount() === 1)).toBe(true);

      await browser.evaluate<void>(`(() => {
        const realFetch = window.fetch.bind(window);
        window.heldProbes = [];
        window.fetch = async (...args) => {
          if (args[0] === "/__health") {
            await new Promise((resolve) => window.heldProbes.push(resolve));
          }
          return await realFetch(...args);
        };
      })()`);
      await server.close();
      server = await startDitheredServer({ port: server.port, stateFile, distDir: DIST_DIR });
      await waitFor(
        async () =>
          await browser.evaluate<boolean>(`!document.querySelector('[data-agent="connected"]')`),
      );

      const held = await browser.evaluate<number>(`(() => {
        window.dispatchEvent(new Event("online"));
        window.dispatchEvent(new Event("online"));
        return window.heldProbes.length;
      })()`);
      expect(held).toBeGreaterThanOrEqual(2);

      await browser.evaluate<void>(`window.heldProbes.shift()()`);
      expect(await waitFor(() => server.bridge.tabCount() === 1)).toBe(true);
      await browser.evaluate<void>(`(async () => {
        window.heldProbes.forEach((release) => release());
        await new Promise((resolve) => setTimeout(resolve, 1000));
      })()`);
      expect((await probeServerHealth(server.url))?.tabs).toBe(1);
    }, 90_000);
  },
);
