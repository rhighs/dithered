import { afterEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_DESIGN, DEFAULTS } from "../../src/core/params.ts";
import { createStudioState } from "../../src/core/studio-state.ts";
import {
  bridgeWebSocketUrl,
  isDitheredHealthPayload,
  nextRetryDelay,
  probeSameOriginBridge,
} from "../../src/web/bridge.ts";
import { handleBridgeRequest } from "../../src/web/bridge-request.ts";
import { historyKeyLabels } from "../../src/web/shortcuts.ts";
import {
  buildPatternTiles,
  buildVariations,
  isDeepEqual,
  LOGO_KEY,
  nativeAvatarSide,
  outputSizeFor,
  readStoredLogo,
  sameStill,
} from "../../src/web/studio-persistence.ts";

describe("same-origin bridge probe and URL helpers", () => {
  test("derives same-origin WebSocket URLs and ignores non-HTTP origins", () => {
    expect(bridgeWebSocketUrl({ protocol: "http:", host: "127.0.0.1:5199" })).toBe(
      "ws://127.0.0.1:5199/ws",
    );
    expect(bridgeWebSocketUrl({ protocol: "https:", host: "studio.example.com" })).toBe(
      "wss://studio.example.com/ws",
    );
    expect(bridgeWebSocketUrl({ protocol: "file:", host: "" })).toBeNull();
  });

  test("validates dithered health responses and stays offline on static hosts", async () => {
    expect(isDitheredHealthPayload({ app: "dithered", ok: true })).toBe(true);
    expect(isDitheredHealthPayload({ app: "other", ok: true })).toBe(false);
    expect(isDitheredHealthPayload(null)).toBe(false);

    const serverFetch = (async () =>
      new Response(JSON.stringify({ app: "dithered", ok: true, tabs: 0 }), {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      })) as typeof fetch;

    const staticSpaFetch = (async () =>
      new Response("<!doctype html><html></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      })) as typeof fetch;

    const missingFetch = (async () => new Response("Not found", { status: 404 })) as typeof fetch;

    expect(await probeSameOriginBridge(serverFetch)).toBe(true);
    expect(await probeSameOriginBridge(staticSpaFetch)).toBe(false);
    expect(await probeSameOriginBridge(missingFetch)).toBe(false);
  });

  test("doubles the reconnect delay up to a 30 second ceiling", () => {
    expect([2000, 4000, 8000, 16_000, 30_000].map(nextRetryDelay)).toEqual([
      4000, 8000, 16_000, 30_000, 30_000,
    ]);
  });
});

describe("studio persistence and art derivation helpers", () => {
  test("computes avatar native export dimensions and deterministic variations", () => {
    expect(nativeAvatarSide({ ...DEFAULTS, cells: 64, cellStyle: "square" })).toBe(64);
    expect(nativeAvatarSide({ ...DEFAULTS, cells: 32, cellStyle: "ascii", cellGap: 0 })).toBe(256);
    expect(outputSizeFor(DEFAULT_DESIGN, "512")).toEqual({ width: 512, height: 512 });
    expect(outputSizeFor({ ...DEFAULT_DESIGN, mode: "background" }, "512")).toEqual({
      width: DEFAULT_DESIGN.format.width,
      height: DEFAULT_DESIGN.format.height,
    });

    const tiles = buildPatternTiles(DEFAULTS);
    expect(tiles[0]?.id).toBe("image");
    expect(buildVariations(DEFAULTS, "avatar", 1)).toHaveLength(8);
  });

  test("keeps the logo in every variation and the fit in variations of an image", () => {
    const logo = { logo: true, logoSize: 0.8, logoTone: 0.2, logoX: 0.4 };
    const image = { ...DEFAULTS, ...logo, pattern: "image" as const, fit: "contain" as const };
    const variations = buildVariations(image, "avatar", 1);

    expect(variations).toHaveLength(8);
    for (const { params } of variations) {
      expect(params).toMatchObject({ ...logo, fit: "contain" });
    }
    expect(variations.some(({ params }) => params.pattern === "image")).toBe(true);
  });

  test("variations roll both colour maps for the image pattern and keep a blend whole", () => {
    const blend = {
      imageMix: 0.4,
      imageBlend: "screen",
      fit: "contain",
      colorMap: "ramp",
    } as const;
    const rolls = (pattern: "image" | "ridges") =>
      [1, 2, 3]
        .flatMap((seed) => buildVariations({ ...DEFAULTS, ...blend, pattern }, "avatar", seed))
        .map(({ params }) => params);

    const images = rolls("image").filter(({ pattern }) => pattern === "image");
    expect(new Set(images.map(({ colorMap }) => colorMap))).toEqual(new Set(["nearest", "ramp"]));
    expect(new Set(images.map(({ fit }) => fit))).toEqual(new Set(["contain"]));

    for (const params of rolls("ridges")) {
      expect(params).toMatchObject(blend);
      expect(params.pattern).not.toBe("image");
    }
  });

  test("keeps variation ids per slot and builds them from still fields only", () => {
    const first = buildVariations(DEFAULTS, "avatar", 1);
    const rerolled = buildVariations(DEFAULTS, "avatar", 2);
    expect(new Set(first.map(({ id }) => id)).size).toBe(8);
    expect(rerolled.map(({ id }) => id)).toEqual(first.map(({ id }) => id));
    expect(rerolled).not.toEqual(first);
    expect(buildVariations({ ...DEFAULTS, scale: 3 }, "avatar", 1)).toEqual(first);
  });

  test("sameStill ignores motion and pointer fields and notices every other change", () => {
    const moving = {
      ...DEFAULTS,
      palette: [...DEFAULTS.palette],
      animate: !DEFAULTS.animate,
      drive: "scroll" as const,
      speed: 4,
      interact: "ripple" as const,
      interactRadius: 2,
      interactStrength: 3,
      interactEase: 0,
    };
    expect(sameStill(DEFAULTS, moving)).toBe(true);
    expect(sameStill(moving, DEFAULTS)).toBe(true);

    for (const change of [
      { scale: 3 },
      { phase: 1 },
      { steps: 4 },
      { ditherMotion: "flow" as const },
      { palette: ["#000000", "#ffffff"] },
    ]) {
      expect(sameStill(DEFAULTS, { ...moving, ...change }), JSON.stringify(change)).toBe(false);
    }
  });

  test("awaits media readiness barrier in handleBridgeRequest before rendering", async () => {
    let mediaReadyAwaited = false;
    const state = createStudioState();

    await expect(
      handleBridgeRequest(
        {
          type: "render_video",
          mode: "avatar",
          width: 64,
          height: 64,
          format: "webm",
          seconds: 2,
          fps: 24,
          cycles: 1,
        },
        { progress: () => undefined, detail: () => undefined },
        {
          getState: () => state,
          whenMediaReady: async () => {
            mediaReadyAwaited = true;
            throw new Error("media-barrier-reached");
          },
        },
      ),
    ).rejects.toThrow("media-barrier-reached");

    expect(mediaReadyAwaited).toBe(true);
  });

  test("names the undo and redo keys after the platform", () => {
    for (const platform of ["MacIntel", "iPhone", "iPad"]) {
      expect(historyKeyLabels(platform), platform).toEqual({ undo: "⌘Z", redo: "⇧⌘Z" });
    }
    for (const platform of ["Win32", "Linux x86_64", ""]) {
      expect(historyKeyLabels(platform), platform).toEqual({
        undo: "Ctrl+Z",
        redo: "Ctrl+Shift+Z",
      });
    }
  });

  test("compares designs structurally independent of key order", () => {
    const reordered = Object.fromEntries(Object.entries(DEFAULT_DESIGN).reverse());
    expect(isDeepEqual(DEFAULT_DESIGN, reordered)).toBe(true);
    expect(isDeepEqual(DEFAULT_DESIGN, { ...reordered, mode: "background" })).toBe(false);
    expect(isDeepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(isDeepEqual([1, { x: 2 }], [1, { x: 2 }])).toBe(true);
    expect(isDeepEqual([1, { x: 2 }], [1, { x: 3 }])).toBe(false);
  });
});

describe("saved logo", () => {
  const store = (text: string | null): void => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => (key === LOGO_KEY ? text : null),
    });
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("reads a base64 image data URL as a media asset", () => {
    const url = "data:image/webp;base64,AAAA";
    store(JSON.stringify({ name: "mark.png", url }));
    expect(readStoredLogo()).toEqual({
      data: "AAAA",
      mime: "image/webp",
      name: "mark.png",
      dataUrl: url,
    });

    store(JSON.stringify({ url }));
    expect(readStoredLogo()?.name).toBe("logo");
  });

  test.each([
    ["an http URL", JSON.stringify({ name: "x", url: "http://example.com/logo.png" })],
    ["a relative path", JSON.stringify({ name: "x", url: "/logo.png" })],
    ["a data URL that is not an image", JSON.stringify({ url: "data:text/html;base64,AAAA" })],
    ["a data URL without base64", JSON.stringify({ url: "data:image/svg+xml,<svg/>" })],
    ["a URL that is not a string", JSON.stringify({ name: 1, url: 5 })],
    ["a missing URL", JSON.stringify({ name: "x" })],
    ["malformed JSON", "{"],
    ["a JSON null", "null"],
    ["nothing", null],
  ])("ignores %s", (_name, text) => {
    store(text);
    expect(readStoredLogo()).toBeNull();
  });

  test("ignores blocked storage", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(readStoredLogo()).toBeNull();
  });
});
