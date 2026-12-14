import { describe, expect, test } from "vitest";
import { BACKGROUND_DEFAULTS, DEFAULT_DESIGN, DEFAULTS, decode } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import {
  clearMedia,
  createStudioState,
  describeOptions,
  exportHtml,
  exportLanding,
  getDesign,
  getLanding,
  MAX_HISTORY,
  randomizeDesign,
  setDesign,
  setLanding,
  setMedia,
  undo,
} from "../../src/core/studio-state.ts";

const ONE_PIXEL_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";

describe("studio options discovery", () => {
  test("describeOptions exposes complete art and landing catalogs", () => {
    const options = describeOptions({ appConnected: true, appUrl: "http://127.0.0.1:5199" });

    expect(options.patterns.length).toBeGreaterThanOrEqual(24);
    expect(options.presets.some((preset) => preset.id === "paper-folds")).toBe(true);
    expect(options.landing.editableRoots).toEqual([
      "page:header",
      "page:hero",
      "page:footer",
      "page:wordmark",
      "page:corner1",
      "page:corner2",
    ]);
    expect(options.params.cells).toContain("shorter output side");
    expect(options.appConnected).toBe(true);
    expect(options.appUrl).toBe("http://127.0.0.1:5199");
  });
});

describe("design operations and undo history", () => {
  test("getDesign returns initial defaults and a decodable share URL", () => {
    const state = createStudioState();
    const result = getDesign(state, { baseUrl: "http://127.0.0.1:5199/" });

    expect(result.design).toEqual(DEFAULT_DESIGN);
    expect(result.url.startsWith("http://127.0.0.1:5199/#")).toBe(true);
    expect(decode(result.url.split("#")[1] ?? "")).toEqual(DEFAULT_DESIGN);
  });

  test("setDesign patches params, applies presets, resets cleanly, and preserves immutability", () => {
    const initial = createStudioState();
    const patched = setDesign(initial, {
      mode: "background",
      preset: "badge-grid",
      format: { id: "custom", width: 128, height: 128 },
      params: { transparent: true, cells: 16 },
    });

    expect(patched.state.revision).toBe(1);
    expect(patched.state.design.mode).toBe("background");
    expect(patched.state.design.format).toEqual({ id: "custom", width: 128, height: 128 });
    expect(patched.state.design.background.pattern).toBe("checker");
    expect(patched.state.design.background.transparent).toBe(true);
    expect(patched.state.design.background.cells).toBe(16);
    expect(patched.state.history.design).toHaveLength(1);
    expect(initial.revision).toBe(0);
    expect(initial.design).toEqual(DEFAULT_DESIGN);

    const reset = setDesign(patched.state, { mode: "background", reset: true });
    expect(reset.state.design.background).toEqual(BACKGROUND_DEFAULTS);

    expect(() => setDesign(initial, { preset: "nonexistent" })).toThrow(/Unknown preset/);
  });

  test("randomizeDesign is deterministic for both explicit and implicit seeds and honors keep", () => {
    const initial = createStudioState();
    const seededA = randomizeDesign(initial, {
      mode: "avatar",
      seed: 99,
      keep: ["palette", "cells"],
    });
    const seededB = randomizeDesign(initial, {
      mode: "avatar",
      seed: 99,
      keep: ["palette", "cells"],
    });

    expect(seededA.result.design).toEqual(seededB.result.design);
    expect(seededA.result.design.avatar.palette).toEqual(DEFAULTS.palette);
    expect(seededA.result.design.avatar.cells).toBe(DEFAULTS.cells);

    const implicitA = randomizeDesign(initial);
    const implicitB = randomizeDesign(initial);
    expect(implicitA.result.design).toEqual(implicitB.result.design);

    const nextImplicit = randomizeDesign(implicitA.state);
    expect(nextImplicit.result.design).not.toEqual(implicitA.result.design);
  });

  test("undo steps backward through design history and caps history depth at MAX_HISTORY", () => {
    let state = createStudioState();

    for (let step = 1; step <= MAX_HISTORY + 5; step++) {
      state = setDesign(state, { params: { seed: step } }).state;
    }

    expect(state.history.design).toHaveLength(MAX_HISTORY);
    expect(state.design.avatar.seed).toBe(MAX_HISTORY + 5);

    const backTwo = undo(state, { target: "design", steps: 2 });
    expect("design" in backTwo.result).toBe(true);
    expect(backTwo.state.design.avatar.seed).toBe(MAX_HISTORY + 3);
    expect(backTwo.state.history.design).toHaveLength(MAX_HISTORY - 2);

    const fresh = createStudioState();
    expect(() => undo(fresh, { target: "design" })).toThrow(/Nothing to undo in the design/);
  });
});

describe("media lifecycle and HTML export", () => {
  test("setMedia stores normalized image and logo assets, updates params, and embeds them in exports", () => {
    const initial = createStudioState();
    const withImage = setMedia(initial, {
      kind: "image",
      mode: "avatar",
      data: ONE_PIXEL_PNG_BASE64,
      mime: "image/png",
      name: "pixel.png",
      fit: "contain",
      colorMap: "ramp",
      palette: ["#101010", "#f0f0f0"],
    });

    expect(withImage.state.media.image?.dataUrl).toBe(
      `data:image/png;base64,${ONE_PIXEL_PNG_BASE64}`,
    );
    expect(withImage.state.design.avatar.pattern).toBe("image");
    expect(withImage.state.design.avatar.fit).toBe("contain");
    expect(withImage.state.design.avatar.colorMap).toBe("ramp");
    expect(withImage.state.design.avatar.palette).toEqual(["#101010", "#f0f0f0"]);

    const withLogo = setMedia(withImage.state, {
      kind: "logo",
      mode: "avatar",
      dataUrl: `data:image/png;base64,${ONE_PIXEL_PNG_BASE64}`,
      name: "mark.png",
      patch: { logoSize: 0.4, logoTone: 0.8 },
    });

    expect(withLogo.state.media.logo?.name).toBe("mark.png");
    expect(withLogo.state.design.avatar.logo).toBe(true);
    expect(withLogo.state.design.avatar.logoSize).toBe(0.4);
    expect(withLogo.state.design.avatar.logoTone).toBe(0.8);

    const snippet = exportHtml(withLogo.state, { mode: "avatar", placement: "inline", width: 256 });
    expect(snippet.width).toBe(256);
    expect(snippet.height).toBe(256);
    expect(snippet.placement).toBe("inline");
    expect(snippet.html).toContain(ONE_PIXEL_PNG_BASE64);

    const demoPage = exportHtml(withLogo.state, {
      mode: "avatar",
      placement: "fill",
      page: true,
    });
    expect(demoPage.html).toContain("<!doctype html>");

    const clearedImage = clearMedia(withLogo.state, "image");
    expect(clearedImage.state.media.image).toBeNull();
    expect(clearedImage.state.media.logo?.name).toBe("mark.png");

    const clearedLogo = clearMedia(clearedImage.state, "logo");
    expect(clearedLogo.state.media.logo).toBeNull();
  });

  test("setMedia rejects invalid MIME types and malformed data URLs", () => {
    const state = createStudioState();

    expect(() =>
      setMedia(state, {
        kind: "image",
        data: ONE_PIXEL_PNG_BASE64,
        mime: "text/html",
        name: "bad.html",
      }),
    ).toThrow(/Unsupported media MIME/);

    expect(() =>
      setMedia(state, {
        kind: "logo",
        dataUrl: "data:text/plain;base64,AAAA",
        name: "bad.txt",
      }),
    ).toThrow(/valid base64-encoded image data URL/);
  });

  test("exportHtml validates output dimensions", () => {
    const state = createStudioState();
    expect(() => exportHtml(state, { width: 4, height: 4 })).toThrow(/between 8 and 4096/);
  });
});

describe("landing operations, root inspection, export, and undo", () => {
  test("setLanding, getLanding, exportLanding, and undo operate atomically over shared state", () => {
    const initial = createStudioState();
    const updated = setLanding(initial, {
      preset: "editorial",
      patch: { brand: "Northstar", headline: "Build *clear* systems" },
      sections: [
        {
          op: "add",
          layout: "text",
          patch: { headline: "Architecture", body: "One canonical core." },
        },
      ],
    });

    expect(updated.state.design.mode).toBe("background");
    expect(updated.state.design.background.pattern).toBe("folds");
    expect(updated.state.landing.brand).toBe("Northstar");
    expect(updated.state.landing.sections).toHaveLength(1);
    expect(updated.state.history.landing).toHaveLength(1);
    expect(updated.state.history.design).toHaveLength(1);
    expect(updated.result.html).toContain("Northstar");
    expect(updated.result.html).toContain("Architecture");

    const addedSectionId = defined(updated.state.landing.sections[0], "added section").id;
    const rootResult = getLanding(updated.state, { section: addedSectionId });
    expect("section" in rootResult).toBe(true);
    if ("section" in rootResult) {
      expect(rootResult.section.id).toBe(addedSectionId);
      expect(rootResult.section.html).toContain("One canonical core.");
    }

    const fullResult = getLanding(updated.state);
    expect("landing" in fullResult).toBe(true);
    if ("landing" in fullResult) {
      expect(fullResult.landing.brand).toBe("Northstar");
      expect(fullResult.background.pattern).toBe("folds");
    }

    const exported = exportLanding(updated.state, { editor: true });
    expect(exported.html).toContain("dither-editor-bar");

    expect(() =>
      setLanding(updated.state, {
        patch: { brand: "Broken" },
        sections: [{ op: "remove", id: "does-not-exist" }],
      }),
    ).toThrow(/Unknown section/);

    const undone = undo(updated.state, { target: "landing" });
    expect("landing" in undone.result).toBe(true);
    expect(undone.state.landing.brand).toBe("Studio");
    expect(undone.state.landing.sections).toHaveLength(0);

    expect(() => undo(initial, { target: "landing" })).toThrow(/Nothing to undo in the landing/);
  });
});
