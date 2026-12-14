import { describe, expect, test } from "vitest";
import { LANDING_DEFAULTS } from "../../src/core/landing/index.ts";
import { DEFAULT_DESIGN, DEFAULTS } from "../../src/core/params.ts";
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
import { parsePreviewFrameMessage } from "../../src/web/stage/landing-editor.ts";
import {
  buildPatternTiles,
  buildVariations,
  nativeAvatarSide,
  outputSizeFor,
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
});
