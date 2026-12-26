import { type Design, decode, encode } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import type { CdpBrowserSession } from "./cdp-browser.ts";
import { waitFor } from "./harness.ts";

export type StudioPage = {
  readonly open: (url: string, design?: Design) => Promise<void>;
  readonly settled: () => Promise<Design>;
  readonly onElement: <T>(selector: string, text: string | null, body: string) => Promise<T>;
  readonly click: (selector: string, text?: string) => Promise<void>;
  readonly slide: (label: string, value: number) => Promise<void>;
  readonly openMenu: (selector: string) => Promise<void>;
  readonly toast: () => Promise<string | null>;
  readonly resize: (width: number, height: number) => Promise<void>;
  readonly wait: (ms: number) => Promise<void>;
};

export const SET_SLIDER = `window.setSlider = (label, value) => {
  const input = Array.from(document.querySelectorAll('input[type="range"]'))
    .find((entry) => entry.labels[0].textContent.includes(label));
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};`;

export function studioPage(browser: CdpBrowserSession): StudioPage {
  const wait = (ms: number): Promise<void> =>
    browser.evaluate(`new Promise((resolve) => setTimeout(resolve, ${ms}))`);

  const onElement = <T>(selector: string, text: string | null, body: string): Promise<T> =>
    browser.evaluate<T>(`(() => {
      const text = ${JSON.stringify(text)};
      const el = Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
        .find((entry) => text === null || entry.textContent.includes(text));
      if (!el) throw new Error("No element for " + ${JSON.stringify(`${selector} ${text ?? ""}`)});
      ${body}
    })()`);

  return {
    wait,
    onElement,

    open: async (url, design) => {
      await browser.navigate("about:blank");
      if (design) {
        const origin = new URL(url).origin;
        await browser.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
      }
      await browser.navigate(design ? `${url}/#${encode(design)}` : url);
      await waitFor(() =>
        browser.evaluate<boolean>(`localStorage.getItem("dither.design") !== null`),
      );
      await browser.evaluate<void>(SET_SLIDER);
    },

    settled: async () => {
      await wait(300);
      const stored = await browser.evaluate<string>(`localStorage.getItem("dither.design") ?? ""`);
      return defined(decode(stored), "stored design");
    },

    click: (selector, text) => onElement<void>(selector, text ?? null, "el.click();"),

    slide: (label, value) =>
      browser.evaluate<void>(`setSlider(${JSON.stringify(label)}, ${value})`),

    openMenu: async (selector) => {
      await onElement<void>(
        selector,
        null,
        `const { x, y } = el.getBoundingClientRect();
        el.dispatchEvent(new MouseEvent("contextmenu", {
          bubbles: true, cancelable: true, clientX: x + 5, clientY: y + 5,
        }));`,
      );
      await waitFor(() =>
        browser.evaluate<boolean>(`document.querySelector('[role="menuitem"]') !== null`),
      );
    },

    toast: () => browser.evaluate(`document.querySelector('[role="status"]')?.textContent ?? null`),

    resize: async (width, height) => {
      await browser.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
        screenWidth: width,
        screenHeight: height,
      });
    },
  };
}
