import { fetchImageSource } from "../core/media.ts";
import { extractPalette } from "../core/params.ts";
import { defined } from "../core/safety.ts";
import { type MediaAsset, normalizeMediaAsset } from "../core/studio-model.ts";

export type LoadedImage = {
  name: string;
  width: number;
  height: number;
  bitmap: ImageBitmap;
};

const MAX_SIDE = 2048;

const SVG_SIDE = 1024;

const MAX_DOCUMENT_IMAGE = 4_000_000;

const DOCUMENT_IMAGE_ERROR =
  "Image is too large for this document. Choose a smaller image or simplify the SVG (embedded sources must be under 4 million characters).";

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|svg|ico|tiff?)$/i;

function isImage(file: Blob, name: string): boolean {
  return file.type.startsWith("image/") || (file.type === "" && IMAGE_EXT.test(name));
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
    () => {
      URL.revokeObjectURL(url);
      throw new Error(`${name} could not be decoded as an image`);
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

  const isSvg = blob.type === "image/svg+xml" || /\.svg$/i.test(name);
  if (!isSvg) {
    try {
      const bitmap = await createImageBitmap(blob, options);
      if (Math.max(bitmap.width, bitmap.height) <= MAX_SIDE) {
        return bitmap;
      }

      const { width, height } = bitmap;
      bitmap.close();
      return await resize(blob, width, height);
    } catch {
      const fallback = await decodeViaElement(blob, name);
      return resize(
        fallback,
        fallback.naturalWidth || SVG_SIDE,
        fallback.naturalHeight || SVG_SIDE,
      );
    }
  }

  const img = await decodeViaElement(blob, name);
  return resize(img, img.naturalWidth || SVG_SIDE, img.naturalHeight || SVG_SIDE);
}

export async function loadImage(blob: Blob, name: string): Promise<LoadedImage> {
  if (!isImage(blob, name)) {
    throw new Error(`${name} is not an image`);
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

export function firstImage(files: FileList | null | undefined): File | null {
  return [...(files ?? [])].find((file) => isImage(file, file.name)) ?? null;
}

export async function imageDataUrl(bitmap: ImageBitmap, max = 1024): Promise<string> {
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

export async function imageSourceFromFile(file: File, max = 1024): Promise<string> {
  const mimeType = file.type.toLowerCase().split(";", 1)[0];
  if (mimeType === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    const prefix = "data:image/svg+xml;base64,";
    if (prefix.length + 4 * Math.ceil(file.size / 3) >= MAX_DOCUMENT_IMAGE) {
      throw new Error(DOCUMENT_IMAGE_ERROR);
    }

    const blob = new Blob([file], { type: "image/svg+xml" });
    await decodeViaElement(blob, file.name);

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const source = reader.result;
        if (typeof source !== "string") {
          reject(new Error("Could not embed this SVG image."));
        } else if (source.length >= MAX_DOCUMENT_IMAGE) {
          reject(new Error(DOCUMENT_IMAGE_ERROR));
        } else {
          resolve(source);
        }
      };

      reader.onerror = () => {
        reject(new Error("Could not read this SVG image. Choose the file again."));
      };

      reader.readAsDataURL(blob);
    });
  }

  const loaded = await loadImage(file, file.name);
  try {
    const source = await imageDataUrl(loaded.bitmap, max);
    if (source.length >= MAX_DOCUMENT_IMAGE) {
      throw new Error(DOCUMENT_IMAGE_ERROR);
    }

    if (!source.startsWith("data:image/")) {
      throw new Error("Could not embed this image. Choose another image.");
    }

    return source;
  } finally {
    loaded.bitmap.close();
  }
}

export async function imageSourceFromUrl(source: string, max = 1024): Promise<string> {
  const value = source.trim();
  if (/^data:image\//i.test(value)) {
    if (value.length >= MAX_DOCUMENT_IMAGE) {
      throw new Error(DOCUMENT_IMAGE_ERROR);
    }

    const match = /^data:(image\/[a-z0-9.+-]+)((?:;[^,]*)?),/i.exec(value);
    if (!match) {
      throw new Error("Invalid image data URL. Choose another image or upload a file.");
    }

    const mime = defined(match[1], "image data URL mime").toLowerCase();
    const meta = match[2] ?? "";
    const payload = value.slice(match[0].length);
    let bytes: Uint8Array<ArrayBuffer>;

    try {
      if (/;base64$/i.test(meta)) {
        bytes = Uint8Array.from(atob(decodeURIComponent(payload)), (char) => char.charCodeAt(0));
      } else {
        const encoded = new TextEncoder().encode(payload);
        let length = 0;

        for (let index = 0; index < encoded.length; index++) {
          const byte = encoded[index] ?? 0;
          if (byte === 37) {
            const hex = String.fromCharCode(encoded[index + 1] ?? 0, encoded[index + 2] ?? 0);
            if (!/^[a-f0-9]{2}$/i.test(hex)) {
              throw new Error("Invalid percent encoding");
            }

            encoded[length++] = Number.parseInt(hex, 16);
            index += 2;
          } else {
            encoded[length++] = byte;
          }
        }

        bytes = encoded.subarray(0, length);
      }
    } catch {
      throw new Error("Invalid image data URL. Choose another image or upload a file.");
    }

    if (bytes.length === 0) {
      throw new Error("The image data URL is empty. Choose another image.");
    }

    const fileName = mime === "image/svg+xml" ? "image.svg" : "image";
    return imageSourceFromFile(new File([bytes], fileName, { type: mime }), max);
  }

  if (!/^https?:\/\//i.test(value)) {
    throw new Error("Enter a complete HTTP(S) URL or an image data URL.");
  }

  const { blob, name } = await fetchImageSource(value);
  return imageSourceFromFile(new File([blob], name, { type: blob.type }), max);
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
