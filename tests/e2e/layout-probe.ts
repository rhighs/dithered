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
  const isScreenReaderOnly = (el) => {
    const { width, height } = el.getBoundingClientRect();
    return width <= 1 && height <= 1 && getComputedStyle(el).overflow !== "visible";
  };
  const outside = (text, box, axes) =>
    (axes.includes("x") && (text.left < box.left - 0.5 || text.right > box.right + 0.5)) ||
    (axes.includes("y") && (text.top < box.top - 0.5 || text.bottom > box.bottom + 0.5));
  const limits = (el) => {
    const control = el.closest(CONTROLS);
    let scrolls = false;
    const clips = [el, ...ancestors(el)].flatMap((at) => {
      const { overflowX, overflowY } = getComputedStyle(at);
      scrolls ||= ["auto", "scroll"].includes(overflowY);
      const axes = [overflowX === "visible" ? "" : "x", overflowY === "visible" || scrolls ? "" : "y"].join("");
      return axes ? [{ box: at.getBoundingClientRect(), axes }] : [];
    });
    return [
      { box: { left: 0, right: innerWidth }, axes: "x" },
      ...(control ? [{ box: control.getBoundingClientRect(), axes: "xy" }] : []),
      ...clips,
    ];
  };
  const textWidth = (el, text) => {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = getComputedStyle(el).font;
    return ctx.measureText(text).width;
  };
  const cutText = (root) => {
    const found = [];
    for (const top of document.querySelectorAll(root)) {
      const texts = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const { data, parentElement: el } = texts.currentNode;
        if (!data.trim() || !shown(el) || el.closest("option") || [el, ...ancestors(el)].some(isScreenReaderOnly)) continue;
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        const checks = limits(el);
        if (Array.from(range.getClientRects()).some((rect) => checks.some(({ box, axes }) => outside(rect, box, axes)))) {
          found.push(data.trim());
        }
      }
      for (const el of top.querySelectorAll("select, input:is([type=text], [type=number])")) {
        const { paddingLeft, paddingRight } = getComputedStyle(el);
        const text = el.selectedOptions?.[0].textContent ?? (el.value || el.placeholder);
        const room = el.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight);
        if (shown(el) && textWidth(el, text) > room + 0.5) found.push(text);
      }
    }
    return found;
  };
  const overflow = (selector) => {
    const el = document.querySelector(selector);
    return { scroll: el.scrollWidth, client: el.clientWidth };
  };
  return { box: (selector) => box(document.querySelector(selector)), overflow, report, cutText, controls, named };
})()`;

export type LayoutProbe = {
  readonly install: () => Promise<void>;
  readonly box: (selector: string) => Promise<Box>;
  readonly overflow: (selector: string) => Promise<Overflow>;
  readonly report: (root: string) => Promise<LayoutReport>;
  readonly cutText: (root: string) => Promise<readonly string[]>;
};

export function layoutProbe(browser: CdpBrowserSession): LayoutProbe {
  const call = <T>(name: string, arg: string): Promise<T> =>
    browser.evaluate<T>(`window.layout.${name}(${JSON.stringify(arg)})`);

  return {
    install: () => browser.evaluate<void>(`(() => { ${PROBE} })()`),
    box: (selector) => call("box", selector),
    overflow: (selector) => call("overflow", selector),
    report: (root) => call("report", root),
    cutText: (root) => call("cutText", root),
  };
}
