import { describe, expect, test } from "vitest";
import { LANDING_DEFAULTS, patchLanding } from "../../src/core/landing/index.ts";
import { DEFAULT_DESIGN, DEFAULTS } from "../../src/core/params.ts";
import { createStudioState } from "../../src/core/studio-state.ts";
import {
  bridgeWebSocketUrl,
  isDitheredHealthPayload,
  probeSameOriginBridge,
} from "../../src/web/bridge.ts";
import {
  describeDesignChanges,
  describeLandingChanges,
  describeRequest,
} from "../../src/web/bridge-describe.ts";
import { handleBridgeRequest } from "../../src/web/bridge-request.ts";
import { parsePreviewFrameMessage } from "../../src/web/stage/landing-editor.ts";
import {
  buildPatternTiles,
  buildVariations,
  isDeepEqual,
  nativeAvatarSide,
  outputSizeFor,
} from "../../src/web/studio-persistence.ts";
import { buildIsolatedPreviewDocument } from "../../src/web/use-studio-exports.ts";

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
});

describe("web bridge descriptions and preview frame parsing", () => {
  test("summarizes design, landing, and request updates", () => {
    expect(
      describeRequest({ type: "render_video", format: "mp4", seconds: 4, fps: 30, cycles: 1 }),
    ).toBe("Encoding MP4");

    const nextDesign = {
      ...DEFAULT_DESIGN,
      avatar: { ...DEFAULT_DESIGN.avatar, seed: (DEFAULT_DESIGN.avatar.seed + 7) % 1000 },
    };
    expect(describeDesignChanges(DEFAULT_DESIGN, nextDesign)).toContain("seed");

    const nextLanding = {
      ...LANDING_DEFAULTS,
      headline: "Fresh Headline",
    };
    expect(describeLandingChanges(LANDING_DEFAULTS, nextLanding)).toContain("headline");
  });

  test("parses valid preview frame messages and rejects malformed payloads", () => {
    expect(parsePreviewFrameMessage({ dither: "preview-ready" })).toEqual({ kind: "ready" });
    expect(parsePreviewFrameMessage({ dither: "preview-scroll", x: 10, y: 240 })).toEqual({
      kind: "scroll",
      x: 10,
      y: 240,
    });
    expect(parsePreviewFrameMessage({ dither: "preview-scroll", x: Number.NaN, y: 0 })).toBeNull();
    expect(parsePreviewFrameMessage({ dither: "section-select", id: "sec-1" })).toEqual({
      kind: "section-select",
      id: "sec-1",
    });
    expect(parsePreviewFrameMessage("invalid")).toBeNull();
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

  test("wraps standalone landing previews in an isolated sandboxed iframe document", () => {
    const doc = buildIsolatedPreviewDocument(
      '<html><body><script>alert("x")</script></body></html>',
      'My "Title"',
    );
    expect(doc).toContain('sandbox="allow-scripts allow-popups"');
    expect(doc).toContain("srcdoc=");
    expect(doc).not.toContain('<script>alert("x")</script>');
    expect(doc).toContain("My &#34;Title&#34;");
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
          applyNextState: () => undefined,
          outputSize: () => ({ width: 64, height: 64 }),
          baseUrl: () => "http://127.0.0.1:5199",
          acceptImageBlob: async () => state.design,
          acceptLogoBlob: async () => state.design,
          clearImage: () => undefined,
          clearLogo: () => undefined,
          setLandingOn: () => undefined,
          setSelectedSection: () => undefined,
          clearSelectedElement: () => undefined,
          whenMediaReady: async () => {
            mediaReadyAwaited = true;
            throw new Error("media-barrier-reached");
          },
        },
      ),
    ).rejects.toThrow("media-barrier-reached");

    expect(mediaReadyAwaited).toBe(true);
  });

  test("compares landing snapshots structurally independent of key order", () => {
    const normalized = patchLanding(LANDING_DEFAULTS, LANDING_DEFAULTS);
    expect(isDeepEqual(LANDING_DEFAULTS, normalized)).toBe(true);
    expect(isDeepEqual(LANDING_DEFAULTS, { ...normalized, headline: "Changed" })).toBe(false);
    expect(isDeepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(isDeepEqual([1, { x: 2 }], [1, { x: 2 }])).toBe(true);
    expect(isDeepEqual([1, { x: 2 }], [1, { x: 3 }])).toBe(false);
  });
});
