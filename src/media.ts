const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "image/avif": "avif", "image/svg+xml": "svg", "image/bmp": "bmp", "image/tiff": "tiff",
  "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico",
};

/** Download readable image bytes in browsers and Bun; never bypass browser CORS. */
export async function fetchImageSource(source: string, maxBytes = 40 * 1024 * 1024): Promise<{ blob: Blob; name: string }> {
  let url: URL;
  try { url = new URL(source.trim()); } catch { throw new Error("Enter a complete HTTP(S) image URL."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Image downloads require an HTTP(S) URL.");
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new Error("The image byte limit must be a positive integer.");
  const limit = maxBytes >= 1024 * 1024 ? `${Math.round(maxBytes / 1024 / 1024)} MB` : `${maxBytes} bytes`;
  const tooLarge = `Image is too large. Choose an image under ${limit}.`;
  const networkError = "Could not download this image. Check the URL and connection; the image host must allow browser CORS access. Download the file and upload it instead if the host blocks access.";
  let response: Response;
  try { response = await fetch(url, { mode: "cors", credentials: "omit" }); }
  catch { throw new Error(networkError); }
  if (response.type === "opaque" || response.type === "opaqueredirect") throw new Error(networkError);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Image download failed: HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}. Check that the URL points to a public image.`);
  }
  const mime = (response.headers.get("content-type") ?? "").split(";", 1)[0]!.trim().toLowerCase();
  if (!/^image\/[a-z0-9.+-]+$/.test(mime)) {
    await response.body?.cancel();
    throw new Error(`The URL did not return an image (${mime || "missing Content-Type"}). Use a direct image URL, not a page or share link.`);
  }
  const declaredSize = response.headers.get("content-length");
  if (declaredSize && /^\d+$/.test(declaredSize) && Number(declaredSize) > maxBytes) {
    await response.body?.cancel();
    throw new Error(tooLarge);
  }
  if (!response.body) throw new Error("The image response was empty. Choose another image URL.");
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  try {
    while (true) {
      let chunk: Awaited<ReturnType<typeof reader.read>>;
      try { chunk = await reader.read(); } catch { throw new Error(networkError); }
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(tooLarge);
      }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  if (!size) throw new Error("The image response was empty. Choose another image URL.");
  let name = new URL(response.url || url.href).pathname.split("/").pop() || "image";
  try { name = decodeURIComponent(name); } catch { /* A malformed filename does not invalidate readable image bytes. */ }
  const extension = IMAGE_EXTENSIONS[mime];
  if (extension && !name.toLowerCase().endsWith(`.${extension}`)) name = `${name.replace(/\.(?:png|jpe?g|webp|gif|avif|bmp|svg|ico|tiff?)$/i, "")}.${extension}`;
  return { blob: new Blob(chunks, { type: mime }), name };
}
