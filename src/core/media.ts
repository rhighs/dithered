import { bestEffort } from "./safety.ts";

export type FetchImageOptions = {
  allowPrivateHosts?: boolean;
  maxRedirects?: number;
};

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/tiff": "tiff",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const DEFAULT_MAX_REDIRECTS = 5;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.goog",
  "metadata.google.internal",
  "metadata",
]);

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split(".");
  if (parts.length !== 4) {
    return null;
  }

  const octets: number[] = [];

  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }

    const value = Number(part);
    if (value < 0 || value > 255) {
      return null;
    }

    octets.push(value);
  }

  const [a, b, c, d] = octets;
  if (a === undefined || b === undefined || c === undefined || d === undefined) {
    return null;
  }

  return [a, b, c, d];
}

function isPrivateIpv4(octets: [number, number, number, number]): boolean {
  const [a, b, c] = octets;

  if (a === 0 || a === 10 || a === 127 || a >= 224) {
    return true;
  }

  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }

  if (a === 169 && b === 254) {
    return true;
  }

  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }

  if (a === 192 && b === 0 && (c === 0 || c === 2)) {
    return true;
  }

  if (a === 192 && b === 168) {
    return true;
  }

  if (a === 198 && (b === 18 || b === 19)) {
    return true;
  }

  if (a === 198 && b === 51 && c === 100) {
    return true;
  }

  return a === 203 && b === 0 && c === 113;
}

function expandIpv6(raw: string): number[] | null {
  const zoneIndex = raw.indexOf("%");
  const address = zoneIndex === -1 ? raw : raw.slice(0, zoneIndex);
  const doubleColons = address.split("::");

  if (doubleColons.length > 2) {
    return null;
  }

  const parseSegment = (segment: string): number[] | null => {
    if (!segment) {
      return [];
    }

    const items = segment.split(":");
    const groups: number[] = [];

    for (let index = 0; index < items.length; index++) {
      const part = items[index] ?? "";

      if (part.includes(".")) {
        if (index !== items.length - 1) {
          return null;
        }

        const ipv4 = parseIpv4(part);
        if (!ipv4) {
          return null;
        }

        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
        continue;
      }

      if (!/^[0-9a-f]{1,4}$/i.test(part)) {
        return null;
      }

      groups.push(Number.parseInt(part, 16));
    }

    return groups;
  };

  const left = parseSegment(doubleColons[0] ?? "");
  const right = doubleColons.length === 2 ? parseSegment(doubleColons[1] ?? "") : [];

  if (!left || !right) {
    return null;
  }

  if (doubleColons.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - left.length - right.length;
  if (missing < 1) {
    return null;
  }

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateIpv6(host: string): boolean {
  const groups = expandIpv6(host);
  if (!groups) {
    return true;
  }

  const g0 = groups[0] ?? 0;
  const g1 = groups[1] ?? 0;
  const g5 = groups[5] ?? 0;
  const g6 = groups[6] ?? 0;
  const g7 = groups[7] ?? 0;

  if (groups.every((group) => group === 0)) {
    return true;
  }

  if (groups.slice(0, 7).every((group) => group === 0) && g7 === 1) {
    return true;
  }

  if ((g0 & 0xfe00) === 0xfc00 || (g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) {
    return true;
  }

  if ((g0 & 0xff00) === 0xff00 || (g0 === 0x2001 && g1 === 0x0db8)) {
    return true;
  }

  const isIpv4Mapped = groups.slice(0, 5).every((group) => group === 0) && g5 === 0xffff;
  const isIpv4Compatible = groups.slice(0, 6).every((group) => group === 0);

  if (isIpv4Mapped || isIpv4Compatible) {
    return isPrivateIpv4([(g6 >> 8) & 255, g6 & 255, (g7 >> 8) & 255, g7 & 255]);
  }

  return false;
}

export function isPrivateOrReservedHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!normalized) {
    return true;
  }

  const unbracketed =
    normalized.startsWith("[") && normalized.endsWith("]") ? normalized.slice(1, -1) : normalized;

  if (
    BLOCKED_HOSTNAMES.has(unbracketed) ||
    unbracketed.endsWith(".localhost") ||
    unbracketed.endsWith(".local") ||
    unbracketed.endsWith(".internal") ||
    unbracketed.endsWith(".arpa")
  ) {
    return true;
  }

  if (unbracketed.includes(":")) {
    return isPrivateIpv6(unbracketed);
  }

  const ipv4 = parseIpv4(unbracketed);
  if (ipv4) {
    return isPrivateIpv4(ipv4);
  }

  return false;
}

export function validateImageUrl(source: string, options: FetchImageOptions = {}): URL {
  let url: URL;

  try {
    url = new URL(source.trim());
  } catch {
    throw new Error("Enter a complete HTTP(S) image URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Image downloads require an HTTP(S) URL.");
  }

  if (url.username || url.password) {
    throw new Error("Image URLs cannot include embedded credentials.");
  }

  if (!options.allowPrivateHosts && isPrivateOrReservedHost(url.hostname)) {
    throw new Error("Image downloads cannot target loopback, private, or link-local hosts.");
  }

  return url;
}

const NETWORK_ERROR =
  "Could not download this image. Check the URL and connection; the image host must allow browser CORS access. Download the file and upload it instead if the host blocks access.";

async function fetchWithValidatedRedirects(
  initialUrl: URL,
  options: FetchImageOptions,
): Promise<{ response: Response; finalUrl: URL }> {
  const inBrowser = typeof document !== "undefined";

  if (inBrowser) {
    let response: Response;

    try {
      response = await fetch(initialUrl, { mode: "cors", credentials: "omit" });
    } catch {
      throw new Error(NETWORK_ERROR);
    }

    if (response.type === "opaque" || response.type === "opaqueredirect") {
      throw new Error(NETWORK_ERROR);
    }

    const finalUrl = response.url ? validateImageUrl(response.url, options) : initialUrl;
    return { response, finalUrl };
  }

  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    let response: Response;

    try {
      response = await fetch(currentUrl, {
        mode: "cors",
        credentials: "omit",
        redirect: "manual",
      });
    } catch {
      throw new Error(NETWORK_ERROR);
    }

    if (response.type === "opaque" || response.type === "opaqueredirect") {
      throw new Error(NETWORK_ERROR);
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();

      if (!location || hop === maxRedirects) {
        throw new Error("Image download followed too many redirects or missed a Location header.");
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new Error("Image redirect returned an invalid URL.");
      }

      currentUrl = validateImageUrl(nextUrl.href, options);
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error("Image download followed too many redirects.");
}

export async function fetchImageSource(
  source: string,
  maxBytes = 40 * 1024 * 1024,
  options: FetchImageOptions = {},
): Promise<{ blob: Blob; name: string }> {
  const url = validateImageUrl(source, options);

  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error("The image byte limit must be a positive integer.");
  }

  const limit =
    maxBytes >= 1024 * 1024 ? `${Math.round(maxBytes / 1024 / 1024)} MB` : `${maxBytes} bytes`;
  const tooLarge = `Image is too large. Choose an image under ${limit}.`;

  const { response, finalUrl } = await fetchWithValidatedRedirects(url, options);

  if (!response.ok) {
    await response.body?.cancel();
    const statusSuffix = response.statusText ? ` ${response.statusText}` : "";
    throw new Error(
      `Image download failed: HTTP ${response.status}${statusSuffix}. Check that the URL points to a public image.`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  const mime = (contentType.split(";", 1)[0] ?? "").trim().toLowerCase();

  if (!/^image\/[a-z0-9.+-]+$/.test(mime)) {
    await response.body?.cancel();
    throw new Error(
      `The URL did not return an image (${mime || "missing Content-Type"}). Use a direct image URL, not a page or share link.`,
    );
  }

  const declaredSize = response.headers.get("content-length");
  if (declaredSize && /^\d+$/.test(declaredSize) && Number(declaredSize) > maxBytes) {
    await response.body?.cancel();
    throw new Error(tooLarge);
  }

  if (!response.body) {
    throw new Error("The image response was empty. Choose another image URL.");
  }

  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let size = 0;

  try {
    while (true) {
      let chunk: Awaited<ReturnType<typeof reader.read>>;

      try {
        chunk = await reader.read();
      } catch {
        throw new Error(NETWORK_ERROR);
      }

      if (chunk.done) {
        break;
      }

      size += chunk.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(tooLarge);
      }

      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }

  if (!size) {
    throw new Error("The image response was empty. Choose another image URL.");
  }

  const rawName = finalUrl.pathname.split("/").pop() || "image";
  const decodedName = bestEffort("decode percent-encoded image filename", () =>
    decodeURIComponent(rawName),
  );
  let name = decodedName ?? rawName;

  const extension = IMAGE_EXTENSIONS[mime];
  if (extension && !name.toLowerCase().endsWith(`.${extension}`)) {
    name = `${name.replace(/\.(?:png|jpe?g|webp|gif|avif|bmp|svg|ico|tiff?)$/i, "")}.${extension}`;
  }

  return { blob: new Blob(chunks, { type: mime }), name };
}
