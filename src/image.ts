import { extractPalette } from "./params.ts";

/* Dropped images. They are decoded once, capped in size (a cell never needs
   more than a few hundred source pixels, and 4K uploads cost a lot of GPU
   memory per renderer), and kept premultiplied so mipmaps average edges of
   transparent PNGs without dark fringes. The shader divides alpha back out. */

export type LoadedImage = { name: string; width: number; height: number; bitmap: ImageBitmap };

const MAX_SIDE = 2048;
// SVGs without a width/height of their own are drawn at this size.
const SVG_SIDE = 1024;

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|svg|ico|tiff?)$/i;

/** Whether `file` looks like an image. Some systems hand over files with no MIME type at all. */
function isImage(file: Blob, name: string): boolean {
  return file.type.startsWith("image/") || (file.type === "" && IMAGE_EXT.test(name));
}

/**
 * Decode `blob` into a bitmap, at most `MAX_SIDE` on a side. createImageBitmap
 * is fastest but cannot read SVG (and some browsers miss a format or two), so
 * an <img> decode backs it up.
 */
async function decode(blob: Blob, name: string): Promise<ImageBitmap> {
  const options: ImageBitmapOptions = { premultiplyAlpha: "premultiply", imageOrientation: "from-image" };
  const resized = (source: ImageBitmapSource, w: number, h: number): Promise<ImageBitmap> => {
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    return createImageBitmap(source, {
      ...options,
      resizeWidth: Math.max(1, Math.round(w * k)),
      resizeHeight: Math.max(1, Math.round(h * k)),
      resizeQuality: "high",
    });
  };
  const svg = blob.type === "image/svg+xml" || /\.svg$/i.test(name);
  if (!svg) {
    try {
      const bitmap = await createImageBitmap(blob, options);
      if (Math.max(bitmap.width, bitmap.height) <= MAX_SIDE) return bitmap;
      bitmap.close();
      return await resized(blob, bitmap.width, bitmap.height);
    } catch {
      // Fall through to the <img> decode.
    }
  }
  const img = await decodeElement(blob, name);
  return resized(img, img.naturalWidth || SVG_SIDE, img.naturalHeight || SVG_SIDE);
}

function decodeElement(blob: Blob, name: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  return img.decode().then(
    () => {
      URL.revokeObjectURL(url);
      return img;
    },
    () => {
      URL.revokeObjectURL(url);
      throw new Error(`${name} could not be decoded as an image`);
    },
  );
}

export async function loadImage(blob: Blob, name: string): Promise<LoadedImage> {
  if (!isImage(blob, name)) throw new Error(`${name} is not an image`);
  const bitmap = await decode(blob, name);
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
  return [...(files ?? [])].find((f) => isImage(f, f.name)) ?? null;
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

/**
 * A logo ready to dither: at most 1024 on a side, with transparency. A logo
 * that has none (a JPG, a PNG on white) has the colour of its corners keyed
 * out, softly, so only the mark is left.
 */
export async function logoFromImage(loaded: LoadedImage): Promise<LoadedImage> {
  const k = Math.min(1, 1024 / Math.max(loaded.width, loaded.height));
  const w = Math.max(1, Math.round(loaded.width * k));
  const h = Math.max(1, Math.round(loaded.height * k));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return loaded;
  ctx.drawImage(loaded.bitmap, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const p = data.data;
  let clear = 0;
  for (let i = 3; i < p.length; i += 4) if (p[i]! < 250) clear++;
  if (clear < p.length / 4 / 100) {
    const at = (x: number, y: number): number => (y * w + x) * 4;
    const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
    const bg = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + p[i + c]!, 0) / 4);
    for (let i = 0; i < p.length; i += 4) {
      const d = Math.hypot(p[i]! - bg[0]!, p[i + 1]! - bg[1]!, p[i + 2]! - bg[2]!) / 441;
      p[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (d - 0.04) / 0.16)));
    }
    ctx.putImageData(data, 0, 0);
  }
  loaded.bitmap.close();
  const bitmap = await createImageBitmap(canvas, { premultiplyAlpha: "premultiply" });
  return { name: loaded.name, width: w, height: h, bitmap };
}
