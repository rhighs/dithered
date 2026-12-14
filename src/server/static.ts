import { createReadStream, existsSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const MIME_TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function decodePathname(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

export function resolveStaticPath(distDir: string, pathname: string): string | null {
  const decoded = decodePathname(pathname);
  if (decoded === null || decoded.includes("\0")) {
    return null;
  }

  const root = resolve(distDir);
  const relative = normalize(decoded).replace(/^([/\\])+/, "");
  const fullPath = resolve(join(root, relative));

  if (fullPath !== root && !fullPath.startsWith(root + sep)) {
    return null;
  }

  return existsSync(fullPath) && statSync(fullPath).isFile() ? fullPath : null;
}

function streamFile(
  res: ServerResponse,
  distDir: string,
  filePath: string,
  headOnly: boolean,
): void {
  const type = MIME_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream";
  const assetsDir = resolve(distDir, "assets") + sep;
  const cache = filePath.startsWith(assetsDir) ? "public, max-age=31536000, immutable" : "no-cache";

  if (headOnly) {
    res.writeHead(200, { "content-type": type, "cache-control": cache });
    res.end();
    return;
  }

  const stream = createReadStream(filePath);

  stream.once("open", () => {
    if (!res.headersSent) {
      res.writeHead(200, { "content-type": type, "cache-control": cache });
    }

    stream.pipe(res);
  });

  stream.once("error", () => {
    if (!res.headersSent) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
    } else if (!res.writableEnded) {
      res.destroy();
    }
  });

  res.once("close", () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  });
}

export function serveStaticAsset(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  distDir: string,
): void {
  const method = req.method ?? "GET";
  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
    res.end("Method not allowed");
    return;
  }

  const headOnly = method === "HEAD";
  const file = resolveStaticPath(distDir, url.pathname);

  if (file) {
    streamFile(res, distDir, file, headOnly);
    return;
  }

  if (extname(url.pathname)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const indexPath = resolve(distDir, "index.html");
  if (!existsSync(indexPath)) {
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    res.end(`Studio web assets not found in ${distDir}. Run "pnpm run build" first.`);
    return;
  }

  streamFile(res, distDir, indexPath, headOnly);
}
