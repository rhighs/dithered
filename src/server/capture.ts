import { cdpCoordinate, cdpRecord, withCdpPage } from "./capture-cdp.ts";

export type ScreenshotOptions = {
  fullPage?: boolean;
  section?: string;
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
    throw new Error(
      `Screenshot is too large (${pixelsWide}x${pixelsHigh} pixels). Request a section, smaller viewport, or lower device scale; the limit is 40 million pixels and 32,768 pixels per edge.`,
    );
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
    throw new Error(
      "Screenshot width and height must be positive integers, and scale must be positive and finite.",
    );
  }

  assertCaptureBounds(width, height, scale);

  return await withCdpPage(html, width, height, scale, async ({ request }) => {
    if (options.transparent) {
      await request("Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
    }

    const ready = await request("Runtime.evaluate", {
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

    if (ready["exceptionDetails"]) {
      throw new Error(
        `Chrome could not prepare the screenshot: ${String(cdpRecord(ready["exceptionDetails"])["text"])}`,
      );
    }

    let clip = { x: 0, y: 0, width, height, scale: 1 };

    if (options.section !== undefined) {
      const section = await request("Runtime.evaluate", {
        expression: `(() => {
          const node = Array.from(document.querySelectorAll('[data-section-id]')).find(node => node.getAttribute('data-section-id') === ${JSON.stringify(options.section)});
          if (!node) return null;
          const rect = node.getBoundingClientRect();
          return { x: rect.left + scrollX, y: rect.top + scrollY, width: rect.width, height: rect.height };
        })()`,
        returnByValue: true,
      });

      if (section["exceptionDetails"]) {
        throw new Error(`Chrome could not measure section ${JSON.stringify(options.section)}.`);
      }

      const value = cdpRecord(section["result"])["value"];
      if (!value) {
        throw new Error(
          `Landing section ${JSON.stringify(options.section)} was not found. Use get_landing to list the current section IDs.`,
        );
      }

      const bounds = cdpRecord(value);
      const x = Math.floor(cdpCoordinate(bounds["x"]));
      const y = Math.floor(cdpCoordinate(bounds["y"]));
      clip = {
        x,
        y,
        width: Math.ceil(cdpCoordinate(bounds["x"]) + cdpCoordinate(bounds["width"])) - x,
        height: Math.ceil(cdpCoordinate(bounds["y"]) + cdpCoordinate(bounds["height"])) - y,
        scale: 1,
      };
    } else if (options.fullPage) {
      const metrics = await request("Page.getLayoutMetrics");
      const content = cdpRecord(metrics["cssContentSize"]);
      clip = {
        x: 0,
        y: 0,
        width: Math.ceil(Math.max(width, cdpCoordinate(content["width"]))),
        height: Math.ceil(Math.max(height, cdpCoordinate(content["height"]))),
        scale: 1,
      };
    }

    if (
      ![clip.x, clip.y, clip.width, clip.height].every(Number.isFinite) ||
      clip.width <= 0 ||
      clip.height <= 0
    ) {
      throw new Error("The requested screenshot area has no visible size.");
    }

    assertCaptureBounds(clip.width, clip.height, scale);

    const result = await request("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      fromSurface: true,
      clip,
    });

    if (typeof result["data"] !== "string" || !result["data"]) {
      throw new Error("Chrome did not produce a screenshot.");
    }

    return Buffer.from(result["data"], "base64");
  });
}

export async function sampleImageRgba(dataUrl: string, size = 64): Promise<Uint8ClampedArray> {
  const safeSize = Math.max(8, Math.min(256, Math.round(size)));
  const html = `<!doctype html><html><body><img id="src" src="${dataUrl.replace(/"/g, "&quot;")}"></body></html>`;

  return await withCdpPage(html, safeSize, safeSize, 1, async ({ request }) => {
    const evaluated = await request("Runtime.evaluate", {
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

    if (evaluated["exceptionDetails"]) {
      throw new Error("Chrome could not sample pixels from the image for palette extraction.");
    }

    const value = cdpRecord(evaluated["result"])["value"];
    if (!Array.isArray(value)) {
      throw new Error("Chrome returned invalid pixel data during palette extraction.");
    }

    return Uint8ClampedArray.from(value.map((entry) => Number(entry) || 0));
  });
}
