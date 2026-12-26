import * as Schema from "effect/Schema";
import { JsonObject } from "../core/decode.ts";
import { InvalidInput, MediaError, RenderError } from "../core/errors.ts";
import { withCdpPage } from "./capture-cdp.ts";

const exceptionDetails = Schema.optionalKey(Schema.Struct({ text: Schema.String }));

const Evaluation = Schema.Struct({ exceptionDetails });

const PixelEvaluation = Schema.Struct({
  exceptionDetails,
  result: Schema.Struct({ value: Schema.optionalKey(Schema.Array(Schema.Finite)) }),
});

const Capture = Schema.Struct({ data: Schema.NonEmptyString });

export type ScreenshotOptions = {
  transparent?: boolean;
};

const MAX_EDGE_PIXELS = 32_768;

const MAX_TOTAL_PIXELS = 40_000_000;

function assertCaptureBounds(cssWidth: number, cssHeight: number, scale: number): void {
  const pixelsWide = Math.ceil(cssWidth * scale);
  const pixelsHigh = Math.ceil(cssHeight * scale);

  if (
    pixelsWide > MAX_EDGE_PIXELS ||
    pixelsHigh > MAX_EDGE_PIXELS ||
    pixelsWide * pixelsHigh > MAX_TOTAL_PIXELS
  ) {
    throw new InvalidInput({
      message: `Screenshot is too large (${pixelsWide}x${pixelsHigh} pixels). Request smaller dimensions or a lower scale; the limit is 40 million pixels and 32,768 pixels per edge.`,
    });
  }
}

export async function screenshot(
  html: string,
  width: number,
  height: number,
  scale = 1,
  options: ScreenshotOptions = {},
): Promise<Buffer> {
  if (
    ![width, height, scale].every((value) => Number.isFinite(value) && value > 0) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height)
  ) {
    throw new InvalidInput({
      message:
        "Screenshot width and height must be positive integers, and scale must be positive and finite.",
    });
  }

  assertCaptureBounds(width, height, scale);

  return await withCdpPage(html, width, height, scale, async (request) => {
    if (options.transparent) {
      await request(JsonObject, "Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
    }

    const ready = await request(Evaluation, "Runtime.evaluate", {
      expression: `(async () => {
        for (const image of document.images) image.loading = 'eager';
        await Promise.all(Array.from(document.images, async image => {
          if (!image.complete) {
            const loaded = Promise.withResolvers();
            image.addEventListener('load', loaded.resolve, { once: true });
            image.addEventListener('error', loaded.resolve, { once: true });
            await loaded.promise;
          }
          await image.decode().catch(() => undefined);
        }));
        await document.fonts.ready;
        const painted = Promise.withResolvers();
        requestAnimationFrame(() => requestAnimationFrame(painted.resolve));
        await painted.promise;
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    if (ready.exceptionDetails) {
      throw new RenderError({
        message: `Chrome could not prepare the screenshot: ${ready.exceptionDetails.text}`,
      });
    }

    const { data } = await request(Capture, "Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      fromSurface: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    });

    return Buffer.from(data, "base64");
  });
}

export async function sampleImageRgba(dataUrl: string, size = 64): Promise<Uint8ClampedArray> {
  const safeSize = Math.max(8, Math.min(256, Math.round(size)));
  const html = `<!doctype html><html><body><img id="src" src="${dataUrl.replace(/"/g, "&quot;")}"></body></html>`;

  return await withCdpPage(html, safeSize, safeSize, 1, async (request) => {
    const evaluated = await request(PixelEvaluation, "Runtime.evaluate", {
      expression: `(async () => {
        const img = document.getElementById('src');
        if (!img.complete) {
          await new Promise((res, rej) => {
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', () => rej(new Error('Image could not be decoded.')), { once: true });
          });
        }
        const canvas = document.createElement('canvas');
        canvas.width = ${safeSize};
        canvas.height = ${safeSize};
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, ${safeSize}, ${safeSize});
        return Array.from(ctx.getImageData(0, 0, ${safeSize}, ${safeSize}).data);
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    if (evaluated.exceptionDetails) {
      throw new MediaError({
        message: "Chrome could not sample pixels from the image for palette extraction.",
      });
    }

    const { value } = evaluated.result;
    if (!value) {
      throw new RenderError({
        message: "Chrome returned invalid pixel data during palette extraction.",
      });
    }

    return Uint8ClampedArray.from(value);
  });
}
