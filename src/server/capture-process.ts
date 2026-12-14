import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { errnoCode } from "./errors.ts";

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

const SIGNAL_EXIT_CODES: Readonly<Record<"SIGINT" | "SIGTERM", number>> = {
  SIGINT: 130,
  SIGTERM: 143,
};

const liveBrowsers = new Set<ChildProcess>();

const activeCaptureDirs = new Set<string>();

let signalHandlersInstalled = false;

function onProcessSignal(signal: "SIGINT" | "SIGTERM"): void {
  const otherListeners = process.listenerCount(signal) > 1;
  cleanupCaptureResources();

  if (!otherListeners) {
    process.exit(SIGNAL_EXIT_CODES[signal]);
  }
}

const onSigint = (): void => {
  onProcessSignal("SIGINT");
};

const onSigterm = (): void => {
  onProcessSignal("SIGTERM");
};

function syncSignalHandlers(): void {
  const hasResources = liveBrowsers.size > 0 || activeCaptureDirs.size > 0;

  if (hasResources && !signalHandlersInstalled) {
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);
    signalHandlersInstalled = true;
    return;
  }

  if (!hasResources && signalHandlersInstalled) {
    process.off("SIGINT", onSigint);
    process.off("SIGTERM", onSigterm);
    signalHandlersInstalled = false;
  }
}

export function findChromeBinary(): string | null {
  const candidates = [
    process.env["DITHERED_CHROME"],
    process.env["DITHER_CHROME"],
    ...CHROME_CANDIDATES,
  ].filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);

  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

export function killChromeTree(proc: Pick<ChildProcess, "pid">, signal: NodeJS.Signals): void {
  if (!proc.pid) {
    return;
  }

  try {
    if (process.platform !== "win32") {
      process.kill(-proc.pid, signal);
    } else {
      process.kill(proc.pid, signal);
    }
  } catch (error) {
    const code = errnoCode(error);
    if (code === "ESRCH") {
      return;
    }

    if (process.platform !== "win32" && code === "EPERM") {
      try {
        process.kill(proc.pid, signal);
      } catch (fallbackError) {
        const fallbackCode = errnoCode(fallbackError);
        if (fallbackCode !== "ESRCH" && fallbackCode !== "EPERM") {
          throw fallbackError;
        }
      }

      return;
    }

    throw error;
  }
}

export function registerCaptureDir(dir: string): void {
  activeCaptureDirs.add(dir);
  syncSignalHandlers();
}

export function unregisterCaptureDir(dir: string): void {
  activeCaptureDirs.delete(dir);
  syncSignalHandlers();
}

export function cleanupCaptureResources(): void {
  for (const proc of liveBrowsers) {
    try {
      killChromeTree(proc, "SIGKILL");
    } catch (error) {
      console.error("[dithered-capture] failed to terminate Chrome process group", error);
    }
  }

  liveBrowsers.clear();

  for (const dir of activeCaptureDirs) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      console.error("[dithered-capture] failed to remove capture directory", error);
    }
  }

  activeCaptureDirs.clear();
  syncSignalHandlers();
}

process.once("exit", cleanupCaptureResources);

export type SpawnedChrome = {
  readonly proc: ChildProcess;
  readonly exited: Promise<void>;
};

export function spawnChrome(binary: string, profileDir: string): SpawnedChrome {
  const proc = spawn(
    binary,
    [
      "--headless=new",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      `--user-data-dir=${resolve(profileDir)}`,
      "about:blank",
    ],
    { stdio: "ignore", detached: process.platform !== "win32" },
  );

  liveBrowsers.add(proc);
  syncSignalHandlers();
  const closed = Promise.withResolvers<void>();

  proc.once("close", () => {
    liveBrowsers.delete(proc);
    syncSignalHandlers();
    closed.resolve();
  });

  return { proc, exited: closed.promise };
}

export async function terminateChrome(proc: ChildProcess, exited: Promise<void>): Promise<void> {
  killChromeTree(proc, "SIGTERM");
  const force = setTimeout(() => {
    killChromeTree(proc, "SIGKILL");
  }, 2_000);

  try {
    await exited;
    killChromeTree(proc, "SIGKILL");
  } finally {
    clearTimeout(force);
  }
}
