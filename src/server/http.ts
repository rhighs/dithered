import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as Schema from "effect/Schema";
import { decodeOrNull } from "../core/decode.ts";
import type { FetchImageOptions } from "../core/media.ts";
import { bestEffort } from "../core/safety.ts";
import { createMcpHttpHandler } from "../mcp/http.ts";
import { EngineBackend } from "./backend.ts";
import { StudioBridge } from "./bridge.ts";
import { type CaptureFn, DitheredEngine, type SamplePixelsFn } from "./engine.ts";
import { ServerError } from "./errors.ts";
import { createRequestGuard, isLoopbackHost } from "./http-security.ts";
import { handleApiRequest, sendError } from "./routes.ts";
import { StudioStateStore } from "./state-store.ts";
import { serveStaticAsset } from "./static.ts";

export { isLoopbackHost };

export const DEFAULT_HOST = "127.0.0.1";

export const DEFAULT_PORT = 5199;

export type McpRequestHandler = {
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  close: () => Promise<void>;
};

export type StartServerOptions = {
  host?: string;
  port?: number;
  stateFile?: string;
  outDir?: string;
  distDir?: string;
  version?: string;
  capture?: CaptureFn;
  samplePixels?: SamplePixelsFn;
  fetchOptions?: FetchImageOptions;
  createMcpHandler?: (engine: DitheredEngine) => McpRequestHandler;
};

export type RunningDitheredServer = {
  readonly server: Server;
  readonly engine: DitheredEngine;
  readonly store: StudioStateStore;
  readonly bridge: StudioBridge;
  readonly host: string;
  readonly port: number;
  readonly url: string;
  close: () => Promise<void>;
};

export function resolvePackageRoot(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, "..", "..");
}

const ManifestSchema = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

export function readPackageVersion(): string {
  const manifest = bestEffort("the package manifest may be missing", () =>
    readFileSync(resolve(resolvePackageRoot(), "package.json"), "utf8"),
  );
  return decodeOrNull(ManifestSchema, manifest)?.version ?? "0.2.0";
}

export function formatPublicUrl(host: string, port: number): string {
  const shownHost = host === "0.0.0.0" || host === "::" ? DEFAULT_HOST : host;
  const formattedHost =
    shownHost.includes(":") && !shownHost.startsWith("[") ? `[${shownHost}]` : shownHost;
  return `http://${formattedHost}:${port}`;
}

function sendForbiddenMcp(res: ServerResponse, message: string): void {
  res.writeHead(403, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }));
}

export async function startDitheredServer(
  options: StartServerOptions = {},
): Promise<RunningDitheredServer> {
  const host = options.host ?? DEFAULT_HOST;
  const port = options.port ?? DEFAULT_PORT;
  const distDir = options.distDir ?? resolve(resolvePackageRoot(), "dist");
  const version = options.version ?? readPackageVersion();

  const store = await StudioStateStore.open(options.stateFile);
  const engine = new DitheredEngine({
    store,
    baseUrl: formatPublicUrl(host, port),
    version,
    ...(options.capture !== undefined ? { capture: options.capture } : {}),
    ...(options.samplePixels !== undefined ? { samplePixels: options.samplePixels } : {}),
    ...(options.fetchOptions !== undefined ? { fetchOptions: options.fetchOptions } : {}),
  });

  const bridge = new StudioBridge({
    getState: () => store.getState(),
    onStatePush: async (message, sender) => {
      await engine.applyUiStatePush(message, sender);
    },
    baseUrl: () => engine.getBaseUrl(),
  });

  engine.attachBridge(bridge);
  const mcpHandler = options.createMcpHandler
    ? options.createMcpHandler(engine)
    : createMcpHttpHandler(new EngineBackend(engine), {
        version,
        ...(options.outDir !== undefined ? { outDir: options.outDir } : {}),
        confineSavesToOutDir: true,
      });

  let requestGuard = createRequestGuard(host, port);

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${DEFAULT_HOST}`);
    const isMcp = url.pathname === "/mcp";
    const isApi = url.pathname === "/__health" || url.pathname.startsWith("/api/v1/");

    if (!requestGuard.isAllowedHost(req.headers.host)) {
      if (isMcp) {
        sendForbiddenMcp(res, "Forbidden: Invalid Host header.");
      } else if (isApi) {
        sendError(res, new ServerError(403, "forbidden-host", "Invalid Host header."));
      } else {
        res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
      }

      return;
    }

    if ((isMcp || isApi) && !requestGuard.isAllowedOrigin(req.headers.origin)) {
      if (isMcp) {
        sendForbiddenMcp(res, "Forbidden: Invalid Origin header.");
      } else {
        sendError(res, new ServerError(403, "forbidden-origin", "Invalid Origin header."));
      }

      return;
    }

    if (isMcp && mcpHandler) {
      void mcpHandler.handleRequest(req, res).catch((error) => {
        if (!res.headersSent) {
          sendError(res, error);
        }
      });
      return;
    }

    void handleApiRequest(req, res, url, engine)
      .then((handled) => {
        if (!handled) {
          serveStaticAsset(req, res, url, distDir);
        }
      })
      .catch((error) => {
        if (!res.headersSent) {
          sendError(res, error);
        }
      });
  });

  server.on("upgrade", (req, socket, head) => {
    if (
      !requestGuard.isAllowedHost(req.headers.host) ||
      !requestGuard.isAllowedOrigin(req.headers.origin)
    ) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${DEFAULT_HOST}`);
    if (url.pathname === "/ws") {
      bridge.handleUpgrade(req, socket, head);
      return;
    }

    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, host, () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  const address = server.address() as AddressInfo | null;
  const boundPort = address?.port ?? port;
  requestGuard = createRequestGuard(host, boundPort);
  const url = formatPublicUrl(host, boundPort);
  engine.setBaseUrl(url);

  const close = async (): Promise<void> => {
    await mcpHandler?.close();
    await bridge.close();
    await new Promise<void>((resolveClose, rejectClose) => {
      server.close((error) => {
        if (error) {
          rejectClose(error);
        } else {
          resolveClose();
        }
      });
    });
  };

  return { server, engine, store, bridge, host, port: boundPort, url, close };
}
