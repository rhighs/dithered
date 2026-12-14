import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { HttpBackend, probeServerHealth } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import {
  makeTempDir,
  removeTempDirs,
  type SpawnedServe,
  spawnServeProcess,
  waitFor,
} from "./harness.ts";

const tempDirs: string[] = [];

const cleanups: (() => Promise<void>)[] = [];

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
    test("preserves keyboard accessibility, toolbar bounds, AgentView transitions, ElementInspector state, and Landing undo", async () => {
      const dir = await makeTempDir("dithered-e2e-regressions-");
      tempDirs.push(dir);
      const stateFile = join(dir, "state.json");

      const serve: SpawnedServe = await spawnServeProcess({ stateFile });
      cleanups.push(() => serve.close());

      const browser = await openCdpBrowser({ width: 1120, height: 800 });
      cleanups.push(() => browser.close());

      await browser.navigate(serve.url);

      await waitFor(async () => {
        const health = await probeServerHealth(serve.url, 400);
        return health?.tabs === 1 ? health : null;
      });

      await waitFor(async () => {
        return await browser.evaluate<boolean>(
          `Boolean(document.querySelector("button.agent.connected"))`,
        );
      });

      const toolbarMetrics = await browser.evaluate<{
        overflows: boolean;
        themeInsideStage: boolean;
        agentInsideStage: boolean;
      }>(`(() => {
      const toolbar = document.querySelector(".toolbar");
      const stage = document.querySelector(".stage");
      const theme = document.querySelector(".ca-theme");
      const agent = document.querySelector("button.agent");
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

      const api = new HttpBackend(serve.url);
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
      const animateButton = document.querySelector('.quick button[data-tip*="Space"]');
      const beforeAnimate = animateButton?.getAttribute("aria-pressed");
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
      const afterAnimate = animateButton?.getAttribute("aria-pressed");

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
        document.querySelector('button.tile[aria-selected="true"]')?.getAttribute("data-pattern") ?? "";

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

      await clickModeTab(browser, "Landing");
      await waitFor(async () => {
        return await browser.evaluate<boolean>(
          `Boolean(document.querySelector('fieldset[aria-label="Device"] button'))`,
        );
      });

      const deviceAriaLabels = await browser.evaluate<(string | null)[]>(
        `Array.from(document.querySelectorAll('fieldset[aria-label="Device"] button')).map((button) => button.getAttribute("aria-label"))`,
      );
      expect(deviceAriaLabels).toEqual([null, null, null]);

      const beforePreset = await api.getState();
      const beforeBgPattern = beforePreset.design.background.pattern;
      const beforeLayout = beforePreset.landing.layout;

      const clickedPreset = await browser.evaluate<boolean>(`(() => {
      const buttons = Array.from(document.querySelectorAll(".presetgrid button.pcard.lcard"));
      const btn =
        buttons.find((entry) => entry.textContent?.includes("Cobalt Poster")) ?? buttons[0];
      if (!(btn instanceof HTMLButtonElement)) {
        return false;
      }

      btn.click();
      return true;
    })()`);
      expect(clickedPreset).toBe(true);

      const afterPreset = await waitFor(async () => {
        const current = await api.getState();
        return current.landing.layout === "poster" && current.design.background.pattern === "warp"
          ? current
          : null;
      });
      expect(afterPreset.design.mode).toBe("background");
      expect(afterPreset.design.background.pattern).toBe("warp");
      expect(afterPreset.landing.layout).toBe("poster");

      const undoClicked = await browser.evaluate<boolean>(`(() => {
      const btn = document.querySelector('button[aria-label="Undo"]');
      if (!(btn instanceof HTMLButtonElement) || btn.disabled) {
        return false;
      }

      btn.click();
      return true;
    })()`);
      expect(undoClicked).toBe(true);

      const afterUndo = await waitFor(async () => {
        const current = await api.getState();
        return current.design.background.pattern === beforeBgPattern &&
          current.landing.layout === beforeLayout
          ? current
          : null;
      });
      expect(afterUndo.design.background.pattern).toBe(beforeBgPattern);
      expect(afterUndo.landing.layout).toBe(beforeLayout);

      const watchOpened = await browser.evaluate<boolean>(`(() => {
      const badge = document.querySelector("button.agent");
      if (!(badge instanceof HTMLButtonElement)) {
        return false;
      }

      badge.click();
      return true;
    })()`);
      expect(watchOpened).toBe(true);

      await waitFor(async () => {
        return await browser.evaluate<boolean>(`Boolean(document.querySelector(".watch .lframe"))`);
      });

      await api.setDesign({ mode: "avatar", params: { seed: 91 }, note: "watch transition" });

      const watchCanvasMounted = await waitFor(async () => {
        return await browser.evaluate<boolean>(
          `Boolean(document.querySelector(".watch .screen canvas"))`,
        );
      });
      expect(watchCanvasMounted).toBe(true);

      await browser.evaluate<void>(`document.querySelector(".watch")?.click()`);
      await clickModeTab(browser, "Landing");
      await waitFor(async () => {
        return await browser.evaluate<boolean>(
          `Boolean(document.querySelector('iframe[title="Landing page preview"]'))`,
        );
      });

      const frameRect = await browser.evaluate<{
        left: number;
        top: number;
        width: number;
        height: number;
      } | null>(`(() => {
      const frame = document.querySelector('iframe[title="Landing page preview"]');
      if (!(frame instanceof HTMLIFrameElement)) {
        return null;
      }

      const rect = frame.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    })()`);
      expect(frameRect).not.toBeNull();
      if (frameRect) {
        for (const ratioY of [0.32, 0.42, 0.52]) {
          await browser.clickAt(
            Math.round(frameRect.left + frameRect.width * 0.28),
            Math.round(frameRect.top + frameRect.height * ratioY),
          );
          const selectedTag = await browser.evaluate<string>(
            `document.querySelector('.element-inspector .element-breadcrumb span[aria-current="location"]')?.textContent?.trim() ?? ""`,
          );
          if (selectedTag && selectedTag !== "Section") {
            break;
          }
        }
      }

      const inspectorResult = await browser.evaluate<{
        selectedTag: string;
        keptOpen: boolean;
        valuePersisted: boolean;
      }>(`(async () => {
      const waitFrame = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const selectedTag =
        document.querySelector('.element-inspector .element-breadcrumb span[aria-current="location"]')?.textContent?.trim() ?? "";
      const detailsList = Array.from(
        document.querySelectorAll(".element-inspector details.authoring-details"),
      );
      const styleDetails = detailsList.find((el) =>
        el.querySelector("summary")?.textContent?.includes("layout & style"),
      );
      if (!(styleDetails instanceof HTMLDetailsElement)) {
        return { selectedTag, keptOpen: false, valuePersisted: false };
      }

      styleDetails.open = true;
      const paddingInput = styleDetails.querySelector('input[placeholder="2rem"]');
      if (!(paddingInput instanceof HTMLInputElement)) {
        return { selectedTag, keptOpen: false, valuePersisted: false };
      }

      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(paddingInput, "2rem");
      paddingInput.dispatchEvent(new Event("input", { bubbles: true }));
      await waitFrame();
      const applyBtn = Array.from(styleDetails.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === "Apply",
      );
      if (!(applyBtn instanceof HTMLButtonElement)) {
        return { selectedTag, keptOpen: false, valuePersisted: false };
      }

      applyBtn.click();
      await waitFrame();
      await waitFrame();
      return {
        selectedTag,
        keptOpen: styleDetails.isConnected && styleDetails.open,
        valuePersisted: paddingInput.isConnected && paddingInput.value === "2rem",
      };
    })()`);
      expect(inspectorResult.keptOpen).toBe(true);
      expect(inspectorResult.valuePersisted).toBe(true);

      const { consoleErrors, pageErrors } = browser.errors();
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    }, 90_000);
  },
);
