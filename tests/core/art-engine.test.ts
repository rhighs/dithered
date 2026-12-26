import { describe, expect, test } from "vitest";
import { buildEmbed, buildPage, buildRenderPage } from "../../src/core/embed.ts";
import { InvalidInput } from "../../src/core/errors.ts";
import {
  BACKGROUND_DEFAULTS,
  DEFAULT_DESIGN,
  DEFAULTS,
  decode,
  encode,
  extractPalette,
  type Format,
  formatOf,
  hexToRgb,
  randomize,
  sanitize,
} from "../../src/core/params.ts";
import { applyPreset, PRESETS } from "../../src/core/presets.ts";
import { bestEffort, defined } from "../../src/core/safety.ts";
import { FRAG, VERT } from "../../src/core/shader-source.ts";
import {
  advancePhase,
  designUniforms,
  logoReach,
  pointerIn,
  stepPhase,
} from "../../src/core/shader-uniforms.ts";

describe("safety helpers", () => {
  test("defined returns non-nullish values and throws with context when absent", () => {
    expect(defined(0, "zero")).toBe(0);
    expect(defined("", "empty")).toBe("");
    expect(() => defined(undefined, "missing item")).toThrow(
      "Expected defined value: missing item",
    );
    expect(() => defined(null, "null item")).toThrow("Expected defined value: null item");
  });

  test("bestEffort returns result on success, undefined on failure, and requires a reason", () => {
    expect(bestEffort("parse json", () => JSON.parse('{"ok":true}'))).toEqual({ ok: true });
    expect(bestEffort("parse invalid json", () => JSON.parse("{"))).toBeUndefined();
    expect(() => bestEffort("   ", () => 1)).toThrow(/reason/i);
  });
});

describe("params defaults, sanitization, encoding, and randomization", () => {
  test("sanitize clamps out-of-range values and falls back on invalid enums or palettes", () => {
    const cleaned = sanitize({
      cells: 9999,
      seed: -50,
      contrast: Number.NaN,
      palette: ["#111111"],
      background: "not-a-hex",
    });

    expect(cleaned.cells).toBe(512);
    expect(cleaned.seed).toBe(0);
    expect(cleaned.contrast).toBe(DEFAULTS.contrast);
    expect(cleaned.palette).toEqual(DEFAULTS.palette);
    expect(cleaned.background).toBe(DEFAULTS.background);

    const reached = sanitize({ logoX: 4, logoY: -4 });
    expect([reached.logoX, reached.logoY]).toEqual([4, -4]);
    const clamped = sanitize({ logoX: 5, logoY: -5 });
    expect([clamped.logoX, clamped.logoY]).toEqual([4, -4]);
  });

  test("sanitize lowercases colours and wraps the palette shift below the palette length", () => {
    const mixed = sanitize({ palette: ["#ABCDEF", "#00FF7f"], background: "#ABCDEF" });
    expect(mixed.palette).toEqual(["#abcdef", "#00ff7f"]);
    expect(mixed.background).toBe("#abcdef");

    expect(DEFAULTS.palette).toHaveLength(5);
    expect(sanitize({ shift: 7 }).shift).toBe(2);
    expect(sanitize({ shift: 4 }).shift).toBe(4);
    expect(
      sanitize({ palette: DEFAULTS.palette.slice(0, 4) }, { ...DEFAULTS, shift: 4 }).shift,
    ).toBe(0);
  });

  test("formatOf clamps custom dimensions and resolves known presets", () => {
    expect(formatOf("desktop-hd")).toEqual({ id: "desktop-hd", width: 1920, height: 1080 });
    expect(formatOf("custom", { width: 4, height: 9999 })).toEqual({
      id: "custom",
      width: 16,
      height: 4096,
    });

    const withoutSize: Partial<Format> = { id: "custom" };
    expect(formatOf("custom", withoutSize)).toEqual({ id: "custom", width: 1600, height: 900 });
    expect(formatOf("custom", { width: Number.NaN, height: 300 })).toEqual({
      id: "custom",
      width: 1600,
      height: 300,
    });
    expect(formatOf("custom", { width: 300, height: Number.POSITIVE_INFINITY })).toEqual({
      id: "custom",
      width: 300,
      height: 900,
    });
  });

  test("encode and decode round-trip full designs and legacy bare avatar hashes", () => {
    const encoded = encode(DEFAULT_DESIGN);
    expect(decode(`#${encoded}`)).toEqual(DEFAULT_DESIGN);

    const legacyHash = encode({ pattern: "rings", cells: 64, seed: 7 });
    const decodedLegacy = decode(legacyHash);
    expect(decodedLegacy?.mode).toBe("avatar");
    expect(decodedLegacy?.avatar.pattern).toBe("rings");
    expect(decodedLegacy?.avatar.cells).toBe(64);

    expect(decode("not-valid-base64!!!")).toBeNull();
  });

  test("encode writes URL-safe hashes and decode also reads the standard alphabet", () => {
    const standard = (value: unknown): string =>
      Buffer.from(JSON.stringify(value)).toString("base64");
    const design = { ...DEFAULT_DESIGN, note: "~~~???>>>" };

    expect(standard(design)).toMatch(/[+/]/);
    expect(encode(design)).toMatch(/^[\w-]+$/);
    expect(decode(encode(design))).toEqual(DEFAULT_DESIGN);
    expect(decode(standard(design))).toEqual(DEFAULT_DESIGN);
  });

  test("decode accepts only plain objects and gives incomplete designs usable values", () => {
    for (const value of [[], 123, "text", true, null]) {
      expect(decode(encode(value)), JSON.stringify(value)).toBeNull();
    }

    const partial = decode(
      encode({ mode: "background", avatar: "abc", background: [1, 2], format: { id: "custom" } }),
    );
    expect(partial).toEqual({
      ...DEFAULT_DESIGN,
      mode: "background",
      format: { id: "custom", width: 1600, height: 900 },
    });
  });

  test("decode keeps every other field when one has the wrong type", () => {
    const avatar = { ...DEFAULTS, pattern: "rings", seed: 7, invert: true };
    const saved = {
      ...DEFAULT_DESIGN,
      avatar: { ...avatar, cells: "64" },
      format: { id: "custom", width: "wide", height: 300 },
    };
    const decoded = decode(encode(saved));

    expect(decoded).toEqual({
      ...DEFAULT_DESIGN,
      avatar: { ...avatar, cells: DEFAULTS.cells },
      format: { id: "custom", width: 1600, height: 300 },
    });

    const background = { ...DEFAULTS, seed: 11 };
    for (const mode of [null, 0, false, "", 5, "landing"]) {
      expect(decode(encode({ ...DEFAULT_DESIGN, mode, avatar, background }))).toEqual({
        ...DEFAULT_DESIGN,
        avatar,
        background,
      });
    }

    const legacy = decode(encode({ pattern: "nope", seed: 7, palette: "#ffffff", logo: 1 }));
    expect(legacy?.avatar).toEqual({ ...DEFAULTS, seed: 7 });
  });

  test("randomize is deterministic per seed, avoids the image pattern, and preserves kept keys", () => {
    const first = randomize(12345, { palette: ["#111111", "#eeeeee"] }, "background");
    const second = randomize(12345, { palette: ["#111111", "#eeeeee"] }, "background");

    expect(first).toEqual(second);
    expect(first.palette).toEqual(["#111111", "#eeeeee"]);
    expect(first.pattern).not.toBe("image");
    expect(first.animate).toBe(true);

    const keptImage = randomize(42, { pattern: "image", fit: "contain" }, "avatar");
    expect(keptImage.pattern).toBe("image");
    expect(keptImage.fit).toBe("contain");
    expect(keptImage.scale).toBe(1);
    expect(keptImage.warp).toBe(0);
  });

  test("extractPalette returns dominant colors ordered dark to light", () => {
    const pixels = new Uint8ClampedArray([
      250, 250, 250, 255, 255, 255, 255, 255, 10, 10, 10, 255, 0, 0, 0, 255, 255, 0, 0, 0,
    ]);
    const extracted = extractPalette(pixels, 2);

    expect(extracted).toHaveLength(2);
    expect(extracted[0]).toMatch(/^#0/);
    expect(extracted[1]).toMatch(/^#f/);
  });

  test("hexToRgb converts six-digit hex strings to unit floats", () => {
    expect(hexToRgb("#ff0080")).toEqual([1, 0, 128 / 255]);
  });
});

describe("presets, shader uniforms, and embed builders", () => {
  test("applyPreset overlays curated preset parameters over background defaults", () => {
    const preset = defined(PRESETS[0], "first preset");
    const applied = applyPreset(preset);

    expect(applied.pattern).toBe(preset.params.pattern);
    expect(applied.animate).toBe(true);
    expect(applied.drive).toBe(BACKGROUND_DEFAULTS.drive);
  });

  test("applyPreset keeps the logo of the current design, and its fit when it shows an image", () => {
    const preset = defined(PRESETS[0], "first preset");
    const logo = {
      logo: true,
      logoSize: 0.8,
      logoTone: 0.2,
      logoMix: 0.7,
      logoHalo: 0.1,
      logoColors: true,
      logoX: 0.4,
      logoY: -0.3,
    };
    const current = { ...DEFAULTS, ...logo, fit: "contain" as const };

    expect(applyPreset(preset, current)).toEqual({ ...applyPreset(preset), ...logo });
    expect(applyPreset(preset, { ...current, pattern: "image" })).toEqual({
      ...applyPreset(preset),
      ...logo,
      fit: "contain",
    });
  });

  test("shader source exports WebGL2 GLSL without comments", () => {
    expect(VERT).toContain("#version 300 es");
    expect(FRAG).toContain("#version 300 es");
    expect(FRAG).toContain("float pattern(vec2 q, vec2 p)");
    expect(FRAG).not.toContain("//");
    expect(FRAG).not.toContain("/*");
  });

  test("designUniforms and stepPhase compute expected values", () => {
    const uniforms = designUniforms({
      ...DEFAULTS,
      ditherMode: "none",
      palette: ["#000000", "#ffffff"],
    });
    expect(uniforms.f["uDither"]).toBe(0);
    expect(uniforms.i["uCount"]).toBe(2);
    expect(uniforms.v["uPal"]).toHaveLength(24);
    expect(designUniforms({ ...DEFAULTS, palette: [] }).i["uCount"]).toBe(1);

    expect(stepPhase(1.23, 0)).toBe(1.23);
    expect(stepPhase(Math.PI, 4)).toBeCloseTo(Math.PI, 6);
  });

  test("advancePhase adds travel in either direction and wraps at one turn", () => {
    const turn = Math.PI * 2;
    expect(advancePhase(1, 0.5)).toBe(1.5);
    expect(advancePhase(0.25, 0)).toBe(0.25);
    expect(advancePhase(6, 1)).toBeCloseTo(7 - turn, 12);
    expect(advancePhase(1, 3 * turn)).toBeCloseTo(1, 12);
    expect(advancePhase(0.5, -1)).toBeCloseTo(turn - 0.5, 12);
    expect(advancePhase(0.5, -1 - 2 * turn)).toBeCloseTo(turn - 0.5, 12);

    let phase = 0;
    for (let frame = 0; frame < 1000; frame++) {
      const next = advancePhase(phase, 0.1 * 4);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(turn);
      expect(Math.sin(next)).toBeCloseTo(Math.sin(phase + 0.4), 9);
      phase = next;
    }
  });

  test("pointerIn maps a point to half-frames and switches the pointer off in an unusable frame", () => {
    const frame = { left: 100, top: 50, width: 200, height: 100 };
    expect(pointerIn(frame, 200, 100)).toEqual({ x: 0, y: -0, on: 1 });
    expect(pointerIn(frame, 300, 50)).toEqual({ x: 2, y: 1, on: 1 });

    for (const broken of [
      { width: 0 },
      { height: 0 },
      { width: 0, height: 0 },
      { width: -200 },
      { width: Number.NaN },
      { height: Number.POSITIVE_INFINITY },
      { left: Number.NaN },
      { top: Number.NEGATIVE_INFINITY },
    ]) {
      expect(pointerIn({ ...frame, ...broken }, 200, 100), JSON.stringify(broken)).toEqual({
        x: 0,
        y: 0,
        on: 0,
      });
    }
  });

  test("logoReach follows the longer side up to four half-frames", () => {
    expect(logoReach(1080, 1080)).toEqual({ x: 1, y: 1 });
    expect(logoReach(1584, 396)).toEqual({ x: 4, y: 1 });
    expect(logoReach(1179, 2556)).toEqual({ x: 1, y: 2.17 });
    expect(logoReach(110, 100)).toEqual({ x: 1.1, y: 1 });
    expect(logoReach(4096, 16)).toEqual({ x: 4, y: 1 });
  });

  test("buildEmbed, buildPage, and buildRenderPage produce clean standalone HTML", () => {
    const snippet = buildEmbed(DEFAULTS, {
      placement: "inline",
      width: 512,
      height: 512,
      image: null,
    });
    expect(snippet).toMatch(/^<canvas data-dithered /);
    expect(snippet).toContain("<script>");
    expect(snippet).not.toContain("<!--");

    const demo = buildPage(snippet, "inline");
    expect(demo).toContain("<!doctype html>");
    expect(demo).toContain(snippet);

    const staticPage = buildRenderPage(
      { ...DEFAULTS, phase: 1.5, steps: 0, transparent: true, logo: true },
      { width: 320, height: 240, logo: "data:image/png;base64,AAAA" },
    );
    expect(staticPage).toContain("<!doctype html>");
    expect(staticPage).toContain("overflow:hidden");
    expect(staticPage).toContain("margin:0");
    expect(staticPage).toContain('width="320" height="240"');
    expect(staticPage).toContain('id="dither-logo"');
    expect(staticPage).toContain('"phase":1.5');
    expect(staticPage).not.toContain("requestAnimationFrame");
  });

  test("buildEmbed and buildRenderPage round sizes and reject sizes that are not finite", () => {
    const build = {
      embed: (width: number, height: number) =>
        buildEmbed(DEFAULTS, { placement: "inline", width, height, image: null }),
      static: (width: number, height: number) => buildRenderPage(DEFAULTS, { width, height }),
    };

    expect(build.embed(320.4, 0)).toContain("max-width:320px;aspect-ratio:320/1;");
    expect(build.static(320.4, 0)).toContain('width="320" height="1"');

    for (const [name, html] of Object.entries(build)) {
      for (const size of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => html(size, 64), `${name} width ${size}`).toThrow(InvalidInput);
        expect(() => html(64, size), `${name} height ${size}`).toThrow(InvalidInput);
      }
    }
  });

  test("inline data cannot close its script or open a comment", () => {
    const hostile = "</script><!-- --> \u2028 \u2029";
    const html = buildEmbed(
      { ...DEFAULTS, pattern: "image", palette: [hostile], logo: true },
      { placement: "inline", width: 64, height: 64, image: hostile, logo: hostile },
    );
    const page = buildRenderPage({ ...DEFAULTS, palette: [hostile] }, { width: 64, height: 64 });

    for (const [output, copies] of [
      [html, 3],
      [page, 1],
    ] as const) {
      expect(output.split("\\u003c/script>\\u003c!-- --\\u003e \\u2028 \\u2029")).toHaveLength(
        copies + 1,
      );
      expect(output.match(/<\/script/g)).toHaveLength(1);
      expect(output).not.toMatch(/<!--|-->|\u2028|\u2029/);
    }
  });
});
