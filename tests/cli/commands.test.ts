import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import { EXIT_OK, EXIT_SERVER, EXIT_USAGE, setStdinReaderForTests } from "../../src/cli/config.ts";
import { runCli } from "../../src/cli/index.ts";
import type { Envelope, ServerToTabMessage } from "../../src/core/protocol.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http-server.ts";

const execFileAsync = promisify(execFile);

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUILT_CLI = resolve(REPO_ROOT, "dist-node", "cli", "index.js");

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const tempDirs: string[] = [];
const runningServers: RunningDitheredServer[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-cli-test-"));
  tempDirs.push(dir);
  return dir;
}

function cleanEnv(overrides: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }

  return { ...env, ...overrides };
}

afterEach(async () => {
  setStdinReaderForTests(null);

  while (runningServers.length > 0) {
    const server = runningServers.pop();
    if (server) {
      await server.close();
    }
  }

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

  test("attaches to running dithered serve for live updates and render video", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const ws = new WebSocket(`${server.url.replace("http://", "ws://")}/ws`);
    const messages: ServerToTabMessage[] = [];
    const waiters: ((msg: ServerToTabMessage) => void)[] = [];

    ws.on("message", (raw) => {
      const parsed = JSON.parse(String(raw)) as ServerToTabMessage;
      const waiter = waiters.shift();
      if (waiter) waiter(parsed);
      else messages.push(parsed);
    });

    const nextMessage = (): Promise<ServerToTabMessage> => {
      const queued = messages.shift();
      if (queued) return Promise.resolve(queued);
      return new Promise((resolveMsg) => {
        waiters.push(resolveMsg);
      });
    };

    await new Promise<void>((resolveOpen, rejectOpen) => {
      ws.once("open", () => resolveOpen());
      ws.once("error", rejectOpen);
    });
    ws.send(JSON.stringify({ hello: "dither", url: server.url }));
    await nextMessage();

    try {
      const status = await runCli(["status", "--url", server.url], { isTTY: false });
      expect(status.exitCode).toBe(EXIT_OK);
      const statusData = JSON.parse(status.stdout);
      expect(statusData.running).toBe(true);
      expect(statusData.tabs).toBe(1);

      const videoOut = join(dir, "out", "loop.webm");
      const videoPromise = runCli(
        [
          "render",
          "video",
          "--url",
          server.url,
          "--width",
          "96",
          "--height",
          "96",
          "--format",
          "webm",
          "--seconds",
          "2",
          "--fps",
          "24",
          "--cycles",
          "1",
          "--out",
          videoOut,
        ],
        { isTTY: false },
      );

      let envelope: Envelope | undefined;
      while (!envelope) {
        const msg = await nextMessage();
        if ("request" in msg && msg.request.type === "render_video") {
          envelope = msg;
        }
      }

      ws.send(
        JSON.stringify({
          id: envelope.id,
          ok: true,
          result: {
            mime: "video/webm",
            data: Buffer.from("cli-video-bytes").toString("base64"),
            width: 96,
            height: 96,
            bytes: 15,
          },
        }),
      );

      const videoRes = await videoPromise;
      expect(videoRes.exitCode).toBe(EXIT_OK);
      expect((await readFile(videoOut)).toString("utf8")).toBe("cli-video-bytes");
    } finally {
      ws.close();
    }
  });

  test("executes built dist-node/cli/index.js binary for CLI and stdio MCP", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");

    const { stdout } = await execFileAsync(
      process.execPath,
      [BUILT_CLI, "design", "get", "--state", stateFile, "--json"],
      { env: cleanEnv({ DITHERED_URL: "http://127.0.0.1:1" }) },
    );
    const designPayload = JSON.parse(stdout);
    expect(designPayload.design.mode).toBe("avatar");

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_CLI, "mcp"],
      env: cleanEnv({
        DITHERED_URL: "http://127.0.0.1:1",
        DITHERED_STATE_FILE: stateFile,
      }),
      stderr: "pipe",
    });
    const client = new Client({ name: "cli-mcp-bin-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
    } finally {
      await client.close();
    }
  }, 30_000);
});
