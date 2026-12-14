#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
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
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port "${value}"`);
  }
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

const isLoopback = (host: string): boolean =>
  host === LOOPBACK || host === "localhost" || host === "::1";

function fileAt(pathname: string): string | null {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  const path = resolve(join(DIST, relative));
  if (path !== DIST && !path.startsWith(DIST + sep)) return null;
  return existsSync(path) && statSync(path).isFile() ? path : null;
}

function sendFile(res: ServerResponse, path: string): void {
  const type = MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
  const cache = path.startsWith(join(DIST, "assets") + sep)
    ? "public, max-age=31536000, immutable"
    : "no-cache";
  res.writeHead(200, { "content-type": type, "cache-control": cache });
  createReadStream(path).pipe(res);
}

function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", `http://${LOOPBACK}`);

  if (url.pathname === "/__health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ app: "dithered", ok: true }));
    return;
  }

  const file = fileAt(url.pathname);
  if (file) {
    sendFile(res, file);
    return;
  }

  if (extname(url.pathname)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  sendFile(res, join(DIST, "index.html"));
}

function serve(port: number, host: string): Promise<Server> {
  return new Promise((resolveServer, rejectServer) => {
    const server = createServer(handleRequest);
    server.once("error", rejectServer);
    server.listen(port, host, () => {
      server.off("error", rejectServer);
      resolveServer(server);
    });
  });
}

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true }).unref();
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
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
  console.error(`No build in ${DIST}. Run "pnpm run build" first.`);
  process.exit(1);
}

let server: Server;
try {
  server = await serve(options.port, options.host);
} catch (error) {
  if (errorCode(error) === "EADDRINUSE") {
    console.error(
      `Port ${options.port} is already in use. Pick another with --port, or stop the process holding it.`,
    );
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
}

const address = server.address() as AddressInfo | null;
const boundPort = address?.port ?? options.port;
const shownHost = options.host === "0.0.0.0" || options.host === "::" ? LOOPBACK : options.host;
const url = `http://${shownHost}:${boundPort}`;

console.log(`Dithered  ${url}`);
if (!isLoopback(options.host)) {
  console.log(`Listening on every interface. Anyone on this network can open ${url}.`);
}
console.log("Ctrl-C to stop.");

if (options.open) openBrowser(url);
