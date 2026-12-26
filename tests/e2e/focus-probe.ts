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
  const reachOf = (at) => {
    const { outlineWidth, outlineOffset } = getComputedStyle(at);
    return Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset);
  };
  const ringBox = (at) => {
    const reach = reachOf(at);
    const { left, top, right, bottom } = at.getBoundingClientRect();
    return { left: left - reach, top: top - reach, right: right + reach, bottom: bottom + reach };
  };
  const problems = (el) => {
    const at = ringOf(el);
    if (!at) return ["no ring"];
    const found = [];
    const { outlineColor } = getComputedStyle(at);
    const reach = reachOf(at);
    const ring = ringBox(at);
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
  const clip = () => {
    const { left, top, right, bottom } = ringBox(ringOf(document.activeElement));
    const [x, y] = [Math.floor(left), Math.floor(top)];
    return { x, y, width: Math.ceil(right) - x, height: Math.ceil(bottom) - y, scale: 1 };
  };
  const paintedSides = async (png) => {
    const shot = new Image();
    shot.src = "data:image/png;base64," + png;
    await shot.decode();
    const { width, height } = shot;
    const ctx = new OffscreenCanvas(width, height).getContext("2d");
    ctx.drawImage(shot, 0, 0);
    const isRing = (x, y) =>
      colors.hex("rgb(" + ctx.getImageData(x, y, 1, 1).data.slice(0, 3).join() + ")") === token("--color-focus");
    const [midX, midY] = [Math.floor(width / 2), Math.floor(height / 2)];
    const sides = {
      top: (depth) => isRing(midX, depth),
      right: (depth) => isRing(width - 1 - depth, midY),
      bottom: (depth) => isRing(midX, height - 1 - depth),
      left: (depth) => isRing(depth, midY),
    };
    return Object.keys(sides).filter((side) => [0, 1, 2].some(sides[side]));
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
  window.focusProbe = { stop, clip, paintedSides, isShown, looseText };
})()`;

export type Stop = {
  readonly name: string;
  readonly isFirst: boolean;
  readonly group: string;
  readonly region: string;
  readonly problems: readonly string[];
};
