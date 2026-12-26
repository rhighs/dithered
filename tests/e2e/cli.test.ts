import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import {
  makeTempDir,
  parsePngDimensions,
  removeTempDirs,
  runBuiltCli,
  spawnServeProcess,
} from "./harness.ts";

const tempDirs: string[] = [];

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const task = cleanups.pop();
    if (task) {
      await task();
    }
  }

  await removeTempDirs(tempDirs);
});

describe("built CLI end-to-end (dist-node/cli/index.js)", () => {
  test("exercises help, options, status, design, export, and real PNG renders against dithered serve", async () => {
    const dir = await makeTempDir("dithered-e2e-cli-");
    tempDirs.push(dir);
    const stateFile = join(dir, "state.json");

    const serve = await spawnServeProcess({ stateFile });
    cleanups.push(() => serve.close());

    const help = await runBuiltCli(["--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("dithered serve");
    expect(help.stdout).toContain("dithered mcp");
    expect(help.stdout).not.toMatch(/\b(deck|landing)\b/i);

    const options = await runBuiltCli(["options", "--url", serve.url, "--json"]);
    expect(options.exitCode).toBe(0);
    const optionsJson = JSON.parse(options.stdout) as {
      patterns: { id: string }[];
      presets: { id: string }[];
    };
    expect(optionsJson.patterns.length).toBeGreaterThan(15);
    expect(optionsJson.presets.some((preset) => preset.id === "paper-folds")).toBe(true);

    const status = await runBuiltCli(["status", "--url", serve.url, "--json"]);
    expect(status.exitCode).toBe(0);
    const statusJson = JSON.parse(status.stdout) as {
      running: boolean;
      mode: string;
      app: string;
      ok: boolean;
    };
    expect(statusJson.running).toBe(true);
    expect(statusJson.mode).toBe("server");
    expect(statusJson.app).toBe("dithered");
    expect(statusJson.ok).toBe(true);

    const initialDesign = await runBuiltCli(["design", "get", "--url", serve.url]);
    expect(initialDesign.exitCode).toBe(0);
    const initialDesignJson = JSON.parse(initialDesign.stdout) as {
      design: { mode: string };
    };
    expect(initialDesignJson.design.mode).toBe("avatar");

    const setDesign = await runBuiltCli([
      "design",
      "set",
      "--url",
      serve.url,
      "--mode",
      "background",
      "--preset",
      "paper-folds",
      "--params",
      '{"cells":64,"seed":21}',
    ]);
    expect(setDesign.exitCode).toBe(0);
    const setDesignJson = JSON.parse(setDesign.stdout) as {
      design: { mode: string; background: { pattern: string; cells: number; seed: number } };
    };
    expect(setDesignJson.design.mode).toBe("background");
    expect(setDesignJson.design.background.pattern).toBe("folds");
    expect(setDesignJson.design.background.cells).toBe(64);
    expect(setDesignJson.design.background.seed).toBe(21);

    const randomizedA = await runBuiltCli([
      "design",
      "randomize",
      "--url",
      serve.url,
      "--mode",
      "background",
      "--seed",
      "42",
    ]);
    expect(randomizedA.exitCode).toBe(0);
    const randomizedAJson = JSON.parse(randomizedA.stdout) as {
      design: { background: Record<string, unknown> };
    };

    const undone = await runBuiltCli(["design", "undo", "--url", serve.url]);
    expect(undone.exitCode).toBe(0);
    const undoneJson = JSON.parse(undone.stdout) as {
      design: { background: { pattern: string; cells: number; seed: number } };
    };
    expect(undoneJson.design.background.pattern).toBe("folds");
    expect(undoneJson.design.background.cells).toBe(64);
    expect(undoneJson.design.background.seed).toBe(21);
    expect(randomizedAJson.design.background).not.toEqual(undoneJson.design.background);

    const exportedHtml = await runBuiltCli([
      "export",
      "html",
      "--url",
      serve.url,
      "--mode",
      "background",
      "--placement",
      "inline",
    ]);
    expect(exportedHtml.exitCode).toBe(0);
    const exportedHtmlJson = JSON.parse(exportedHtml.stdout) as { html: string };
    expect(exportedHtmlJson.html).toContain("<canvas");
    expect(exportedHtmlJson.html).toContain("<script");

    if (findChromeBinary() !== null) {
      const imageOut = join(dir, "out", "design.png");
      const renderedImage = await runBuiltCli([
        "render",
        "image",
        "--url",
        serve.url,
        "--mode",
        "background",
        "--width",
        "256",
        "--height",
        "256",
        "--out",
        imageOut,
      ]);
      expect(renderedImage.exitCode).toBe(0);
      const imageBytes = await readFile(imageOut);
      expect(imageBytes.byteLength).toBeGreaterThan(500);
      expect(parsePngDimensions(imageBytes)).toEqual({ width: 256, height: 256 });

      const avatarOut = join(dir, "out", "avatar.png");
      const renderedAvatar = await runBuiltCli([
        "render",
        "image",
        "--url",
        serve.url,
        "--mode",
        "avatar",
        "--width",
        "320",
        "--out",
        avatarOut,
      ]);
      expect(renderedAvatar.exitCode).toBe(0);
      const avatarBytes = await readFile(avatarOut);
      expect(avatarBytes.byteLength).toBeGreaterThan(500);
      expect(parsePngDimensions(avatarBytes)).toEqual({ width: 320, height: 320 });
    }
  }, 90_000);
});
