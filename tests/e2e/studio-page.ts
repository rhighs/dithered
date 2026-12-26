import { type Design, decode, encode } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import type { CdpBrowserSession } from "./cdp-browser.ts";
import { waitFor } from "./harness.ts";

export const AGENT = `(() => {
  const { fetch } = window;
  window.fetch = (...args) =>
    args[0] === "/__health"
      ? Promise.resolve(Response.json({ app: "dithered", ok: true }))
      : fetch(...args);
  window.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      window.ask = (message) => void this.onmessage({ data: JSON.stringify(message) });
      window.work = (id, note) => ask({
        id,
        note,
        request: {
          type: "render_video", mode: "avatar", width: 64, height: 64,
          format: "webm", seconds: 1, fps: 12, cycles: 1,
        },
      });
      setTimeout(() => this.onopen());
    }
    send() {}
    close() {}
  };
  window.VideoEncoder = class {
    static isConfigSupported = () => new Promise(() => {});
  };
})()`;

export type StudioPage = {
  readonly open: (url: string, design?: Design) => Promise<void>;
  readonly settled: () => Promise<Design>;
  readonly onElement: <T>(selector: string, text: string | null, body: string) => Promise<T>;
  readonly click: (selector: string, text?: string) => Promise<void>;
  readonly slide: (label: string, value: number) => Promise<void>;
  readonly openMenu: (selector: string) => Promise<void>;
  readonly toast: () => Promise<string | null>;
  readonly resize: (width: number, height: number) => Promise<void>;
  readonly textSize: (px: number) => Promise<void>;
  readonly touch: (enabled: boolean) => Promise<void>;
  readonly safeArea: (insets: { top?: number; bottom?: number }) => Promise<void>;
  readonly pointAt: (selector: string) => Promise<{ x: number; y: number }>;
  readonly tap: (at: string | { x: number; y: number }) => Promise<void>;
  readonly touchTap: (selector: string) => Promise<void>;
  readonly rightClick: (x: number, y: number) => Promise<void>;
  readonly wheel: (at: { x: number; y: number }, deltaY: number) => Promise<void>;
  readonly addLogo: (name: string) => Promise<void>;
  readonly wait: (ms: number) => Promise<void>;
  readonly frames: (count: number) => Promise<void>;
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

  const pointAt = (selector: string): Promise<{ x: number; y: number }> =>
    onElement(
      selector,
      null,
      `el.scrollIntoView({ block: "nearest" });
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };`,
    );

  return {
    wait,
    onElement,
    pointAt,

    frames: (count) =>
      browser.evaluate<void>(`(async () => {
        for (let i = 0; i < ${count}; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
      })()`),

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

    textSize: async (px) => {
      await browser.send("Page.setFontSizes", {
        fontSizes: { standard: px, fixed: (px * 13) / 16 },
      });
    },

    touch: async (enabled) => {
      await browser.send("Emulation.setTouchEmulationEnabled", { enabled });
    },

    safeArea: async (insets) => {
      await browser.send("Emulation.setSafeAreaInsetsOverride", { insets });
    },

    tap: async (at) => {
      const { x, y } = typeof at === "string" ? await pointAt(at) : at;
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await browser.send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: type === "mouseMoved" ? "none" : "left",
          clickCount: 1,
        });
      }
    },

    touchTap: async (selector) => {
      const point = await pointAt(selector);
      await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },

    rightClick: async (x, y) => {
      await browser.moveTo(x, y);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await browser.send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "right",
          buttons: type === "mousePressed" ? 2 : 0,
          clickCount: 1,
        });
        await wait(20);
      }
    },

    wheel: async (at, deltaY) => {
      await browser.send("Input.dispatchMouseEvent", {
        ...at,
        type: "mouseWheel",
        deltaX: 0,
        deltaY,
      });
    },

    addLogo: async (name) => {
      await browser.evaluate<void>(`(() => {
        const logo = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>';
        const files = new DataTransfer();
        files.items.add(new File([logo], ${JSON.stringify(name)}, { type: "image/svg+xml" }));
        const picker = document.querySelector('input[type="file"]');
        picker.files = files.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await waitFor(() =>
        browser.evaluate<boolean>(`Boolean(document.querySelector('[aria-label="Remove logo"]'))`),
      );
    },
  };
}
