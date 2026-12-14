import type { ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  findChromeBinary,
  registerCaptureDir,
  spawnChrome,
  terminateChrome,
  unregisterCaptureDir,
} from "./capture-process.ts";
import { errnoCode } from "./errors.ts";

const CAPTURE_TIMEOUT_MS = 60_000;

export type CdpClient = {
  request: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

export function cdpRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Chrome returned an invalid debugger response.");
  }

  return value as Record<string, unknown>;
}

export function cdpCoordinate(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Chrome returned invalid screenshot coordinates.");
  }

  return value;
}

export async function withCdpPage<T>(
  html: string,
  width: number,
  height: number,
  scale: number,
  run: (cdp: CdpClient) => Promise<T>,
): Promise<T> {
  const chrome = findChromeBinary();
  if (!chrome) {
    throw new Error(
      "Headless rendering needs Chrome or Chromium installed (or DITHERED_CHROME set to its binary).",
    );
  }

  const dir = await mkdtemp(resolve(tmpdir(), "dithered-capture-"));
  registerCaptureDir(dir);
  const controller = new AbortController();
  let socket: WebSocket | undefined;
  let browser: ChildProcess | undefined;
  let exited: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let loadPage: (() => void) | undefined;
  let sequence = 0;

  const pending = new Map<
    number,
    { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }
  >();

  const failRequests = (error: Error): void => {
    for (const pendingRequest of pending.values()) {
      pendingRequest.reject(error);
    }

    pending.clear();
  };

  const request = (
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> => {
    if (controller.signal.aborted) {
      return Promise.reject(controller.signal.reason);
    }

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Chrome debugger disconnected."));
    }

    const id = ++sequence;
    const {
      promise,
      resolve: resolveReq,
      reject: rejectReq,
    } = Promise.withResolvers<Record<string, unknown>>();
    pending.set(id, { resolve: resolveReq, reject: rejectReq });

    try {
      socket.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      pending.delete(id);
      rejectReq(error instanceof Error ? error : new Error(String(error)));
    }

    return promise;
  };

  try {
    const pagePath = resolve(dir, "page.html");
    await writeFile(pagePath, html);

    const spawned = spawnChrome(chrome, resolve(dir, "profile"));
    browser = spawned.proc;
    exited = spawned.exited;

    const aborted = Promise.withResolvers<never>();
    controller.signal.addEventListener(
      "abort",
      () => {
        const error =
          controller.signal.reason instanceof Error
            ? controller.signal.reason
            : new Error(String(controller.signal.reason));
        failRequests(error);
        aborted.reject(error);
      },
      { once: true },
    );

    spawned.proc.once("error", (error) => {
      controller.abort(new Error(`Could not launch Chrome: ${error.message}`));
    });

    spawned.proc.once("exit", (code, signal) => {
      controller.abort(
        new Error(`Chrome exited before completing the render (${signal ?? code}).`),
      );
    });

    timer = setTimeout(() => {
      controller.abort(
        new Error("Chrome render timed out after 60 seconds while loading or capturing the page."),
      );
    }, CAPTURE_TIMEOUT_MS);

    const execute = async (): Promise<T> => {
      let port = 0;

      while (!port) {
        controller.signal.throwIfAborted();

        try {
          const activePort = await readFile(resolve(dir, "profile", "DevToolsActivePort"), "utf8");
          port = Number(activePort.split("\n")[0]);
        } catch (error) {
          if (errnoCode(error) !== "ENOENT") {
            throw error;
          }
        }

        if (!port) {
          await delay(25, undefined, { signal: controller.signal });
        }
      }

      const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Chrome debugger returned HTTP ${response.status}.`);
      }

      const targets: unknown = await response.json();
      if (!Array.isArray(targets)) {
        throw new Error("Chrome debugger returned an invalid target list.");
      }

      const target = targets
        .map(cdpRecord)
        .find(
          (entry) => entry["type"] === "page" && typeof entry["webSocketDebuggerUrl"] === "string",
        );

      if (typeof target?.["webSocketDebuggerUrl"] !== "string") {
        throw new Error("Chrome debugger did not expose a page target.");
      }

      const endpoint = new URL(target["webSocketDebuggerUrl"]);
      endpoint.hostname = "127.0.0.1";
      socket = new WebSocket(endpoint.toString());

      const connected = Promise.withResolvers<void>();
      socket.addEventListener("open", () => connected.resolve(), { once: true });
      socket.addEventListener(
        "error",
        () => connected.reject(new Error("Could not connect to Chrome debugger.")),
        { once: true },
      );
      socket.addEventListener(
        "close",
        () => connected.reject(new Error("Chrome debugger closed before connecting.")),
        { once: true },
      );

      await connected.promise;

      socket.addEventListener("message", (event) => {
        try {
          const message = cdpRecord(JSON.parse(String(event.data)));
          if (message["method"] === "Page.loadEventFired") {
            loadPage?.();
          }

          if (typeof message["id"] !== "number") {
            return;
          }
          const waiting = pending.get(message["id"]);
          if (!waiting) {
            return;
          }
          pending.delete(message["id"]);

          if (message["error"]) {
            waiting.reject(
              new Error(`Chrome debugger: ${String(cdpRecord(message["error"])["message"])}`),
            );
          } else {
            waiting.resolve(cdpRecord(message["result"]));
          }
        } catch (error) {
          controller.abort(new Error(`Invalid Chrome debugger message: ${String(error)}`));
        }
      });

      socket.addEventListener("close", () => {
        controller.abort(new Error("Chrome debugger disconnected before completing the render."));
      });
      socket.addEventListener("error", () => {
        controller.abort(new Error("Chrome debugger connection failed."));
      });

      await request("Page.enable");
      await request("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
        screenWidth: width,
        screenHeight: height,
      });

      const loaded = Promise.withResolvers<void>();
      loadPage = loaded.resolve;

      await Promise.all([
        request("Page.navigate", { url: pathToFileURL(pagePath).href }).then((result) => {
          if (result["errorText"]) {
            throw new Error(`Chrome could not load the render page: ${result["errorText"]}`);
          }
        }),
        loaded.promise,
      ]);

      return await run({ request });
    };

    return await Promise.race([execute(), aborted.promise]);
  } finally {
    clearTimeout(timer);
    controller.abort(new Error("Render finished."));

    try {
      socket?.close();
    } finally {
      try {
        if (browser && exited) {
          await terminateChrome(browser, exited);
        }
      } finally {
        try {
          await rm(dir, { recursive: true, force: true });
        } finally {
          unregisterCaptureDir(dir);
        }
      }
    }
  }
}
