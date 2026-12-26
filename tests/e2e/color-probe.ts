export const COLORS = `(() => {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a], under) => [r, g, b].map((c, i) => c * a + under[i] * (1 - a));
  const backdrop = (el) =>
    el ? over(rgba(getComputedStyle(el).backgroundColor), backdrop(el.parentElement)) : [255, 255, 255];
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const opacity = (el) => (el ? Number(getComputedStyle(el).opacity) * opacity(el.parentElement) : 1);
  const contrast = (color, el, behind = el) => {
    const under = backdrop(behind);
    const [r, g, b, a] = rgba(color);
    const [high, low] = [luminance(over([r, g, b, a * opacity(el)], under)), luminance(under)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  const shown = (el) =>
    el.checkVisibility({ visibilityProperty: true }) && !el.closest(":disabled, [aria-disabled=true]");
  const measured = () => {
    const found = [];
    const add = (what, min, color, el, behind) => {
      if (shown(el)) found.push({ what, min, ratio: contrast(color, el, behind) });
    };
    const texts = document.createTreeWalker(document.querySelector("#root"), NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { data, parentElement: el } = texts.currentNode;
      if (data.trim() && el.tagName !== "OPTION") add(data.trim(), 4.5, getComputedStyle(el).color, el);
    }
    for (const el of document.querySelectorAll("select, input:is([type=text], [type=number])")) {
      const empty = el.placeholder && !el.value;
      add(el.value || el.placeholder, 4.5, getComputedStyle(el, empty ? "::placeholder" : null).color, el);
    }
    for (const el of document.querySelectorAll("svg")) add("icon", 3, getComputedStyle(el).stroke, el);
    for (const el of document.querySelectorAll("summary")) {
      add("chevron " + el.textContent, 3, getComputedStyle(el, "::before").borderRightColor, el);
    }
    for (const el of document.querySelectorAll("[data-agent] i, [aria-live] i")) {
      add("status dot", 3, getComputedStyle(el).backgroundColor, el, el.parentElement);
    }
    return found;
  };
  window.colors = { hex: (color) => "#" + rgba(color).slice(0, 3).map((c) => c.toString(16).padStart(2, "0")).join(""), contrast, measured };
})()`;
