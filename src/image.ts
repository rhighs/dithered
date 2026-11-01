import { extractPalette } from "./params.ts";

/* Dropped images. They are decoded once, capped in size (a cell never needs
   more than a few hundred source pixels, and 4K uploads cost a lot of GPU
   memory per renderer), and kept premultiplied so mipmaps average edges of
   transparent PNGs without dark fringes. The shader divides alpha back out. */

export type LoadedImage = { name: string; width: number; height: number; bitmap: ImageBitmap };

const MAX_SIDE = 2048;

export async function loadImage(blob: Blob, name: string): Promise<LoadedImage> {
  if (!blob.type.startsWith("image/")) throw new Error(`${name} is not an image`);
  const options: ImageBitmapOptions = { premultiplyAlpha: "premultiply", imageOrientation: "from-image" };
  let bitmap = await createImageBitmap(blob, options);
  const k = MAX_SIDE / Math.max(bitmap.width, bitmap.height);
  if (k < 1) {
    const resized = await createImageBitmap(blob, {
      ...options,
      resizeWidth: Math.round(bitmap.width * k),
      resizeHeight: Math.round(bitmap.height * k),
      resizeQuality: "high",
    });
    bitmap.close();
    bitmap = resized;
  }
  return { name, width: bitmap.width, height: bitmap.height, bitmap };
}

/** The image's own dominant colours, dark to light. */
export function paletteFromImage(bitmap: ImageBitmap, count: number): string[] {
  const canvas = new OffscreenCanvas(64, 64);
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  ctx.drawImage(bitmap, 0, 0, 64, 64);
  return extractPalette(ctx.getImageData(0, 0, 64, 64).data, count);
}

export function base64ToBlob(data: string, mime: string): Blob {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

/** The first image among dropped or pasted files, if any. */
export function firstImage(files: FileList | null | undefined): File | null {
  return [...(files ?? [])].find((f) => f.type.startsWith("image/")) ?? null;
}

/** The image as a data: URL no larger than `max` on a side, for embedding in HTML. */
export async function imageDataUrl(bitmap: ImageBitmap, max = 1024): Promise<string> {
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // WebP keeps alpha at a fraction of PNG's size; browsers that can't encode it fall back to PNG.
  return canvas.toDataURL("image/webp", 0.9);
}
