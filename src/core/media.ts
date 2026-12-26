import { InvalidInput, MediaError } from "./errors.ts";
import {
  isIpLiteral,
  isPrivateOrReservedHost,
  PRIVATE_HOST_ERROR,
  unbracketHostname,
  validateImageUrl,
} from "./media-host.ts";
import { bestEffort } from "./safety.ts";

export { isPrivateOrReservedHost, validateImageUrl };

export type ResolvedHostAddress = {
  readonly address: string;
  readonly family: 4 | 6;
};

export type HostResolver = (hostname: string) => Promise<readonly ResolvedHostAddress[]>;

export type FetchHopFn = (
  url: URL,
  options: {
    signal: AbortSignal;
    resolved?: ResolvedHostAddress;
  },
) => Promise<Response>;

export type FetchImageOptions = {
  allowPrivateHosts?: boolean;
  maxRedirects?: number;
  timeoutMs?: number;
  resolveHost?: HostResolver;
  fetchHop?: FetchHopFn;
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

const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

const TIMEOUT_ERROR = "Image download timed out.";

const NETWORK_ERROR =
  "Could not download this image. Check the URL and connection; the image host must allow browser CORS access. Download the file and upload it instead if the host blocks access.";

async function resolveHopTarget(
  url: URL,
  options: FetchImageOptions,
): Promise<ResolvedHostAddress | undefined> {
  if (options.allowPrivateHosts) {
    return undefined;
  }

  if (!options.resolveHost) {
    if (!isIpLiteral(url.hostname)) {
      throw new MediaError({ message: "Image downloads require DNS host validation." });
    }

    return undefined;
  }

  let addresses: readonly ResolvedHostAddress[];

  try {
    addresses = await options.resolveHost(unbracketHostname(url.hostname));
  } catch (cause) {
    throw new MediaError({ message: NETWORK_ERROR, cause });
  }

  if (addresses.length === 0) {
    throw new MediaError({ message: NETWORK_ERROR });
  }

  if (addresses.some((entry) => isPrivateOrReservedHost(entry.address))) {
    throw new MediaError({ message: PRIVATE_HOST_ERROR });
  }

  return addresses[0];
}

async function fetchWithValidatedRedirects(
  initialUrl: URL,
  options: FetchImageOptions,
  signal: AbortSignal,
): Promise<{ response: Response; finalUrl: URL }> {
  const inBrowser = typeof document !== "undefined";

  if (inBrowser) {
    let response: Response;

    try {
      response = await fetch(initialUrl, { mode: "cors", credentials: "omit", signal });
    } catch (cause) {
      throw new MediaError({ message: signal.aborted ? TIMEOUT_ERROR : NETWORK_ERROR, cause });
    }

    if (response.type === "opaque" || response.type === "opaqueredirect") {
      throw new MediaError({ message: NETWORK_ERROR });
    }

    const finalUrl = response.url ? validateImageUrl(response.url, options) : initialUrl;
    return { response, finalUrl };
  }

  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const resolved = await resolveHopTarget(currentUrl, options);
    let response: Response;

    try {
      response = options.fetchHop
        ? await options.fetchHop(currentUrl, resolved ? { signal, resolved } : { signal })
        : await fetch(currentUrl, {
            mode: "cors",
            credentials: "omit",
            redirect: "manual",
            signal,
          });
    } catch (cause) {
      throw new MediaError({ message: signal.aborted ? TIMEOUT_ERROR : NETWORK_ERROR, cause });
    }

    if (response.type === "opaque" || response.type === "opaqueredirect") {
      throw new MediaError({ message: NETWORK_ERROR });
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();

      if (!location || hop === maxRedirects) {
        throw new MediaError({
          message: "Image download followed too many redirects or missed a Location header.",
        });
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new MediaError({ message: "Image redirect returned an invalid URL." });
      }

      currentUrl = validateImageUrl(nextUrl.href, options);
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new MediaError({ message: "Image download followed too many redirects." });
}

export async function fetchImageSource(
  source: string,
  maxBytes = 40 * 1024 * 1024,
  options: FetchImageOptions = {},
): Promise<{ blob: Blob; name: string }> {
  const url = validateImageUrl(source, options);

  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new InvalidInput({ message: "The image byte limit must be a positive integer." });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new InvalidInput({ message: "The image timeout must be a positive number." });
  }

  const limit =
    maxBytes >= 1024 * 1024 ? `${Math.round(maxBytes / 1024 / 1024)} MB` : `${maxBytes} bytes`;
  const tooLarge = `Image is too large. Choose an image under ${limit}.`;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new MediaError({ message: TIMEOUT_ERROR }));
  }, timeoutMs);

  try {
    const { response, finalUrl } = await fetchWithValidatedRedirects(
      url,
      options,
      controller.signal,
    );

    if (!response.ok) {
      await response.body?.cancel();
      const statusSuffix = response.statusText ? ` ${response.statusText}` : "";
      throw new MediaError({
        message: `Image download failed: HTTP ${response.status}${statusSuffix}. Check that the URL points to a public image.`,
      });
    }

    const contentType = response.headers.get("content-type") ?? "";
    const mime = (contentType.split(";", 1)[0] ?? "").trim().toLowerCase();

    if (!/^image\/[a-z0-9.+-]+$/.test(mime)) {
      await response.body?.cancel();
      throw new MediaError({
        message: `The URL did not return an image (${mime || "missing Content-Type"}). Use a direct image URL, not a page or share link.`,
      });
    }

    const declaredSize = response.headers.get("content-length");
    if (declaredSize && /^\d+$/.test(declaredSize) && Number(declaredSize) > maxBytes) {
      await response.body?.cancel();
      throw new MediaError({ message: tooLarge });
    }

    if (!response.body) {
      throw new MediaError({ message: "The image response was empty. Choose another image URL." });
    }

    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let size = 0;
    const onAbort = (): void => {
      void reader.cancel().catch(() => undefined);
    };
    controller.signal.addEventListener("abort", onAbort, { once: true });

    try {
      while (true) {
        if (controller.signal.aborted) {
          await reader.cancel();
          throw new MediaError({ message: TIMEOUT_ERROR });
        }

        let chunk: Awaited<ReturnType<typeof reader.read>>;

        try {
          chunk = await reader.read();
        } catch (cause) {
          throw new MediaError({
            message: controller.signal.aborted ? TIMEOUT_ERROR : NETWORK_ERROR,
            cause,
          });
        }

        if (chunk.done) {
          break;
        }

        size += chunk.value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          throw new MediaError({ message: tooLarge });
        }

        chunks.push(chunk.value);
      }
    } finally {
      controller.signal.removeEventListener("abort", onAbort);
      reader.releaseLock();
    }

    if (!size) {
      throw new MediaError({ message: "The image response was empty. Choose another image URL." });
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
  } finally {
    clearTimeout(timer);
  }
}
