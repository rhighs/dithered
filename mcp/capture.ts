import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const CHROMES = [
  process.env.DITHER_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((path): path is string => Boolean(path));

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Chrome returned an invalid debugger response.");
  return value as Record<string, unknown>;
}

function coordinate(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Chrome returned invalid screenshot coordinates.");
  return value;
}

/** Capture at the requested CSS viewport and device scale, without resizing its layout for long pages. */
export async function screenshot(
  html: string,
  width: number,
  height: number,
  scale = 1,
  options: { fullPage?: boolean; section?: string } = {},
): Promise<Buffer> {
  if (![width, height, scale].every((value) => Number.isFinite(value) && value > 0) || !Number.isInteger(width) || !Number.isInteger(height)) {
    throw new Error("Screenshot width and height must be positive integers, and scale must be positive and finite.");
  }
  const checkSize = (cssWidth: number, cssHeight: number) => {
    const pixelsWide = Math.ceil(cssWidth * scale);
    const pixelsHigh = Math.ceil(cssHeight * scale);
    // Bound raw bitmap memory to 160 MB and each physical edge to 32,768 pixels.
    if (pixelsWide > 32_768 || pixelsHigh > 32_768 || pixelsWide * pixelsHigh > 40_000_000) {
      throw new Error(`Screenshot is too large (${pixelsWide}×${pixelsHigh} pixels). Request a section, smaller viewport, or lower device scale; the limit is 40 million pixels and 32,768 pixels per edge.`);
    }
  };
  checkSize(width, height);
  const chrome = CHROMES.find((path) => existsSync(path));
  if (!chrome) throw new Error("Screenshots need Chrome or Chromium installed (or DITHER_CHROME set to its binary).");
  const dir = await mkdtemp(resolve(tmpdir(), "dither-capture-"));
  const controller = new AbortController();
  let socket: WebSocket | undefined;
  let browser: ChildProcess | undefined;
  let exited: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let loadPage: (() => void) | undefined;
  let sequence = 0;
  const pending = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  const failRequests = (error: Error) => {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  const killBrowser = (signal: NodeJS.Signals) => {
    if (!browser?.pid) return;
    try {
      // Chrome's helpers share this process group, so timeout cleanup cannot leave renderers behind.
      if (process.platform !== "win32") process.kill(-browser.pid, signal);
      else browser.kill(signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  };
  const request = (method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
    if (controller.signal.aborted) return Promise.reject(controller.signal.reason);
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Chrome debugger disconnected."));
    const id = ++sequence;
    const { promise, resolve, reject } = Promise.withResolvers<Record<string, unknown>>();
    pending.set(id, { resolve, reject });
    try {
      socket.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
    return promise;
  };

  try {
    const page = resolve(dir, "page.html");
    await writeFile(page, html);
    browser = spawn(chrome, [
      "--headless=new",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      `--user-data-dir=${resolve(dir, "profile")}`,
      "about:blank",
    ], { stdio: "ignore", detached: process.platform !== "win32" });
    const closed = Promise.withResolvers<void>();
    exited = closed.promise;
    browser.once("close", () => closed.resolve());
    const aborted = Promise.withResolvers<never>();
    controller.signal.addEventListener("abort", () => {
      const error = controller.signal.reason as Error;
      failRequests(error);
      aborted.reject(error);
    }, { once: true });
    browser.once("error", (error) => controller.abort(new Error(`Could not launch Chrome: ${error.message}`)));
    browser.once("exit", (code, signal) => {
      controller.abort(new Error(`Chrome exited before completing the screenshot (${signal ?? code}).`));
    });
    timer = setTimeout(() => controller.abort(new Error("Chrome screenshot timed out after 60 seconds while loading or capturing the page.")), 60_000);

    const capture = async (): Promise<Buffer> => {
      let port = 0;
      while (!port) {
        controller.signal.throwIfAborted();
        try {
          port = Number((await readFile(resolve(dir, "profile", "DevToolsActivePort"), "utf8")).split("\n")[0]);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        if (!port) await delay(25, undefined, { signal: controller.signal });
      }
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Chrome debugger returned HTTP ${response.status}.`);
      const targets: unknown = await response.json();
      if (!Array.isArray(targets)) throw new Error("Chrome debugger returned an invalid target list.");
      const target = targets.map(record).find((entry) => entry.type === "page" && typeof entry.webSocketDebuggerUrl === "string");
      if (typeof target?.webSocketDebuggerUrl !== "string") throw new Error("Chrome debugger did not expose a page target.");
      const endpoint = new URL(target.webSocketDebuggerUrl);
      endpoint.hostname = "127.0.0.1";
      socket = new WebSocket(endpoint.toString());
      const connected = Promise.withResolvers<void>();
      socket.addEventListener("open", () => connected.resolve(), { once: true });
      socket.addEventListener("error", () => connected.reject(new Error("Could not connect to Chrome debugger.")), { once: true });
      socket.addEventListener("close", () => connected.reject(new Error("Chrome debugger closed before connecting.")), { once: true });
      await connected.promise;
      socket.addEventListener("message", (event) => {
        try {
          const message = record(JSON.parse(String(event.data)));
          if (message.method === "Page.loadEventFired") loadPage?.();
          if (typeof message.id !== "number") return;
          const waiting = pending.get(message.id);
          if (!waiting) return;
          pending.delete(message.id);
          if (message.error) waiting.reject(new Error(`Chrome debugger: ${String(record(message.error).message)}`));
          else waiting.resolve(record(message.result));
        } catch (error) {
          controller.abort(new Error(`Invalid Chrome debugger message: ${String(error)}`));
        }
      });
      socket.addEventListener("close", () => controller.abort(new Error("Chrome debugger disconnected before completing the screenshot.")));
      socket.addEventListener("error", () => controller.abort(new Error("Chrome debugger connection failed.")));
      await request("Page.enable");
      await request("Emulation.setDeviceMetricsOverride", {
        width, height, deviceScaleFactor: scale, mobile: false,
        screenWidth: width, screenHeight: height,
      });
      // Device metrics set the real CSS viewport, including widths below Chrome's window minimum.
      const loaded = Promise.withResolvers<void>();
      loadPage = loaded.resolve;
      await Promise.all([
        request("Page.navigate", { url: pathToFileURL(page).href }).then((result) => {
          if (result.errorText) throw new Error(`Chrome could not load the screenshot page: ${result.errorText}`);
        }),
        loaded.promise,
      ]);
      const ready = await request("Runtime.evaluate", {
        expression: `(async () => {
          for (const image of document.images) image.loading = 'eager';
          await Promise.all(Array.from(document.images, async image => {
            if (!image.complete) {
              const loaded = Promise.withResolvers();
              image.addEventListener('load', loaded.resolve, { once: true });
              image.addEventListener('error', loaded.resolve, { once: true });
              await loaded.promise;
            }
            await image.decode().catch(() => {});
          }));
          await document.fonts.ready;
          const painted = Promise.withResolvers();
          requestAnimationFrame(() => requestAnimationFrame(painted.resolve));
          await painted.promise;
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (ready.exceptionDetails) throw new Error(`Chrome could not prepare the screenshot: ${String(record(ready.exceptionDetails).text)}`);

      let clip = { x: 0, y: 0, width, height, scale: 1 };
      if (options.section !== undefined) {
        const section = await request("Runtime.evaluate", {
          expression: `(() => {
            const node = Array.from(document.querySelectorAll('[data-section-id]')).find(node => node.getAttribute('data-section-id') === ${JSON.stringify(options.section)});
            if (!node) return null;
            const rect = node.getBoundingClientRect();
            return { x: rect.left + scrollX, y: rect.top + scrollY, width: rect.width, height: rect.height };
          })()`,
          returnByValue: true,
        });
        if (section.exceptionDetails) throw new Error(`Chrome could not measure section ${JSON.stringify(options.section)}.`);
        const value = record(section.result).value;
        if (!value) throw new Error(`Landing section ${JSON.stringify(options.section)} was not found. Use get_landing to list the current section IDs.`);
        const bounds = record(value);
        const x = Math.floor(coordinate(bounds.x));
        const y = Math.floor(coordinate(bounds.y));
        clip = { x, y, width: Math.ceil(coordinate(bounds.x) + coordinate(bounds.width)) - x, height: Math.ceil(coordinate(bounds.y) + coordinate(bounds.height)) - y, scale: 1 };
      } else if (options.fullPage) {
        const metrics = await request("Page.getLayoutMetrics");
        const content = record(metrics.cssContentSize);
        clip = { x: 0, y: 0, width: Math.ceil(Math.max(width, coordinate(content.width))), height: Math.ceil(Math.max(height, coordinate(content.height))), scale: 1 };
      }
      if (![clip.x, clip.y, clip.width, clip.height].every(Number.isFinite) || clip.width <= 0 || clip.height <= 0) {
        throw new Error("The requested screenshot area has no visible size.");
      }
      checkSize(clip.width, clip.height);
      const result = await request("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, fromSurface: true, clip });
      if (typeof result.data !== "string" || !result.data) throw new Error("Chrome did not produce a screenshot.");
      return Buffer.from(result.data, "base64");
    };
    return await Promise.race([capture(), aborted.promise]);
  } finally {
    clearTimeout(timer);
    controller.abort(new Error("Screenshot capture finished."));
    try {
      socket?.close();
    } finally {
      try {
        if (browser) {
          killBrowser("SIGTERM");
          const force = setTimeout(() => killBrowser("SIGKILL"), 2_000);
          try {
            await exited;
            // Kill helpers surviving their browser before removing the temporary profile.
            killBrowser("SIGKILL");
          } finally {
            clearTimeout(force);
          }
        }
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  }
}
