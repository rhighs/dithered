import { MediaError } from "../core/errors.ts";
import { extractPalette } from "../core/params.ts";
import { type MediaAsset, normalizeMediaAsset } from "../core/studio-model.ts";

export type LoadedImage = {
  name: string;
  width: number;
  height: number;
  bitmap: ImageBitmap;
};

const MAX_SIDE = 2048;

const SVG_SIDE = 1024;

const SVG_MIME = "image/svg+xml";

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|svg|ico|tiff?)$/i;

function isImage(file: Blob, name: string): boolean {
  return file.type.startsWith("image/") || (file.type === "" && IMAGE_EXT.test(name));
}

function isSvg(file: Blob, name: string): boolean {
  return file.type === SVG_MIME || (file.type === "" && /\.svg$/i.test(name));
}

function decodeViaElement(blob: Blob, name: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;

  return img.decode().then(
    () => {
      URL.revokeObjectURL(url);
      return img;
    },
    (cause) => {
      URL.revokeObjectURL(url);
      throw new MediaError({ message: `${name} could not be decoded as an image`, cause });
    },
  );
}

async function decodeBitmap(blob: Blob, name: string): Promise<ImageBitmap> {
  const options: ImageBitmapOptions = {
    premultiplyAlpha: "premultiply",
    imageOrientation: "from-image",
  };

  const resize = (
    source: ImageBitmapSource,
    width: number,
    height: number,
  ): Promise<ImageBitmap> => {
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    return createImageBitmap(source, {
      ...options,
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: "high",
    });
  };

  if (!isSvg(blob, name)) {
    try {
      const bitmap = await createImageBitmap(blob, options);
      const { width, height } = bitmap;
      if (Math.max(width, height) <= MAX_SIDE) {
        return bitmap;
      }

      try {
        return await resize(bitmap, width, height);
      } finally {
        bitmap.close();
      }
    } catch {
      const fallback = await decodeViaElement(blob, name);
      return resize(
        fallback,
        fallback.naturalWidth || SVG_SIDE,
        fallback.naturalHeight || SVG_SIDE,
      );
    }
  }

  const sized = normalizeMediaAsset({ data: await blobToBase64(blob), mime: SVG_MIME, name });
  const img = await decodeViaElement(base64ToBlob(sized.data, sized.mime), name);
  return resize(img, img.naturalWidth || SVG_SIDE, img.naturalHeight || SVG_SIDE);
}

export async function loadImage(blob: Blob, name: string): Promise<LoadedImage> {
  if (!isImage(blob, name)) {
    throw new MediaError({ message: `${name} is not an image` });
  }

  const bitmap = await decodeBitmap(blob, name);
  return { name, width: bitmap.width, height: bitmap.height, bitmap };
}

export function paletteFromImage(bitmap: ImageBitmap, count: number): string[] {
  const canvas = new OffscreenCanvas(64, 64);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return [];
  }

  ctx.drawImage(bitmap, 0, 0, 64, 64);
  return extractPalette(ctx.getImageData(0, 0, 64, 64).data, count);
}

export function base64ToBlob(data: string, mime: string): Blob {
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function firstImage(files: FileList | null | undefined): File | null {
  return [...(files ?? [])].find((file) => isImage(file, file.name)) ?? null;
}

async function imageDataUrl(bitmap: ImageBitmap, max = 1024): Promise<string> {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.9);
}

export async function mediaAssetFromBitmap(
  bitmap: ImageBitmap,
  name: string,
  max = 1024,
): Promise<MediaAsset> {
  const dataUrl = await imageDataUrl(bitmap, max);
  return normalizeMediaAsset({ dataUrl, name });
}

export async function logoFromImage(loaded: LoadedImage): Promise<LoadedImage> {
  const scale = Math.min(1, 1024 / Math.max(loaded.width, loaded.height));
  const width = Math.max(1, Math.round(loaded.width * scale));
  const height = Math.max(1, Math.round(loaded.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return loaded;
  }

  ctx.drawImage(loaded.bitmap, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const pixels = imageData.data;

  let transparentCount = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if ((pixels[i] ?? 255) < 250) {
      transparentCount++;
    }
  }

  if (transparentCount < pixels.length / 4 / 100) {
    const offsetAt = (x: number, y: number): number => (y * width + x) * 4;
    const corners = [
      offsetAt(0, 0),
      offsetAt(width - 1, 0),
      offsetAt(0, height - 1),
      offsetAt(width - 1, height - 1),
    ];

    const bgR = corners.reduce((sum, idx) => sum + (pixels[idx] ?? 0), 0) / 4;
    const bgG = corners.reduce((sum, idx) => sum + (pixels[idx + 1] ?? 0), 0) / 4;
    const bgB = corners.reduce((sum, idx) => sum + (pixels[idx + 2] ?? 0), 0) / 4;

    for (let i = 0; i < pixels.length; i += 4) {
      const dist =
        Math.hypot((pixels[i] ?? 0) - bgR, (pixels[i + 1] ?? 0) - bgG, (pixels[i + 2] ?? 0) - bgB) /
        441;
      pixels[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (dist - 0.04) / 0.16)));
    }

    ctx.putImageData(imageData, 0, 0);
  }

  loaded.bitmap.close();
  const bitmap = await createImageBitmap(canvas, { premultiplyAlpha: "premultiply" });
  return { name: loaded.name, width, height, bitmap };
}
