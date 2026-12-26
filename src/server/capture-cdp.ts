import type { ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import * as Schema from "effect/Schema";
import { decodeInput, decodeOrNull, JsonObject } from "../core/decode.ts";
import { errorMessage, RenderError } from "../core/errors.ts";
import {
  findChromeBinary,
  registerCaptureDir,
  spawnChrome,
  terminateChrome,
  unregisterCaptureDir,
} from "./capture-process.ts";
import { errnoCode } from "./errors.ts";

const CAPTURE_TIMEOUT_MS = 60_000;

type CdpRequest = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  method: string,
  params?: typeof JsonObject.Type,
) => Promise<S["Type"]>;

const CdpTargets = Schema.Array(
  Schema.Struct({ type: Schema.String, webSocketDebuggerUrl: Schema.optionalKey(Schema.String) }),
);

const CdpMessage = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.optionalKey(Schema.Finite),
    method: Schema.optionalKey(Schema.String),
    result: Schema.optionalKey(JsonObject),
    error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
  }),
);

const Navigation = Schema.Struct({ errorText: Schema.optionalKey(Schema.String) });

export async function withCdpPage<T>(
  html: string,
  width: number,
  height: number,
  scale: number,
  run: (request: CdpRequest) => Promise<T>,
): Promise<T> {
  const chrome = findChromeBinary();
  if (!chrome) {
    throw new RenderError({
      message:
        "Headless rendering needs Chrome or Chromium installed (or DITHERED_CHROME set to its binary).",
    });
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
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();

  const failRequests = (error: Error): void => {
    for (const pendingRequest of pending.values()) {
      pendingRequest.reject(error);
    }

    pending.clear();
  };

  const send = (method: string, params: typeof JsonObject.Type): Promise<unknown> => {
    if (controller.signal.aborted) {
      return Promise.reject(controller.signal.reason);
    }

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new RenderError({ message: "Chrome debugger disconnected." }));
    }

    const id = ++sequence;
    const { promise, resolve: resolveReq, reject: rejectReq } = Promise.withResolvers<unknown>();
    pending.set(id, { resolve: resolveReq, reject: rejectReq });

    try {
      socket.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      pending.delete(id);
      rejectReq(error instanceof Error ? error : new RenderError({ message: String(error) }));
    }

    return promise;
  };

  const request: CdpRequest = async (schema, method, params = {}) => {
    const result = await send(method, params);

    try {
      return decodeInput(schema, result);
    } catch (cause) {
      throw new RenderError({
        message: `Chrome returned an invalid ${method} response: ${errorMessage(cause)}`,
        cause,
      });
    }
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
            : new RenderError({ message: String(controller.signal.reason) });
        failRequests(error);
        aborted.reject(error);
      },
      { once: true },
    );

    spawned.proc.once("error", (error) => {
      controller.abort(new RenderError({ message: `Could not launch Chrome: ${error.message}` }));
    });

    spawned.proc.once("exit", (code, signal) => {
      controller.abort(
        new RenderError({
          message: `Chrome exited before completing the render (${signal ?? code}).`,
        }),
      );
    });

    timer = setTimeout(() => {
      controller.abort(
        new RenderError({
          message: "Chrome render timed out after 60 seconds while loading or capturing the page.",
        }),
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
        throw new RenderError({ message: `Chrome debugger returned HTTP ${response.status}.` });
      }

      const targets = decodeOrNull(CdpTargets, await response.json());
      const target = targets?.find((entry) => entry.type === "page" && entry.webSocketDebuggerUrl);

      if (!target?.webSocketDebuggerUrl) {
        throw new RenderError({ message: "Chrome debugger did not expose a page target." });
      }

      const endpoint = new URL(target.webSocketDebuggerUrl);
      endpoint.hostname = "127.0.0.1";
      socket = new WebSocket(endpoint.toString());

      const connected = Promise.withResolvers<void>();
      socket.addEventListener("open", () => connected.resolve(), { once: true });
      socket.addEventListener(
        "error",
        () =>
          connected.reject(new RenderError({ message: "Could not connect to Chrome debugger." })),
        { once: true },
      );
      socket.addEventListener(
        "close",
        () =>
          connected.reject(
            new RenderError({ message: "Chrome debugger closed before connecting." }),
          ),
        { once: true },
      );

      await connected.promise;

      socket.addEventListener("message", (event) => {
        const message = decodeOrNull(CdpMessage, event.data);
        if (!message) {
          controller.abort(
            new RenderError({ message: "Chrome sent an invalid debugger message." }),
          );
          return;
        }

        if (message.method === "Page.loadEventFired") {
          loadPage?.();
        }

        if (message.id === undefined) {
          return;
        }
        const waiting = pending.get(message.id);
        pending.delete(message.id);

        if (message.error) {
          waiting?.reject(
            new RenderError({ message: `Chrome debugger: ${message.error.message}` }),
          );
        } else {
          waiting?.resolve(message.result);
        }
      });

      socket.addEventListener("close", () => {
        controller.abort(
          new RenderError({
            message: "Chrome debugger disconnected before completing the render.",
          }),
        );
      });
      socket.addEventListener("error", () => {
        controller.abort(new RenderError({ message: "Chrome debugger connection failed." }));
      });

      await request(JsonObject, "Page.enable");
      await request(JsonObject, "Emulation.setDeviceMetricsOverride", {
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
        request(Navigation, "Page.navigate", { url: pathToFileURL(pagePath).href }).then(
          ({ errorText }) => {
            if (errorText) {
              throw new RenderError({
                message: `Chrome could not load the render page: ${errorText}`,
              });
            }
          },
        ),
        loaded.promise,
      ]);

      return await run(request);
    };

    return await Promise.race([execute(), aborted.promise]);
  } finally {
    clearTimeout(timer);
    controller.abort(new RenderError({ message: "Render finished." }));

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
