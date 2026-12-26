import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import {
  cleanupCaptureResources,
  killChromeTree,
  registerCaptureDir,
  unregisterCaptureDir,
} from "../../src/server/capture-process.ts";
import { errnoCode } from "../../src/server/errors.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const tempDirs: string[] = [];

function isGroupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (errnoCode(error) === "ESRCH") {
      return false;
    }

    throw error;
  }
}

async function waitForGroupExit(pid: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (isGroupAlive(pid) && Date.now() < deadline) {
    await delay(20);
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("headless capture process security and signal cleanup", () => {
  test("never launches Chrome with --allow-file-access-from-files", async () => {
    const source = await readFile(resolve(REPO_ROOT, "src/server/capture-process.ts"), "utf8");
    expect(source).not.toContain("--allow-file-access-from-files");
  });

  test("tracks capture temp directories and removes them synchronously on cleanup", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dithered-capture-unit-"));
    tempDirs.push(dir);
    registerCaptureDir(dir);
    expect(existsSync(dir)).toBe(true);

    cleanupCaptureResources();
    expect(existsSync(dir)).toBe(false);
    unregisterCaptureDir(dir);
  });

  test("terminates detached capture child trees and removes temp dirs on SIGTERM", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dithered-capture-sig-"));
    tempDirs.push(dir);
    const captureDir = join(dir, "active-capture");
    const browserPath = join(dir, "stub-browser");
    await writeFile(browserPath, "#!/bin/sh\nsleep 120 &\nwait\n", { mode: 0o755 });

    const script = [
      'import { mkdirSync } from "node:fs";',
      'import { registerCaptureDir, spawnChrome } from "./src/server/capture-process.ts";',
      `const captureDir = ${JSON.stringify(captureDir)};`,
      "mkdirSync(captureDir, { recursive: true });",
      "registerCaptureDir(captureDir);",
      `const child = spawnChrome(${JSON.stringify(browserPath)}, captureDir);`,
      "console.log(JSON.stringify({ childPid: child.proc.pid }));",
      "setInterval(() => {}, 1000);",
    ].join("\n");

    const runner = spawn(process.execPath, ["--input-type=module", "-e", script], {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const childPid = await new Promise<number>((resolvePid, rejectPid) => {
      let stdout = "";
      let stderr = "";
      runner.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        const line = stdout.split("\n")[0]?.trim();
        if (line?.startsWith("{")) {
          const parsed = JSON.parse(line) as { childPid?: unknown };
          if (typeof parsed.childPid === "number") {
            resolvePid(parsed.childPid);
          }
        }
      });
      runner.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      runner.once("exit", (code) => {
        rejectPid(new Error(`Runner exited early (${code}): ${stderr}`));
      });
    });

    try {
      expect(existsSync(captureDir)).toBe(true);
      expect(isGroupAlive(childPid)).toBe(true);

      const exitCode = await new Promise<number | null>((resolveExit) => {
        runner.once("exit", (code) => resolveExit(code));
        runner.kill("SIGTERM");
      });

      expect(exitCode).toBe(143);
      expect(existsSync(captureDir)).toBe(false);

      await waitForGroupExit(childPid, 5_000);
      expect(isGroupAlive(childPid)).toBe(false);
    } finally {
      runner.kill("SIGKILL");
      killChromeTree({ pid: childPid }, "SIGKILL");
    }
  }, 15_000);
});
