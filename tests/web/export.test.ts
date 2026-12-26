import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { EncodeError, RenderError } from "../../src/core/errors.ts";
import { DEFAULTS } from "../../src/core/params.ts";
import type { VideoOptions } from "../../src/core/protocol.ts";
import { download, renderVideo } from "../../src/web/export.ts";

const encoder = vi.hoisted(() => ({
  start: vi.fn(async () => undefined),
  add: vi.fn(async () => undefined),
  finalize: vi.fn(async () => undefined),
  cancel: vi.fn(async () => undefined),
  canEncodeVideo: vi.fn(async () => true),
  addVideoTrack: vi.fn(),
}));

vi.mock("mediabunny", () => ({
  BufferTarget: class {
    buffer = new ArrayBuffer(4);
  },
  CanvasSource: class {
    add = encoder.add;
  },
  Mp4OutputFormat: class {},
  WebMOutputFormat: class {},
  Output: class {
    target: unknown;
    addVideoTrack = encoder.addVideoTrack;
    start = encoder.start;
    finalize = encoder.finalize;
    cancel = encoder.cancel;

    constructor(options: { target: unknown }) {
      this.target = options.target;
    }
  },
  QUALITY_HIGH: "high",
  canEncodeVideo: encoder.canEncodeVideo,
}));

const WEBM: VideoOptions = { format: "webm", seconds: 1, fps: 12, cycles: 1 };

const MP4: VideoOptions = { ...WEBM, format: "mp4" };

function fakeRenderer() {
  return {
    canvas: { width: 300, height: 150 } as HTMLCanvasElement,
    renderExact: vi.fn(),
    holdMedia: vi.fn(),
  };
}

beforeEach(() => {
  vi.stubGlobal("VideoEncoder", class {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("renderVideo", () => {
  test("names WebCodecs when the browser has no VideoEncoder", async () => {
    vi.stubGlobal("VideoEncoder", undefined);
    const renderer = fakeRenderer();

    await expect(renderVideo(renderer, DEFAULTS, 64, 64, WEBM)).rejects.toThrow("WebCodecs");
    expect(encoder.canEncodeVideo).not.toHaveBeenCalled();
    expect(renderer.renderExact).not.toHaveBeenCalled();
  });

  test("checks the size, quality, and frame rate it will encode with", async () => {
    await renderVideo(fakeRenderer(), DEFAULTS, 65, 33, { ...MP4, fps: 24 });

    expect(encoder.canEncodeVideo).toHaveBeenCalledExactlyOnceWith("avc", {
      width: 64,
      height: 32,
      quality: "high",
      frameRate: 24,
    });
    expect(encoder.addVideoTrack).toHaveBeenCalledWith(expect.anything(), { frameRate: 24 });
  });

  test("suggests WebM only when MP4 is not supported", async () => {
    encoder.canEncodeVideo.mockResolvedValue(false);

    await expect(renderVideo(fakeRenderer(), DEFAULTS, 64, 64, MP4)).rejects.toThrow(
      "can't encode MP4 at 64×64 and 12 fps. Try WebM or a smaller size.",
    );
    await expect(renderVideo(fakeRenderer(), DEFAULTS, 64, 64, WEBM)).rejects.toThrow(
      "can't encode WEBM at 64×64 and 12 fps. Try a smaller size.",
    );
    expect(encoder.start).not.toHaveBeenCalled();
  });

  test("renders each frame once at an even size and reports that size", async () => {
    const renderer = fakeRenderer();
    const progress = vi.fn();
    const file = await renderVideo(renderer, DEFAULTS, 1179, 2556, WEBM, progress);

    expect(file).toMatchObject({ width: 1178, height: 2556 });
    expect(file.blob.type).toBe("video/webm");
    expect(renderer.renderExact).toHaveBeenCalledTimes(12);
    expect(encoder.add).toHaveBeenCalledTimes(12);
    expect(new Set(renderer.renderExact.mock.calls.map((call) => call[3])).size).toBe(12);
    for (const [, width, height] of renderer.renderExact.mock.calls) {
      expect([width, height]).toEqual([1178, 2556]);
    }
    expect(progress).toHaveBeenLastCalledWith(1);
    expect(encoder.finalize).toHaveBeenCalledOnce();
    expect(encoder.cancel).not.toHaveBeenCalled();
  });

  test.each([
    ["start", encoder.start],
    ["add", encoder.add],
    ["finalize", encoder.finalize],
  ])(
    "cancels the output and reports an encode error with its cause when %s fails",
    async (name, step) => {
      const failure = new Error(`${name} failed`);
      step.mockRejectedValueOnce(failure);
      const renderer = fakeRenderer();

      const rejected = renderVideo(renderer, DEFAULTS, 64, 64, WEBM);
      await expect(rejected).rejects.toBeInstanceOf(EncodeError);
      await expect(rejected).rejects.toMatchObject({
        message: `Could not encode the video: ${name} failed`,
        cause: failure,
      });
      expect(encoder.cancel).toHaveBeenCalledOnce();
      expect(renderer.holdMedia).toHaveBeenLastCalledWith(false);
      expect(renderer.canvas).toEqual({ width: 1, height: 1 });
    },
  );

  test("keeps a render error raised while drawing a frame", async () => {
    const failure = new RenderError({ message: "lost context" });
    const renderer = fakeRenderer();
    renderer.renderExact.mockImplementation(() => {
      throw failure;
    });

    await expect(renderVideo(renderer, DEFAULTS, 64, 64, WEBM)).rejects.toBe(failure);
    expect(encoder.cancel).toHaveBeenCalledOnce();
  });

  test("an abort during the last frame cancels the output instead of finalizing it", async () => {
    const controller = new AbortController();
    const onProgress = (done: number): void => {
      if (done === 1) {
        controller.abort();
      }
    };

    await expect(
      renderVideo(fakeRenderer(), DEFAULTS, 64, 64, WEBM, onProgress, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(encoder.add).toHaveBeenCalledTimes(12);
    expect(encoder.cancel).toHaveBeenCalledOnce();
    expect(encoder.finalize).not.toHaveBeenCalled();
  });

  test("an abort while finalizing still rejects", async () => {
    const controller = new AbortController();
    encoder.finalize.mockImplementationOnce(async () => {
      controller.abort();
      return undefined;
    });

    await expect(
      renderVideo(fakeRenderer(), DEFAULTS, 64, 64, WEBM, undefined, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("download", () => {
  test("keeps the object URL for a minute after the click", () => {
    vi.useFakeTimers();
    const anchor = { href: "", download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: () => anchor });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:art");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);

    try {
      download(new Blob(["art"]), "art.png");
      expect(anchor).toMatchObject({ href: "blob:art", download: "art.png" });
      expect(anchor.click).toHaveBeenCalledOnce();

      vi.advanceTimersByTime(59_999);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:art");
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });
});
