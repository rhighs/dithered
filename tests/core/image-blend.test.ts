import { describe, expect, test } from "vitest";
import { buildEmbed, buildRenderPage } from "../../src/core/embed.ts";
import {
  blendWithPattern,
  imageOnly,
  isImageAlone,
  paramsWithImage,
} from "../../src/core/image-blend.ts";
import { describeOptions } from "../../src/core/options.ts";
import {
  BACKGROUND_DEFAULTS,
  carriedParams,
  DEFAULT_DESIGN,
  DEFAULTS,
  decode,
  designFrom,
  encode,
  IMAGE_BLENDS,
  IMAGE_NEUTRAL,
  type Params,
  randomize,
  sanitize,
  usesImage,
} from "../../src/core/params.ts";
import { designUniforms } from "../../src/core/shader-uniforms.ts";

const RIDGES: Params = {
  ...DEFAULTS,
  pattern: "ridges",
  warp: 0.7,
  palette: ["#101010", "#f0f0f0"],
};

const BLENDED: Params = {
  ...RIDGES,
  imageMix: 0.4,
  imageBlend: "screen",
  fit: "contain",
  colorMap: "nearest",
};

const IMAGE = "data:image/png;base64,QUJD";

describe("image blend parameters", () => {
  test("sanitize clamps imageMix and keeps every blend mode", () => {
    expect([-1, 0.35, 7].map((imageMix) => sanitize({ imageMix }).imageMix)).toEqual([0, 0.35, 1]);
    expect(sanitize({ imageMix: Number.NaN }).imageMix).toBe(0);

    for (const { id } of IMAGE_BLENDS) {
      expect(sanitize({ imageBlend: id }).imageBlend).toBe(id);
    }
  });

  test("saved designs without the fields or with invalid ones decode to the defaults", () => {
    const { imageMix: _mix, imageBlend: _blend, ...older } = RIDGES;
    const saved = {
      ...DEFAULT_DESIGN,
      avatar: older,
      background: { ...older, imageMix: "half", imageBlend: "dodge" },
    };

    for (const design of [decode(encode(saved)), designFrom(saved)]) {
      expect(design).toEqual({ ...DEFAULT_DESIGN, avatar: RIDGES, background: RIDGES });
    }

    const blended = { ...DEFAULT_DESIGN, avatar: BLENDED };
    expect(decode(encode(blended))).toEqual(blended);
  });

  test("designUniforms carries the weight and the position of the blend mode", () => {
    for (const [index, { id }] of IMAGE_BLENDS.entries()) {
      const { f, i } = designUniforms({ ...BLENDED, imageBlend: id });
      expect([f["uImageMix"], i["uImageBlend"]]).toEqual([0.4, index]);
    }
  });

  test("describeOptions lists the blend modes and both parameters", () => {
    const options = describeOptions();
    expect(options.imageBlends.map(({ id }) => id)).toEqual([
      "mix",
      "overlay",
      "multiply",
      "screen",
      "displace",
    ]);
    expect(options.params.imageMix).toContain("0 pattern only");
    expect(options.params.imageBlend).toContain("displace");
  });

  test("randomize starts without a blend and keeps the settings of an active one", () => {
    for (let seed = 0; seed < 40; seed++) {
      expect(randomize(seed)).toMatchObject({ imageMix: 0, imageBlend: "mix" });
      const kept = randomize(seed, carriedParams(BLENDED));
      expect(kept).toMatchObject({
        imageMix: 0.4,
        imageBlend: "screen",
        fit: "contain",
        colorMap: "nearest",
      });
      expect(kept.pattern).not.toBe("image");
    }
  });

  test("the image pattern carries only the fit, so rolls use both colour maps", () => {
    const image: Params = { ...BLENDED, pattern: "image" };
    expect(carriedParams(image)).toEqual({ ...carriedParams(RIDGES), fit: "contain" });

    const rolls = Array.from({ length: 20 }, (_, seed) =>
      randomize(seed, { pattern: "image", ...carriedParams(image) }),
    );
    expect(new Set(rolls.map(({ colorMap }) => colorMap))).toEqual(new Set(["nearest", "ramp"]));
    expect(new Set(rolls.map(({ fit }) => fit))).toEqual(new Set(["contain"]));
  });
});

describe("loading an image into a design", () => {
  test("keeps a procedural pattern and starts the first blend at 65 percent on the ramp", () => {
    expect(paramsWithImage(RIDGES, {})).toEqual({ ...RIDGES, imageMix: 0.65, colorMap: "ramp" });
    expect(paramsWithImage(BLENDED, {})).toEqual(BLENDED);
    expect(paramsWithImage(BLENDED, { palette: ["#000000", "#ff0000"] })).toEqual({
      ...BLENDED,
      palette: ["#000000", "#ff0000"],
    });

    const explicit = {
      imageMix: 0.2,
      imageBlend: "multiply",
      fit: "contain",
      colorMap: "nearest",
    } as const;
    expect(paramsWithImage(RIDGES, explicit)).toEqual({ ...RIDGES, ...explicit });
  });

  test("resets framing and tone when the design uses or asks for the image pattern", () => {
    const image: Params = { ...RIDGES, pattern: "image" };
    const neutral = { ...RIDGES, ...IMAGE_NEUTRAL };
    expect(paramsWithImage(image, { fit: "contain" })).toEqual({ ...neutral, fit: "contain" });
    expect(paramsWithImage(RIDGES, { pattern: "image" })).toEqual(neutral);
  });

  test("switches between the blend and the image alone without losing the pattern", () => {
    const alone = imageOnly(BLENDED);
    expect(alone).toEqual({ ...BLENDED, imageMix: 1, imageBlend: "mix" });
    expect([BLENDED, alone, { ...alone, imageBlend: "screen" as const }].map(isImageAlone)).toEqual(
      [false, true, false],
    );

    expect(blendWithPattern(alone, "avatar")).toEqual({ ...alone, imageMix: 0.65 });
    expect(blendWithPattern(BLENDED, "avatar")).toEqual(BLENDED);
    expect(blendWithPattern(RIDGES, "avatar")).toEqual({ ...RIDGES, imageMix: 0.65 });

    const image: Params = { ...BLENDED, pattern: "image" };
    expect(isImageAlone(image)).toBe(true);
    expect(imageOnly(image)).toBe(image);
    expect(blendWithPattern(image, "avatar")).toMatchObject({ pattern: "warp", imageMix: 0.65 });
    expect(blendWithPattern(image, "background").pattern).toBe(BACKGROUND_DEFAULTS.pattern);
  });

  test("exports carry the image only when the design shows it", () => {
    const size = { width: 64, height: 64, image: IMAGE };

    for (const [params, shown] of [
      [RIDGES, false],
      [BLENDED, true],
      [{ ...RIDGES, pattern: "image" }, true],
    ] satisfies [Params, boolean][]) {
      expect(usesImage(params)).toBe(shown);
      expect(buildRenderPage(params, size).includes(IMAGE)).toBe(shown);
      expect(buildEmbed(params, { ...size, placement: "inline" }).includes(IMAGE)).toBe(shown);
    }

    const embed = buildEmbed(BLENDED, { ...size, placement: "inline" });
    expect(embed).toContain('"uImageMix":0.4');
    expect(embed).toContain('"uImageBlend":3');
  });
});
