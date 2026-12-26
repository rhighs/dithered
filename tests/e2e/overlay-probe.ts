import type { CdpBrowserSession } from "./cdp-browser.ts";

export type OverlayProbe = {
  readonly install: () => Promise<void>;
  readonly menus: () => Promise<number>;
  readonly focused: () => Promise<string>;
  readonly holds: (selector: string) => Promise<boolean>;
  readonly settled: () => Promise<void>;
};

const PROBE = `window.overlay = (() => {
  const open = () => Array.from(document.querySelectorAll('[role="menu"]:popover-open'));
  const box = (el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  const inside = ({ left, top, right, bottom }) =>
    left >= -0.5 && top >= -0.5 && right <= innerWidth + 0.5 && bottom <= innerHeight + 0.5;
  const meet = (a, b) =>
    a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const label = (el) => el?.getAttribute("aria-label") ?? el?.querySelector(":scope > span:nth-child(2)")?.textContent ?? el?.textContent ?? "";
  const scrollbars = () => {
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.scrollingElement;
    return [scrollWidth - clientWidth, scrollHeight - clientHeight].join();
  };
  return { open, box, inside, meet, label, scrollbars };
})()`;

export function overlayProbe(browser: CdpBrowserSession): OverlayProbe {
  return {
    install: () => browser.evaluate<void>(PROBE),
    menus: () => browser.evaluate("overlay.open().length"),
    focused: () => browser.evaluate("overlay.label(document.activeElement)"),
    holds: (selector) =>
      browser.evaluate(`document.querySelector(${JSON.stringify(selector)}) !== null`),
    settled: () =>
      browser.evaluate(`(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const running = document.getAnimations().filter(({ effect }) => effect.getComputedTiming().iterations !== Infinity);
        await Promise.allSettled(running.map(({ finished }) => finished));
      })()`),
  };
}
