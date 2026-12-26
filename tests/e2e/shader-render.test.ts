import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { buildEmbed, buildPage } from "../../src/core/embed.ts";
import { BACKGROUND_DEFAULTS, DEFAULTS, DITHERS, type Params } from "../../src/core/params.ts";
import { type DesignUniforms, designUniforms } from "../../src/core/shader-uniforms.ts";
import { HttpBackend } from "../../src/server/backend.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { startDitheredServer } from "../../src/server/http.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { DIST_DIR, makeTempDir, removeTempDirs, startStaticSpaServer, waitFor } from "./harness.ts";
import { SHADER_LAB } from "./shader-lab.ts";

const INK = ["#000000", "#ffffff"];

const GREYS = ["#000000", "#404040", "#808080", "#c0c0c0", "#ffffff"];

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const DITHER_IDS = DITHERS.map((entry) => entry.id).filter((id) => id !== "none");

function flat(level: number, overrides: Partial<Params> = {}): DesignUniforms {
  return designUniforms({
    ...DEFAULTS,
    pattern: "linear",
    cells: 96,
    contrast: 0,
    bias: level - 0.5,
    vignette: 0,
    warp: 0,
    palette: INK,
    ...overrides,
  });
}

function call(name: string, ...args: readonly unknown[]): string {
  return `${name}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`;
}

describe.runIf(findChromeBinary() !== null)("shader rendering (headless Chromium)", () => {
  const tempDirs: string[] = [];
  const cleanups: (() => Promise<void>)[] = [];
  let lab: CdpBrowserSession;

  beforeAll(async () => {
    lab = await openCdpBrowser({ width: 800, height: 600 });
    await lab.navigate("data:text/html,<body></body>");
    await lab.evaluate<void>(SHADER_LAB);
  }, 60_000);

  const shadesOf = async (reds: string): Promise<number[]> =>
    await lab.evaluate<number[]>(`Array.from(new Set(${reds}))`);

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }

    await removeTempDirs(tempDirs);
  });

  afterAll(async () => {
    await lab.close();
  });

  test("lights half of a flat brightness sweep in every dither mode and keeps black and white solid", async () => {
    const levels = Array.from({ length: 64 }, (_, i) => (i + 0.5) / 64);

    for (const ditherMode of DITHER_IDS) {
      const sweep = levels.map((level) => flat(level, { ditherMode }));
      const lit = await lab.evaluate<number>(
        `${JSON.stringify(sweep)}.reduce((sum, item) => sum + mean(draw(item, 96, 96)), 0) / 64`,
      );
      expect(Math.abs(lit - 0.5), ditherMode).toBeLessThan(0.01);

      const ends = await lab.evaluate<number[]>(
        `${JSON.stringify([flat(0, { ditherMode }), flat(1, { ditherMode })])}.map((item) => mean(draw(item, 96, 96)))`,
      );
      expect(ends, ditherMode).toEqual([0, 1]);
    }
  }, 60_000);

  test("repeats bayer2 every two rows down a 4096 pixel canvas", async () => {
    const mismatches = await lab.evaluate<number>(`(() => {
      const reds = ${call("draw", flat(0.5, { cells: 8, ditherMode: "bayer2" }), 8, 4096)};
      return reds.reduce((sum, red, index) => sum + (red === reds[index % 16] ? 0 : 1), 0);
    })()`);
    expect(mismatches).toBe(0);
  });

  test("keeps an empty palette and extreme gamma inside the palette", async () => {
    for (const pattern of ["image", "noise"] as const) {
      const uniforms = designUniforms({
        ...DEFAULTS,
        pattern,
        shift: 3,
        background: "#404040",
        palette: GREYS.slice(1),
      });
      const empty = { ...uniforms, i: { ...uniforms.i, uCount: 0 } };
      expect(await shadesOf(call("draw", empty, 64, 64)), pattern).toEqual([64]);
    }

    const dark = flat(0, { gamma: 0.1, ditherMode: "none", palette: GREYS });
    expect(await shadesOf(call("draw", dark, 64, 64))).toEqual([0]);
  });

  test("adds an eighth octave to noise and ridges", async () => {
    for (const pattern of ["noise", "ridges"] as const) {
      const [seven, eight] = [7, 8].map((detail) =>
        call("draw", designUniforms({ ...DEFAULTS, pattern, detail, cells: 256 }), 256, 256),
      );
      expect(await lab.evaluate<number>(`changed(${seven}, ${eight})`), pattern).toBeGreaterThan(0);
    }
  });

  test("carries flow motion across the loop boundary as one more diagonal step", async () => {
    for (const ditherMode of ["ign", "white", "bayer8", "cross"] as const) {
      for (const ditherSpeed of [1, 3]) {
        const uniforms = flat(0.5, { ditherMode, ditherMotion: "flow", ditherSpeed });
        const drift = await lab.evaluate<number[]>(`(() => {
          const steps = ${48 * ditherSpeed};
          const frame = (step) => draw(${JSON.stringify(uniforms)}, 160, 96, (Math.PI * 2 * (step + 0.5)) / steps);
          const mismatches = (before, after) => {
            let count = 0;
            for (let y = 1; y < 96; y++) {
              for (let x = 0; x < 159; x++) {
                if (after[y * 160 + x] !== before[(y - 1) * 160 + x + 1]) count++;
              }
            }
            return count;
          };
          return [mismatches(frame(10), frame(11)), mismatches(frame(steps - 1), frame(0))];
        })()`);
        expect(drift, `${ditherMode} at speed ${ditherSpeed}`).toEqual([0, 0]);
      }
    }
  });

  test("changes about as many pixels at the loop boundary as in the next step for flowing patterns", async () => {
    const smooth = { ...BACKGROUND_DEFAULTS, ditherMode: "ign", scale: 1, warp: 0 } as const;
    const flowing = [
      { ...smooth, pattern: "folds", detail: 5, bias: -0.18, gamma: 1.9, speed: 0.05 },
      { ...smooth, pattern: "galaxy", detail: 6, contrast: 1.1, speed: 0.08 },
      { ...smooth, pattern: "horizon", detail: 5, speed: 0.06 },
    ] as const;

    for (const params of flowing) {
      const [inside, boundary] = await lab.evaluate<[number, number]>(`(() => {
        const frame = (step) => draw(${JSON.stringify(designUniforms(params))}, 320, 180, (Math.PI * 2 * (step + 0.5)) / 48);
        return [changed(frame(0), frame(1)), changed(frame(47), frame(0))];
      })()`);
      expect(params.ditherMotion).toBe("flow");
      expect(inside).toBeGreaterThan(0);
      expect(boundary, params.pattern).toBeLessThanOrEqual(inside * 1.25);
    }
  });

  test("keeps a logo's own light side brighter than its dark side at every tone", async () => {
    for (const logoTone of [0, 0.25, 0.5, 0.75, 1]) {
      const uniforms = flat(0.5, {
        logo: true,
        logoColors: true,
        logoHalo: 0,
        logoSize: 1,
        logoTone,
      });
      const [light, dark] = await lab.evaluate<[number, number]>(`(() => {
        const reds = ${call("draw", uniforms, 96, 96, 0, "split")};
        return [mean(reds.filter((_, i) => i % 96 < 44)), mean(reds.filter((_, i) => i % 96 > 51))];
      })()`);
      expect(light - dark, `tone ${logoTone}`).toBeGreaterThan(0.4);
    }
  });

  test("fades the halo with logoMix and joins it around thin lines", async () => {
    const logo = { logo: true, logoHalo: 1, logoSize: 1.4 };
    const hidden = designUniforms({ ...BACKGROUND_DEFAULTS, ...logo, logoMix: 0 });
    expect(
      await lab.evaluate<number>(
        `changed(${call("draw", hidden, 240, 240, 0, "line")}, ${call("draw", hidden, 240, 240)})`,
      ),
    ).toBe(0);

    for (const cells of [240, 512]) {
      const uniforms = flat(0, {
        ...logo,
        cells,
        logoTone: 0.25,
        ditherMode: "none",
        palette: GREYS,
      });
      const regions = await lab.evaluate<number>(`(() => {
        const size = ${cells};
        const reds = ${call("draw", uniforms, cells, cells, 0, "line")};
        let count = 0;
        reds.forEach((red, start) => {
          if (red === 0) return;
          count++;
          const queue = [start];
          reds[start] = 0;
          while (queue.length > 0) {
            const index = queue.pop();
            const x = index % size;
            const next = [index - size, index + size];
            if (x > 0) next.push(index - 1);
            if (x < size - 1) next.push(index + 1);
            for (const entry of next) {
              if (reds[entry] > 0) {
                reds[entry] = 0;
                queue.push(entry);
              }
            }
          }
        });
        return count;
      })()`);
      expect(regions, `${cells} cells`).toBe(1);
    }
  });

  test("keeps aurora bands in the top and bottom tenth of a phone format", async () => {
    const uniforms = designUniforms({
      ...BACKGROUND_DEFAULTS,
      ditherMode: "none",
      palette: GREYS,
    });
    const shades = await lab.evaluate<number[]>(`(() => {
      const reds = ${call("draw", uniforms, 1179, 2556)};
      const tenth = 1179 * 255;
      return [reds.slice(0, tenth), reds.slice(-tenth)].map((part) => new Set(part).size);
    })()`);
    expect(Math.min(...shades)).toBeGreaterThan(1);
  });

  test("paints an exported embed page without errors", async () => {
    const dir = await makeTempDir("dithered-e2e-embed-");
    tempDirs.push(dir);
    const file = join(dir, "embed.html");
    const snippet = buildEmbed(BACKGROUND_DEFAULTS, {
      placement: "inline",
      width: 640,
      height: 360,
      image: null,
    });
    await writeFile(file, buildPage(snippet, "inline"));

    const browser = await openCdpBrowser({ width: 800, height: 600 });
    cleanups.push(() => browser.close());
    await browser.navigate(pathToFileURL(file).href);

    const colors = await browser.evaluate<number>(`(() => {
      window.dispatchEvent(new Event("beforeprint"));
      const probe = new OffscreenCanvas(64, 64).getContext("2d");
      probe.drawImage(document.querySelector("canvas"), 0, 0, 64, 64);
      return new Set(new Uint32Array(probe.getImageData(0, 0, 64, 64).data.buffer)).size;
    })()`);
    expect(colors).toBeGreaterThan(1);
    expect(browser.errors()).toEqual({ consoleErrors: [], pageErrors: [] });
  });

  test("keeps the palette when an image has fewer than two colours", async () => {
    const spa = await startStaticSpaServer();
    cleanups.push(() => spa.close());
    const browser = await openCdpBrowser({ width: 1440, height: 900 });
    cleanups.push(() => browser.close());
    await browser.navigate(spa.url);

    const paletteAfter = async (name: string, fills: readonly string[]): Promise<string[]> => {
      await browser.evaluate<void>(`(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext("2d");
        ${JSON.stringify(fills)}.forEach((fill, index) => {
          ctx.fillStyle = fill;
          ctx.fillRect(index * 32, 0, 64, 64);
        });
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([blob], "${name}.png", { type: "image/png" }));
        document.body.dispatchEvent(new DragEvent("drop", {
          bubbles: true, cancelable: true, clientX: 10, clientY: 10, dataTransfer,
        }));
      })()`);
      await toastWith(`Dithering ${name}.png`);
      await browser.evaluate<void>(
        `Array.from(document.querySelectorAll("button")).find((button) => button.textContent?.includes("From image")).click()`,
      );
      return await browser.evaluate<string[]>(`new Promise((resolve) => setTimeout(() => resolve(
        Array.from(document.querySelectorAll('input[aria-label^="Colour "]')).map((input) => input.value),
      ), 100))`);
    };
    const toastWith = async (text: string): Promise<string> =>
      await waitFor(async () => {
        const shown = await browser.evaluate<string>(
          `document.querySelector('[role="status"]')?.textContent ?? ""`,
        );
        return shown.includes(text) ? shown : null;
      });

    expect(
      await waitFor(() =>
        browser.evaluate<boolean>(
          `Boolean(document.querySelector('input[aria-label^="Colour "]'))`,
        ),
      ),
    ).toBe(true);
    expect(await paletteAfter("solid", ["#336699"])).toEqual(DEFAULTS.palette);
    await toastWith("fewer than two colours");
    expect(await paletteAfter("clear", [])).toEqual(DEFAULTS.palette);
    await toastWith("fewer than two colours");
    expect(await paletteAfter("pair", ["#000080", "#ffff00"])).toEqual(["#000080", "#ffff00"]);
    expect(browser.errors().pageErrors).toEqual([]);
  }, 60_000);

  test("widens the logo position sliders with the output format", async () => {
    const dir = await makeTempDir("dithered-e2e-reach-");
    tempDirs.push(dir);
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
      distDir: DIST_DIR,
    });
    cleanups.push(() => server.close());
    const api = new HttpBackend(server.url);
    await api.loadLogo({ data: PNG_1X1, mime: "image/png", name: "dot.png" });

    const browser = await openCdpBrowser({ width: 1440, height: 900 });
    cleanups.push(() => browser.close());
    await browser.navigate(server.url);

    const slidersReach = async (reach: readonly string[]): Promise<boolean> =>
      await waitFor(async () => {
        const maxima = await browser.evaluate<string[]>(`["X", "Y"].map((name) => {
          const section = Array.from(document.querySelectorAll("details")).find((entry) => entry.textContent?.startsWith("Logo"));
          const label = Array.from(section?.querySelectorAll("label") ?? []).find((entry) => entry.textContent === name);
          return label?.control?.max ?? "";
        })`);
        return maxima.join() === reach.join();
      });

    expect(await slidersReach(["1", "1"])).toBe(true);
    await api.setDesign({ mode: "background", format: { id: "linkedin" } });
    expect(await slidersReach(["4", "1"])).toBe(true);
    await api.setDesign({ format: { id: "iphone" } });
    expect(await slidersReach(["1", "2.17"])).toBe(true);
  }, 60_000);
});
