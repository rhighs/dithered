import type { CdpBrowserSession } from "./cdp-browser.ts";

export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
};

export type Overflow = { readonly scroll: number; readonly client: number };

export type SizedControl = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
};

export type LayoutReport = {
  readonly count: number;
  readonly clipped: readonly string[];
  readonly overlaps: readonly string[];
  readonly sizes: readonly SizedControl[];
};

const PROBE = `window.layout = (() => {
  const CONTROLS = "button, summary, select, input:not([type=file], [type=color]), label:has(> input[type=color])";
  const box = (el) => {
    const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
    return { left, top, right, bottom, width, height };
  };
  const named = (el) =>
    (el.getAttribute("aria-label") || el.textContent.trim() || el.dataset.variation || el.id || el.tagName).slice(0, 40);
  const shown = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest("[inert]");
  const controls = (root) =>
    Array.from(document.querySelectorAll(root)).flatMap((el) => Array.from(el.querySelectorAll(CONTROLS))).filter(shown);
  const ancestors = (el) => {
    const found = [];
    for (let at = el; getComputedStyle(at).position !== "fixed" && at.parentElement; ) {
      at = at.parentElement;
      found.push(at);
    }
    return found;
  };
  const bounds = (el) =>
    ancestors(el)
      .filter((at) => getComputedStyle(at).overflow !== "visible")
      .map((at) => {
        const { left, top } = at.getBoundingClientRect();
        const x = left + at.clientLeft;
        const y = top + at.clientTop;
        return { left: x, top: y, right: x + at.clientWidth, bottom: y + at.clientHeight };
      })
      .reduce(
        (a, b) => ({
          left: Math.max(a.left, b.left),
          top: Math.max(a.top, b.top),
          right: Math.min(a.right, b.right),
          bottom: Math.min(a.bottom, b.bottom),
        }),
        { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
      );
  const cut = (el) => {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    for (const at of ancestors(el)) at.scrollLeft = 0;
    const at = el.getBoundingClientRect();
    const limit = bounds(el);
    return (
      at.left < limit.left - 0.5 || at.right > limit.right + 0.5 ||
      at.top < limit.top - 0.5 || at.bottom > limit.bottom + 0.5
    );
  };
  const rewind = (els) => {
    for (const el of els) for (const at of ancestors(el)) at.scrollTop = 0;
  };
  const report = (root) => {
    const found = controls(root);
    const clipped = found.filter(cut).map(named);
    rewind(found);
    const boxes = found.map((el) => ({ el, at: box(el) }));
    const overlaps = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).filter((b) =>
        !a.el.contains(b.el) && !b.el.contains(a.el) &&
        Math.min(a.at.right, b.at.right) - Math.max(a.at.left, b.at.left) > 1 &&
        Math.min(a.at.bottom, b.at.bottom) - Math.max(a.at.top, b.at.top) > 1,
      ).map((b) => named(a.el) + " / " + named(b.el)),
    );
    return {
      count: found.length,
      clipped,
      overlaps,
      sizes: boxes.map(({ el, at }) => ({ name: named(el), width: at.width, height: at.height })),
    };
  };
  const overflow = (selector) => {
    const el = document.querySelector(selector);
    return { scroll: el.scrollWidth, client: el.clientWidth };
  };
  return { box: (selector) => box(document.querySelector(selector)), overflow, report, controls, named };
})()`;

export type LayoutProbe = {
  readonly install: () => Promise<void>;
  readonly box: (selector: string) => Promise<Box>;
  readonly overflow: (selector: string) => Promise<Overflow>;
  readonly report: (root: string) => Promise<LayoutReport>;
};

export function layoutProbe(browser: CdpBrowserSession): LayoutProbe {
  const call = <T>(name: string, arg: string): Promise<T> =>
    browser.evaluate<T>(`window.layout.${name}(${JSON.stringify(arg)})`);

  return {
    install: () => browser.evaluate<void>(`(() => { ${PROBE} })()`),
    box: (selector) => call("box", selector),
    overflow: (selector) => call("overflow", selector),
    report: (root) => call("report", root),
  };
}
