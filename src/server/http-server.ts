import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FetchImageOptions } from "../core/media.ts";
import { createMcpHttpHandler } from "../mcp/http.ts";
import { EngineBackend } from "./backend.ts";
import { StudioBridge } from "./bridge.ts";
import { type CaptureFn, DitheredEngine, type SamplePixelsFn } from "./engine.ts";
import { handleApiRequest, sendError } from "./routes.ts";
import { StudioStateStore } from "./state-store.ts";
import { serveStaticAsset } from "./static.ts";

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

export function readPackageVersion(): string {
  try {
    const manifestPath = resolve(resolvePackageRoot(), "package.json");
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8")) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : "0.1.0";
  } catch {
    return "0.1.0";
  }
}

export function formatPublicUrl(host: string, port: number): string {
  const shownHost = host === "0.0.0.0" || host === "::" ? DEFAULT_HOST : host;
  return `http://${shownHost}:${port}`;
}

export function isLoopbackHost(host: string): boolean {
  return host === DEFAULT_HOST || host === "localhost" || host === "::1";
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
    : createMcpHttpHandler(new EngineBackend(engine), { version });

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${DEFAULT_HOST}`);

    if (url.pathname === "/mcp" && mcpHandler) {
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
  const url = formatPublicUrl(host, boundPort);
  engine.setBaseUrl(url);

  const close = async (): Promise<void> => {
    await mcpHandler?.close();
    await bridge.close();
    await new Promise<void>((resolveClose, rejectClose) => {
      server.close((error) => {
        if (error) rejectClose(error);
        else resolveClose();
      });
    });
  };

  return { server, engine, store, bridge, host, port: boundPort, url, close };
}
