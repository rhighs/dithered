import type { ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { decodeInput, JsonObject } from "../../src/core/decode.ts";
import {
  findChromeBinary,
  spawnChrome,
  terminateChrome,
} from "../../src/server/capture-process.ts";
import { errnoCode } from "../../src/server/errors.ts";

export type CdpBrowserErrors = {
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
};

export type KeyPressOptions = {
  readonly ctrl?: boolean;
  readonly shift?: boolean;
  readonly times?: number;
};

export type CdpBrowserSession = {
  readonly navigate: (url: string) => Promise<void>;
  readonly evaluate: <T>(expression: string) => Promise<T>;
  readonly moveTo: (x: number, y: number) => Promise<void>;
  readonly hoverAt: (selector: string) => Promise<void>;
  readonly emulateMedia: (features: Readonly<Record<string, string>>) => Promise<void>;
  readonly press: (key: string, options?: KeyPressOptions) => Promise<void>;
  readonly send: (
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
  readonly errors: () => CdpBrowserErrors;
  readonly close: () => Promise<void>;
};

const NAMED_KEYS: Readonly<Record<string, { code: string; keyCode: number; text?: string }>> = {
  Backspace: { code: "Backspace", keyCode: 8 },
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Escape: { code: "Escape", keyCode: 27 },
  Tab: { code: "Tab", keyCode: 9 },
  " ": { code: "Space", keyCode: 32, text: " " },
  End: { code: "End", keyCode: 35 },
  Home: { code: "Home", keyCode: 36 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  "[": { code: "BracketLeft", keyCode: 219, text: "[" },
  "]": { code: "BracketRight", keyCode: 221, text: "]" },
};

function keyDefinition(key: string): { code: string; keyCode: number; text?: string } {
  const named = NAMED_KEYS[key];
  if (named) {
    return named;
  }

  if (!/^[a-z0-9]$/i.test(key)) {
    throw new Error(`No key definition for ${JSON.stringify(key)}.`);
  }

  const upper = key.toUpperCase();
  return {
    code: /\d/.test(key) ? `Digit${key}` : `Key${upper}`,
    keyCode: upper.charCodeAt(0),
    text: key,
  };
}

function formatRemoteArg(arg: unknown): string {
  if (typeof arg !== "object" || arg === null || Array.isArray(arg)) {
    return String(arg);
  }

  const record = arg as Record<string, unknown>;
  if (typeof record["value"] === "string") {
    return record["value"];
  }
  if (typeof record["description"] === "string") {
    return record["description"];
  }
  if (record["value"] !== undefined) {
    return JSON.stringify(record["value"]);
  }
  return String(record["type"] ?? "unknown");
}

export function cdpRecord(value: unknown): typeof JsonObject.Type {
  return decodeInput(JsonObject, value);
}

function formatExceptionDetails(raw: unknown): string {
  const details = cdpRecord(raw);
  const text = typeof details["text"] === "string" ? details["text"] : "Uncaught exception";
  const exception =
    typeof details["exception"] === "object" && details["exception"] !== null
      ? (details["exception"] as Record<string, unknown>)
      : null;
  const description =
    typeof exception?.["description"] === "string" ? exception["description"] : "";

  return description ? `${text}: ${description}` : text;
}

export async function openCdpBrowser(
  options: { width?: number; height?: number } = {},
): Promise<CdpBrowserSession> {
  const chrome = findChromeBinary();
  if (!chrome) {
    throw new Error("Headless E2E tests require Chrome or Chromium installed.");
  }

  const width = options.width ?? 1280;
  const height = options.height ?? 800;
  const profileRoot = await mkdtemp(resolve(tmpdir(), "dithered-e2e-chrome-"));
  const profileDir = resolve(profileRoot, "profile");
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  let browser: ChildProcess | undefined;
  let exited: Promise<void> | undefined;
  let socket: WebSocket | undefined;
  let sequence = 0;
  let loadWaiter: (() => void) | undefined;

  const pending = new Map<
    number,
    { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }
  >();

  const failPending = (error: Error): void => {
    for (const entry of pending.values()) {
      entry.reject(error);
    }

    pending.clear();
  };

  const request = (
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Chrome CDP socket is not open."));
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

  const close = async (): Promise<void> => {
    failPending(new Error("Chrome E2E session closed."));

    try {
      socket?.close();
    } finally {
      try {
        if (browser && exited) {
          await terminateChrome(browser, exited);
        }
      } finally {
        await rm(profileRoot, { recursive: true, force: true });
      }
    }
  };

  try {
    const spawned = spawnChrome(chrome, profileDir);
    browser = spawned.proc;
    exited = spawned.exited;

    let port = 0;
    const deadline = Date.now() + 30_000;

    while (!port && Date.now() < deadline) {
      if (browser.exitCode !== null || browser.signalCode !== null) {
        throw new Error(
          `Chrome exited before writing DevToolsActivePort (${browser.signalCode ?? browser.exitCode}).`,
        );
      }

      try {
        const activePort = await readFile(resolve(profileDir, "DevToolsActivePort"), "utf8");
        port = Number(activePort.split("\n")[0]);
      } catch (error) {
        if (errnoCode(error) !== "ENOENT") {
          throw error;
        }
      }

      if (!port) {
        await delay(25);
      }
    }

    if (!port) {
      throw new Error("Timed out waiting for Chrome DevToolsActivePort.");
    }

    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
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
      const message = cdpRecord(JSON.parse(String(event.data)));

      if (message["method"] === "Page.loadEventFired") {
        loadWaiter?.();
      } else if (message["method"] === "Runtime.consoleAPICalled") {
        const params = cdpRecord(message["params"]);
        if (params["type"] === "error") {
          const args = Array.isArray(params["args"])
            ? params["args"].map(formatRemoteArg).join(" ")
            : "";
          consoleErrors.push(args || "console.error");
        }
      } else if (message["method"] === "Runtime.exceptionThrown") {
        const params = cdpRecord(message["params"]);
        pageErrors.push(formatExceptionDetails(params["exceptionDetails"]));
      } else if (message["method"] === "Log.entryAdded") {
        const params = cdpRecord(message["params"]);
        const entry = cdpRecord(params["entry"]);
        if (entry["level"] === "error") {
          const text = typeof entry["text"] === "string" ? entry["text"] : "browser log error";
          consoleErrors.push(text);
        }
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
        waiting.reject(new Error(`CDP error: ${String(cdpRecord(message["error"])["message"])}`));
      } else {
        waiting.resolve(cdpRecord(message["result"]));
      }
    });

    await request("Page.enable");
    await request("Runtime.enable");
    await request("Log.enable");
    await request("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: width,
      screenHeight: height,
    });

    const navigate = async (url: string): Promise<void> => {
      const loaded = Promise.withResolvers<void>();
      loadWaiter = loaded.resolve;

      const navResult = await request("Page.navigate", { url });
      if (navResult["errorText"]) {
        loadWaiter = undefined;
        throw new Error(`Navigation to ${url} failed: ${String(navResult["errorText"])}`);
      }

      await Promise.race([
        loaded.promise,
        delay(15_000).then(() => {
          throw new Error(`Timed out waiting for ${url} load event.`);
        }),
      ]);
      loadWaiter = undefined;
    };

    const evaluate = async <T>(expression: string): Promise<T> => {
      const evaluated = await request("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });

      if (evaluated["exceptionDetails"]) {
        throw new Error(formatExceptionDetails(evaluated["exceptionDetails"]));
      }

      return cdpRecord(evaluated["result"])["value"] as T;
    };

    const moveTo = async (x: number, y: number): Promise<void> => {
      await request("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    };

    const hoverAt = async (selector: string): Promise<void> => {
      const { x, y } = await evaluate<{ x: number; y: number }>(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        el.scrollIntoView({ block: "center" });
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      })()`);
      await moveTo(x, y);
    };

    const emulateMedia = async (features: Readonly<Record<string, string>>): Promise<void> => {
      await request("Emulation.setEmulatedMedia", {
        features: Object.entries(features).map(([name, value]) => ({ name, value })),
      });
    };

    const press = async (key: string, options: KeyPressOptions = {}): Promise<void> => {
      const { code, keyCode, text } = keyDefinition(key);
      const event = {
        key,
        code,
        windowsVirtualKeyCode: keyCode,
        modifiers: (options.ctrl ? 2 : 0) + (options.shift ? 8 : 0),
      };

      for (let count = 0; count < (options.times ?? 1); count++) {
        await request("Input.dispatchKeyEvent", {
          ...event,
          type: "keyDown",
          autoRepeat: count > 0,
          ...(text !== undefined && !options.ctrl ? { text } : {}),
        });
      }

      await request("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
    };

    return {
      navigate,
      evaluate,
      moveTo,
      hoverAt,
      emulateMedia,
      press,
      send: request,
      errors: () => ({
        consoleErrors: [...consoleErrors],
        pageErrors: [...pageErrors],
      }),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
