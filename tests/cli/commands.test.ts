import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { EXIT_OK, EXIT_SERVER, EXIT_USAGE, setStdinReaderForTests } from "../../src/cli/config.ts";
import { runCli } from "../../src/cli/index.ts";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-cli-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  setStdinReaderForTests(null);

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("dithered CLI commands", () => {
  test("supports help, version, auto-JSON vs TTY output, and stable exit codes", async () => {
    const help = await runCli(["--help"], { isTTY: true });
    expect(help.exitCode).toBe(EXIT_OK);
    expect(help.stdout).toContain("dithered serve");
    expect(help.stdout).toContain("dithered mcp");

    const ttyVersion = await runCli(["--version"], { isTTY: true });
    expect(ttyVersion.exitCode).toBe(EXIT_OK);
    expect(ttyVersion.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);

    const pipedVersion = await runCli(["--version"], { isTTY: false });
    expect(pipedVersion.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(pipedVersion.stdout)).toEqual({ version: ttyVersion.stdout.trim() });

    const badFlag = await runCli(["design", "get", "--nope"], { isTTY: false });
    expect(badFlag.exitCode).toBe(EXIT_USAGE);
    expect(JSON.parse(badFlag.stderr).error.code).toBe("invalid-flags");

    const unknownCmd = await runCli(["unknown-cmd"], { isTTY: false });
    expect(unknownCmd.exitCode).toBe(EXIT_USAGE);

    const missingOut = await runCli(["render", "image"], { isTTY: false });
    expect(missingOut.exitCode).toBe(EXIT_USAGE);

    const conflictLanding = await runCli(
      ["render", "landing", "--full-page", "--viewport", "--out", "/tmp/x.png"],
      { isTTY: false },
    );
    expect(conflictLanding.exitCode).toBe(EXIT_USAGE);

    const unreachable = await runCli(["design", "get", "--url", "http://127.0.0.1:1"], {
      isTTY: false,
    });
    expect(unreachable.exitCode).toBe(EXIT_SERVER);
  });

  test("executes complete headless design, media, landing, render, export, open, and serve flows", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");
    const imageFile = join(dir, "fixture.png");
    await writeFile(imageFile, Buffer.from(PNG_1X1_BASE64, "base64"));

    const mockOpts = {
      isTTY: false,
      capture: async () => Buffer.from(PNG_1X1_BASE64, "base64"),
      samplePixels: async () => new Uint8ClampedArray(64 * 64 * 4).fill(200),
    };

    const status = await runCli(["status", "--state", stateFile], mockOpts);
    expect(status.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(status.stdout).mode).toBe("headless");

    const options = await runCli(["options", "--state", stateFile], mockOpts);
    expect(options.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(options.stdout).patterns.length).toBeGreaterThan(10);

    const setDesign = await runCli(
      [
        "design",
        "set",
        "--state",
        stateFile,
        "--mode",
        "background",
        "--preset",
        "badge-grid",
        "--format",
        "custom",
        "--width",
        "128",
        "--height",
        "128",
        "--params",
        '{"cells":16,"transparent":true}',
      ],
      mockOpts,
    );
    expect(setDesign.exitCode).toBe(EXIT_OK);
    const setDesignData = JSON.parse(setDesign.stdout);
    expect(setDesignData.design.format.width).toBe(128);
    expect(setDesignData.design.background.cells).toBe(16);

    setStdinReaderForTests(() => JSON.stringify({ seed: 99 }));
    const stdinDesign = await runCli(
      ["design", "set", "--state", stateFile, "--file", "-"],
      mockOpts,
    );
    expect(stdinDesign.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(stdinDesign.stdout).design.background.seed).toBe(99);
    setStdinReaderForTests(null);

    const randomized = await runCli(
      [
        "design",
        "randomize",
        "--state",
        stateFile,
        "--mode",
        "background",
        "--seed",
        "12",
        "--keep",
        "palette",
      ],
      mockOpts,
    );
    expect(randomized.exitCode).toBe(EXIT_OK);

    const undoDesign = await runCli(
      ["design", "undo", "--state", stateFile, "--steps", "2"],
      mockOpts,
    );
    expect(undoDesign.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(undoDesign.stdout).design.background.cells).toBe(16);

    const loadImg = await runCli(
      [
        "media",
        "load-image",
        imageFile,
        "--state",
        stateFile,
        "--mode",
        "background",
        "--extract-palette",
        "3",
        "--fit",
        "contain",
        "--color-map",
        "ramp",
      ],
      mockOpts,
    );
    expect(loadImg.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(loadImg.stdout).name).toBe("fixture.png");

    const loadLogo = await runCli(
      [
        "media",
        "load-logo",
        imageFile,
        "--state",
        stateFile,
        "--mode",
        "background",
        "--size",
        "0.4",
      ],
      mockOpts,
    );
    expect(loadLogo.exitCode).toBe(EXIT_OK);

    expect(
      (await runCli(["media", "clear", "image", "--state", stateFile], mockOpts)).exitCode,
    ).toBe(EXIT_OK);
    expect(
      (await runCli(["media", "clear", "logo", "--state", stateFile], mockOpts)).exitCode,
    ).toBe(EXIT_OK);

    const landingUpdateFile = join(dir, "landing.json");
    await writeFile(
      landingUpdateFile,
      JSON.stringify({
        patch: { headline: "CLI Landing Headline" },
        sections: [{ op: "add", layout: "text", patch: { headline: "Section Alpha" } }],
      }),
    );

    const setLanding = await runCli(
      [
        "landing",
        "set",
        "--state",
        stateFile,
        "--file",
        landingUpdateFile,
        "--tokens-from-palette",
      ],
      mockOpts,
    );
    expect(setLanding.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(setLanding.stdout).landing.headline).toBe("CLI Landing Headline");

    const getSection = await runCli(
      ["landing", "get", "--state", stateFile, "--section", "page:hero"],
      mockOpts,
    );
    expect(getSection.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(getSection.stdout).section.id).toBe("page:hero");

    const imgOut = join(dir, "out", "art.png");
    const renderImg = await runCli(
      ["render", "image", "--state", stateFile, "--width", "64", "--height", "64", "--out", imgOut],
      mockOpts,
    );
    expect(renderImg.exitCode).toBe(EXIT_OK);
    expect((await readFile(imgOut)).byteLength).toBeGreaterThan(0);

    const landingOut = join(dir, "out", "landing.png");
    const renderLanding = await runCli(
      [
        "render",
        "landing",
        "--state",
        stateFile,
        "--device",
        "mobile",
        "--viewport",
        "--out",
        landingOut,
      ],
      mockOpts,
    );
    expect(renderLanding.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(renderLanding.stdout).width).toBe(390);
    expect((await readFile(landingOut)).byteLength).toBeGreaterThan(0);

    const videoFail = await runCli(
      ["render", "video", "--state", stateFile, "--out", join(dir, "out", "v.mp4")],
      mockOpts,
    );
    expect(videoFail.exitCode).toBe(EXIT_SERVER);

    const htmlOut = join(dir, "out", "embed.html");
    const exportHtml = await runCli(
      ["export", "html", "--state", stateFile, "--placement", "inline", "--page", "--out", htmlOut],
      mockOpts,
    );
    expect(exportHtml.exitCode).toBe(EXIT_OK);
    expect(await readFile(htmlOut, "utf8")).toContain("<canvas");

    const landingHtmlOut = join(dir, "out", "landing.html");
    const exportLanding = await runCli(
      ["export", "landing", "--state", stateFile, "--out", landingHtmlOut],
      mockOpts,
    );
    expect(exportLanding.exitCode).toBe(EXIT_OK);
    expect(await readFile(landingHtmlOut, "utf8")).toContain("CLI Landing Headline");

    const undoLanding = await runCli(["landing", "undo", "--state", stateFile], mockOpts);
    expect(undoLanding.exitCode).toBe(EXIT_OK);
    expect(JSON.parse(undoLanding.stdout).landing.headline).not.toBe("CLI Landing Headline");

    const openedUrls: string[] = [];
    const openRes = await runCli(["open", "--url", "http://127.0.0.1:5199"], {
      isTTY: true,
      opener: (url) => openedUrls.push(url),
    });
    expect(openRes.exitCode).toBe(EXIT_OK);
    expect(openedUrls).toEqual(["http://127.0.0.1:5199"]);

    const serveRes = await runCli(["serve", "--port", "0", "--no-open", "--state", stateFile], {
      isTTY: false,
      waitForShutdown: async () => Promise.resolve(),
    });
    expect(serveRes.exitCode).toBe(EXIT_OK);
    const serveInfo = JSON.parse(serveRes.stdout);
    expect(serveInfo.mcpUrl).toContain("/mcp");
    expect(serveInfo.wsUrl).toContain("/ws");
  });
});
