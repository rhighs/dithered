import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, resolve } from "node:path";
import { type FetchImageOptions, fetchImageSource } from "../core/media.ts";
import { withNodeSsrfGuard } from "./net-fetch.ts";

export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

export const MAX_LOGO_BYTES = 20 * 1024 * 1024;

export type LoadedAsset = {
  readonly data: string;
  readonly mime: string;
  readonly name: string;
};

const IMAGE_MIME: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
};

export function resolveLocalSourcePath(source: string, cwd = process.cwd()): string {
  const expanded = source.replace(/^~(?=\/)/, homedir());
  return isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
}

export async function loadImageAsset(
  source: string,
  maxBytes: number,
  options: FetchImageOptions = {},
): Promise<LoadedAsset> {
  if (/^https?:/i.test(source)) {
    const { blob, name } = await fetchImageSource(source, maxBytes, withNodeSsrfGuard(options));
    const data = Buffer.from(await blob.arrayBuffer()).toString("base64");
    return { data, mime: blob.type, name };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(source)) {
    throw new Error("Use an HTTP(S) URL or a local image file path.");
  }

  const file = resolveLocalSourcePath(source);
  const mime = IMAGE_MIME[extname(file).toLowerCase()];

  if (!mime) {
    throw new Error(`Unsupported image type: ${extname(file) || "no extension"}.`);
  }

  const info = await stat(file);
  if (info.size > maxBytes) {
    throw new Error(`Image is over ${maxBytes / (1024 * 1024)} MB.`);
  }

  const bytes = await readFile(file);
  if (bytes.byteLength > maxBytes) {
    throw new Error(`Image is over ${maxBytes / (1024 * 1024)} MB.`);
  }

  return { data: bytes.toString("base64"), mime, name: basename(file) };
}
