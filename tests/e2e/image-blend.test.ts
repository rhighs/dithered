import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildEmbed, buildRenderPage } from "../../src/core/embed.ts";
import { BACKGROUND_DEFAULTS, DEFAULTS, IMAGE_BLENDS, type Params } from "../../src/core/params.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import { type CdpBrowserSession, openCdpBrowser } from "./cdp-browser.ts";
import { PIXEL_LAB } from "./pixel-lab.ts";

const PATTERNS = ["ridges", "warp", "aurora", "galaxy", "waves"] as const;

const BLENDS = IMAGE_BLENDS.map(({ id }) => id);

const COLOR_MAPS = ["ramp", "nearest"] as const;

const SIDE = 96;

type Shot = { params: Params; image: string; width?: number; height?: number };

describe.runIf(findChromeBinary() !== null)("image blend (headless Chromium)", () => {
  let browser: CdpBrowserSession;
  let photo: string;
  let half: string;
  let white: string;

  beforeAll(async () => {
    browser = await openCdpBrowser({ width: 640, height: 480 });
    await browser.navigate("about:blank");
    await browser.evaluate<void>(PIXEL_LAB);
    const sketch = (body: string): Promise<string> =>
      browser.evaluate<string>(`sketch((ctx) => { ${body} })`);
    photo = await sketch(`
      const sky = ctx.createLinearGradient(0, 0, 256, 256);
      sky.addColorStop(0, "#103080");
      sky.addColorStop(1, "#f0c080");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(60, 40, 90, 120);
      ctx.fillStyle = "#200010";
      ctx.fillRect(150, 120, 80, 110);
    `);
    half = await sketch(`
      ctx.fillStyle = "#e08030";
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = "#203060";
      ctx.fillRect(0, 128, 128, 128);
    `);
    white = await sketch(`ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 256, 256);`);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
  });

  const shoot = async (
    name: string,
    html: string,
    width = SIDE,
    height = SIDE,
  ): Promise<string> => {
    const args = [name, html, width, height].map((arg) => JSON.stringify(arg)).join(", ");
    expect(await browser.evaluate<number[]>(`shoot(${args})`), name).toEqual([width, height]);
    return name;
  };

  const render = (name: string, shot: Shot): Promise<string> => {
    const { params, image, width = SIDE, height = SIDE } = shot;
    return shoot(name, buildRenderPage(params, { width, height, image }), width, height);
  };

  const changed = (before: string, after: string, inside = "() => true"): Promise<number> =>
    browser.evaluate<number>(`changed("${before}", "${after}", ${inside})`);

  const colorsOf = (name: string): Promise<string[]> =>
    browser.evaluate<string[]>(`colorsOf("${name}")`);

  const expectPalette = async (name: string, params: Params): Promise<void> => {
    const colors = await colorsOf(name);
    expect(params.palette, name).toEqual(expect.arrayContaining(colors));
    expect(colors.length, name).toBeGreaterThan(1);
  };

  test.each(PATTERNS)(
    "every blend mode recolours an opaque image into the palette of %s",
    async (pattern) => {
      const plain: Params = { ...DEFAULTS, pattern };
      await render("plain", { params: plain, image: photo });

      for (const colorMap of COLOR_MAPS) {
        for (const imageBlend of BLENDS) {
          const params = { ...plain, imageMix: 0.65, imageBlend, colorMap };
          const name = await render(`${imageBlend}-${colorMap}`, { params, image: photo });
          await expectPalette(name, params);
          expect(await changed("plain", name), name).toBeGreaterThan(0);
        }
      }
    },
    60_000,
  );

  test("a weight of 0 leaves the pattern alone and mix at full weight shows only the image", async () => {
    for (const colorMap of COLOR_MAPS) {
      const ridges: Params = { ...DEFAULTS, pattern: "ridges", colorMap };
      await render("plain", { params: ridges, image: photo });
      const weighted = buildRenderPage(
        { ...ridges, imageMix: 0.65 },
        { width: SIDE, height: SIDE, image: photo },
      );
      await shoot("weightless", weighted.replace('"uImageMix":0.65', '"uImageMix":0'));
      expect(await changed("plain", "weightless"), colorMap).toBe(0);

      const alone: Params = { ...ridges, imageMix: 1 };
      await render("on-ridges", { params: alone, image: photo });
      await render("on-galaxy", { params: { ...alone, pattern: "galaxy" }, image: photo });
      expect(await changed("on-ridges", "on-galaxy"), colorMap).toBe(0);
      expect(await changed("plain", "on-ridges"), colorMap).toBeGreaterThan(0);
    }
  }, 60_000);

  test("the image pattern ignores the blend settings", async () => {
    const params: Params = { ...DEFAULTS, pattern: "image" };
    await render("image", { params, image: photo });
    await render("image-blend", {
      params: { ...params, imageMix: 0.5, imageBlend: "displace" },
      image: photo,
    });
    expect(await changed("image", "image-blend")).toBe(0);
  }, 60_000);

  test("transparent parts of an image show the plain pattern", async () => {
    for (const pattern of ["ridges", "waves"] as const) {
      const plain: Params = { ...DEFAULTS, pattern };
      await render("plain", { params: plain, image: half });

      for (const colorMap of COLOR_MAPS) {
        for (const imageBlend of BLENDS) {
          const params = { ...plain, imageMix: 0.65, imageBlend, colorMap };
          const name = `${pattern}-${imageBlend}-${colorMap}`;
          const clear = SIDE / 2 + (imageBlend === "displace" ? 14 : 8);
          await render(name, { params, image: half });
          await expectPalette(name, params);
          expect(await changed("plain", name, `(x) => x >= ${clear}`), name).toBe(0);
          expect(await changed("plain", name, `(x) => x < ${SIDE / 2}`), name).toBeGreaterThan(0);
        }
      }
    }
  }, 60_000);

  test("cover fills every frame at any pattern scale and contain leaves the pattern in the bars", async () => {
    const base: Params = {
      ...DEFAULTS,
      pattern: "waves",
      palette: ["#000000", "#ffffff"],
      ditherMode: "none",
      vignette: 0,
      imageMix: 1,
    };

    for (const [width, height] of [
      [96, 96],
      [72, 128],
      [128, 72],
      [144, 48],
    ] as const) {
      const size = { width, height, image: white };
      const frame = `${width}x${height}`;

      for (const [scale, imageBlend] of [
        [0.2, "mix"],
        [6, "displace"],
      ] as const) {
        const params = { ...base, scale, imageBlend, rotation: 30, twist: 1 };
        await render(frame, { ...size, params });
        expect(await colorsOf(frame), `${frame} at scale ${scale}`).toEqual(["#ffffff"]);
      }

      const side = Math.min(width, height);
      const offset = `Math.max(Math.abs(x + 0.5 - ${width / 2}), Math.abs(y + 0.5 - ${height / 2}))`;
      await render("bars", { ...size, params: { ...base, imageMix: 0 } });
      await render("contained", { ...size, params: { ...base, fit: "contain" } });
      await render("filled", { ...size, params: base });
      const outside = `(x, y) => ${offset} > ${side / 2 + 2}`;
      const inside = `(x, y) => ${offset} < ${side / 2 - 2}`;
      expect(await changed("bars", "contained", outside), frame).toBe(0);
      expect(await changed("filled", "contained", inside), frame).toBe(0);
      expect(await changed("bars", "contained"), frame).toBeGreaterThan(0);
    }
  }, 60_000);

  test("the HTML embed draws the same pixels as the PNG render page", async () => {
    const size = { width: 160, height: 96 };
    const recipes: { params: Params; image: string }[] = [
      {
        params: { ...DEFAULTS, pattern: "ridges", imageMix: 0.65, colorMap: "ramp" },
        image: photo,
      },
      {
        params: { ...BACKGROUND_DEFAULTS, cells: 48, imageMix: 0.8, imageBlend: "displace" },
        image: half,
      },
      {
        params: { ...DEFAULTS, imageMix: 0.5, imageBlend: "multiply", fit: "contain" },
        image: photo,
      },
    ];

    for (const { params, image } of recipes) {
      const embed = buildEmbed(params, { ...size, image, placement: "page" });
      await render("page", { params, image, ...size });
      await shoot("embed", `<!doctype html>${embed}`, size.width, size.height);
      expect(await changed("page", "embed"), params.imageBlend).toBe(0);
    }
  }, 60_000);
});
