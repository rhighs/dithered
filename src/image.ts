import { extractPalette } from "./params.ts";
import { fetchImageSource } from "./media.ts";

/* Dropped images. They are decoded once, capped in size (a cell never needs
   more than a few hundred source pixels, and 4K uploads cost a lot of GPU
   memory per renderer), and kept premultiplied so mipmaps average edges of
   transparent PNGs without dark fringes. The shader divides alpha back out. */

export type LoadedImage = { name: string; width: number; height: number; bitmap: ImageBitmap };

const MAX_SIDE = 2048;
// SVGs without a width/height of their own are drawn at this size.
const SVG_SIDE = 1024;
const MAX_DOCUMENT_IMAGE = 4_000_000;
const DOCUMENT_IMAGE_ERROR = "Image is too large for this document. Choose a smaller image or simplify the SVG (embedded sources must be under 4 million characters).";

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
      const { width, height } = bitmap;
      bitmap.close();
      return await resized(blob, width, height);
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

/** Preserve editable vector assets; raster assets use the shared alpha-preserving encoder. */
export async function imageSourceFromFile(file: File, max = 1024): Promise<string> {
  if (file.type.toLowerCase().split(";", 1)[0] === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    const prefix = "data:image/svg+xml;base64,";
    if (prefix.length + 4 * Math.ceil(file.size / 3) >= MAX_DOCUMENT_IMAGE) throw new Error(DOCUMENT_IMAGE_ERROR);
    const blob = new Blob([file], { type: "image/svg+xml" });
    await decodeElement(blob, file.name);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const source = reader.result;
        if (typeof source !== "string") reject(new Error("Could not embed this SVG image."));
        else if (source.length >= MAX_DOCUMENT_IMAGE) reject(new Error(DOCUMENT_IMAGE_ERROR));
        else resolve(source);
      };
      reader.onerror = () => reject(new Error("Could not read this SVG image. Choose the file again."));
      reader.readAsDataURL(blob);
    });
  }
  const loaded = await loadImage(file, file.name);
  try {
    const source = await imageDataUrl(loaded.bitmap, max);
    if (source.length >= MAX_DOCUMENT_IMAGE) throw new Error(DOCUMENT_IMAGE_ERROR);
    if (!source.startsWith("data:image/")) throw new Error("Could not embed this image. Choose another image.");
    return source;
  } finally { loaded.bitmap.close(); }
}

/** Resolve and validate a URL before committing portable bytes to a document recipe. */
export async function imageSourceFromUrl(source: string, max = 1024): Promise<string> {
  const value = source.trim();
  if (/^data:image\//i.test(value)) {
    if (value.length >= MAX_DOCUMENT_IMAGE) throw new Error(DOCUMENT_IMAGE_ERROR);
    const match = /^data:(image\/[a-z0-9.+-]+)((?:;[^,]*)?),/i.exec(value);
    if (!match) throw new Error("Invalid image data URL. Choose another image or upload a file.");
    const mime = match[1]!.toLowerCase();
    const payload = value.slice(match[0].length);
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      if (/;base64$/i.test(match[2]!)) {
        bytes = Uint8Array.from(atob(decodeURIComponent(payload)), (char) => char.charCodeAt(0));
      } else {
        bytes = new TextEncoder().encode(payload);
        let length = 0;
        for (let index = 0; index < bytes.length; index++) {
          if (bytes[index] === 37) {
            const hex = String.fromCharCode(bytes[index + 1] ?? 0, bytes[index + 2] ?? 0);
            if (!/^[a-f0-9]{2}$/i.test(hex)) throw new Error("Invalid percent encoding");
            bytes[length++] = parseInt(hex, 16);
            index += 2;
          } else bytes[length++] = bytes[index]!;
        }
        bytes = bytes.subarray(0, length);
      }
    } catch { throw new Error("Invalid image data URL. Choose another image or upload a file."); }
    if (!bytes.length) throw new Error("The image data URL is empty. Choose another image.");
    return imageSourceFromFile(new File([bytes], mime === "image/svg+xml" ? "image.svg" : "image", { type: mime }), max);
  }
  if (!/^https?:\/\//i.test(value)) throw new Error("Enter a complete HTTP(S) URL or an image data URL.");
  const { blob, name } = await fetchImageSource(value);
  return imageSourceFromFile(new File([blob], name, { type: blob.type }), max);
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
