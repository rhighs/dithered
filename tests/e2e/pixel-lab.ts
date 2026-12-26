export const PIXEL_LAB = `(() => {
  const shots = {};
  window.sketch = (paint) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    paint(canvas.getContext("2d"));
    return canvas.toDataURL("image/png");
  };
  window.shoot = async (name, html, width, height) => {
    const frame = document.createElement("iframe");
    Object.assign(frame, { width, height, srcdoc: html });
    const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
    document.body.append(frame);
    await loaded;
    frame.contentWindow.dispatchEvent(new Event("beforeprint"));
    const canvas = frame.contentDocument.querySelector("canvas");
    const probe = new OffscreenCanvas(width, height).getContext("2d");
    probe.drawImage(canvas, 0, 0);
    const pixels = new Uint32Array(probe.getImageData(0, 0, width, height).data.buffer);
    shots[name] = { pixels, width, size: [canvas.width, canvas.height] };
    frame.remove();
    return shots[name].size;
  };
  window.colorsOf = (name) => Array.from(new Set(shots[name].pixels), (pixel) => {
    const [red, green, blue, alpha] = new Uint8Array(new Uint32Array([pixel]).buffer);
    const hex = [red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("");
    return alpha === 255 ? "#" + hex : "alpha " + alpha;
  });
  window.changed = (before, after, inside = () => true) => {
    const { pixels, width } = shots[before];
    return pixels.reduce((count, pixel, index) =>
      count + (inside(index % width, Math.floor(index / width)) && pixel !== shots[after].pixels[index] ? 1 : 0), 0);
  };
})()`;
