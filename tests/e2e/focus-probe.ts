export const FOCUS = `(() => {
  const token = (name) => {
    const probe = document.createElement("i");
    probe.style.color = "var(" + name + ")";
    document.body.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return colors.hex(color);
  };
  const ringOf = (el) => {
    for (let at = el; at; at = at.parentElement) {
      const { outlineStyle, outlineWidth } = getComputedStyle(at);
      if (outlineStyle === "solid" && Number.parseFloat(outlineWidth) >= 2) return at;
      if (at !== el && !at.matches("label")) return null;
    }
    return null;
  };
  const inside = (ring, el) =>
    ring.left >= el.left && ring.top >= el.top && ring.right <= el.right && ring.bottom <= el.bottom;
  const problems = (el) => {
    const at = ringOf(el);
    if (!at) return ["no ring"];
    const found = [];
    const { outlineColor, outlineWidth, outlineOffset } = getComputedStyle(at);
    const reach = Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset);
    const { left, top, right, bottom } = at.getBoundingClientRect();
    const ring = { left: left - reach, top: top - reach, right: right + reach, bottom: bottom + reach };
    if (colors.hex(outlineColor) !== token("--color-focus")) found.push("ring is " + colors.hex(outlineColor));
    const ratio = colors.contrast(outlineColor, at, reach > 0 ? at.parentElement : at);
    if (ratio < 3) found.push("ring contrast " + ratio.toFixed(2));
    if (!inside(ring, { left: 0, top: 0, right: innerWidth, bottom: innerHeight })) found.push("ring leaves the window");
    for (let up = at.parentElement; up; up = up.parentElement) {
      const box = up.getBoundingClientRect();
      const { overflow } = getComputedStyle(up);
      if (overflow !== "visible" && !inside(ring, box)) found.push("ring cut by " + (up.id || up.dataset.region || up.tagName));
    }
    const bar = document.querySelector('[data-region="toolbar"]');
    if (bar && !bar.contains(at) && at.closest("main") && bar.getBoundingClientRect().bottom > ring.top) found.push("ring under the toolbar");
    return found;
  };
  const isShown = (selector) => {
    const el = selector ? document.querySelector(selector) : document.activeElement;
    const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
    return width > 20 && height > 10 && el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
  };
  const looseText = () => {
    const found = [];
    const texts = document.createTreeWalker(document.querySelector("#root"), NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { data, parentElement: el } = texts.currentNode;
      if (data.trim() && el.checkVisibility() && !el.closest("nav, aside, main, [data-region=toolbar], dialog, [role=menu], [role=status], [role=tooltip]")) found.push(data);
    }
    return found;
  };
  const stop = () => {
    const el = document.activeElement;
    if (el === document.body) return null;
    const name = el.ariaLabel ?? el.labels?.[0]?.textContent ?? el.textContent;
    return {
      name: name.trim(),
      isFirst: el === document.querySelector("#root button"),
      group: el.closest("fieldset[aria-label], [role=listbox]")?.ariaLabel ?? "",
      region: el.closest("nav, aside, main, header")?.ariaLabel ?? "",
      problems: problems(el),
    };
  };
  window.focusProbe = { stop, isShown, looseText };
})()`;

export type Stop = {
  readonly name: string;
  readonly isFirst: boolean;
  readonly group: string;
  readonly region: string;
  readonly problems: readonly string[];
};
