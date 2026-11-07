#!/usr/bin/env bun
/* Serve the built studio on this machine. The app is plain static files, so
   the same dist/ directory runs behind any static host with no server code. */

import { existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const DIST = resolve(ROOT, "dist");
const DEFAULT_PORT = 5199;
const LOOPBACK = "127.0.0.1";

const MIME: Record<string, string> = {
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

type Options = { port: number; host: string; open: boolean };

const USAGE = `Usage: dithered [--port 5199] [--host 127.0.0.1] [--no-open]

  --port     Port to listen on (default 5199, or DITHER_PORT)
  --host     Interface to bind (default 127.0.0.1; use 0.0.0.0 to share)
  --no-open  Do not open a browser tab
  --help     Show this message`;

function parsePort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid port "${value}"`);
  return port;
}

function parseArgs(argv: string[]): Options | null {
  const options: Options = {
    port: parsePort(process.env.DITHER_PORT ?? String(DEFAULT_PORT)),
    host: process.env.DITHER_HOST ?? LOOPBACK,
    open: true,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--help" || arg === "-h") return null;
    else if (arg === "--no-open") options.open = false;
    else if (arg === "--port") options.port = parsePort(argv[++i] ?? "");
    else if (arg.startsWith("--port=")) options.port = parsePort(arg.slice("--port=".length));
    else if (arg === "--host") options.host = argv[++i] ?? "";
    else if (arg.startsWith("--host=")) options.host = arg.slice("--host=".length);
    else throw new Error(`Unknown option "${arg}"`);
  }

  if (!options.host) throw new Error("--host needs an interface");
  return options;
}

const isLoopback = (host: string): boolean => host === LOOPBACK || host === "localhost" || host === "::1";

/** A file inside dist/, or null when the path escapes it or does not exist. */
function fileAt(pathname: string): string | null {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  const path = resolve(join(DIST, relative));
  if (path !== DIST && !path.startsWith(DIST + sep)) return null;
  return existsSync(path) && statSync(path).isFile() ? path : null;
}

function response(path: string): Response {
  const type = MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
  // Vite fingerprints everything under assets/; the shell must stay fresh.
  const cache = path.startsWith(join(DIST, "assets") + sep) ? "public, max-age=31536000, immutable" : "no-cache";
  return new Response(Bun.file(path), { headers: { "content-type": type, "cache-control": cache } });
}

function serve(port: number, host: string): Bun.Server<undefined> {
  return Bun.serve({
    port,
    hostname: host,
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/__health") return Response.json({ app: "dithered", ok: true });

      const file = fileAt(url.pathname);
      if (file) return response(file);

      // A client-side route falls back to the shell; a missing asset is a 404.
      if (extname(url.pathname)) return new Response("Not found", { status: 404 });
      return response(join(DIST, "index.html"));
    },
  });
}

function openBrowser(url: string): void {
  const command = process.platform === "darwin" ? ["open", url] : process.platform === "win32" ? ["cmd", "/c", "start", "", url] : ["xdg-open", url];
  Bun.spawn(command, { stdio: ["ignore", "ignore", "ignore"] }).unref();
}

let options: Options | null;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(USAGE);
  process.exit(1);
}

if (!options) {
  console.log(USAGE);
  process.exit(0);
}

if (!existsSync(join(DIST, "index.html"))) {
  console.error(`No build in ${DIST}. Run "bun run build" first.`);
  process.exit(1);
}

let server: ReturnType<typeof serve>;
try {
  server = serve(options.port, options.host);
} catch (error) {
  const code = (error as { code?: string }).code;
  if (code === "EADDRINUSE") {
    console.error(`Port ${options.port} is already in use. Pick another with --port, or stop the process holding it.`);
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
}

const shownHost = options.host === "0.0.0.0" || options.host === "::" ? LOOPBACK : options.host;
const url = `http://${shownHost}:${server.port}`;

console.log(`Dithered  ${url}`);
if (!isLoopback(options.host)) console.log(`Listening on every interface. Anyone on this network can open ${url}.`);
console.log("Ctrl-C to stop.");

if (options.open) openBrowser(url);
