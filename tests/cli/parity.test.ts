import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test } from "vitest";
import { CLI_HELP } from "../../src/cli/help.ts";
import { CLI_MCP_PARITY, runCli } from "../../src/cli/index.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { HttpBackend } from "../../src/server/backend.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http.ts";

const tempDirs: string[] = [];

const runningServers: RunningDitheredServer[] = [];

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-parity-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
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

describe("CLI, REST, and MCP surface parity", () => {
  test("maps every MCP tool to a documented CLI command", () => {
    expect(Object.keys(CLI_MCP_PARITY).sort()).toEqual([...MCP_TOOL_NAMES].sort());

    for (const command of Object.values(CLI_MCP_PARITY)) {
      expect(CLI_HELP).toContain(`dithered ${command}`);
    }
  });

  test("produces identical design state and exports across CLI, HTTP REST, and Streamable HTTP MCP", async () => {
    const dir = await makeTempDir();
    const server = await startDitheredServer({
      port: 0,
      stateFile: join(dir, "state.json"),
    });
    runningServers.push(server);

    const rest = new HttpBackend(server.url);
    const mcp = new Client({ name: "parity-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`));
    await mcp.connect(transport);

    try {
      const cliSet = await runCli(
        [
          "design",
          "set",
          "--url",
          server.url,
          "--mode",
          "background",
          "--params",
          '{"pattern":"linear","cells":96}',
        ],
        { isTTY: false },
      );
      expect(cliSet.exitCode).toBe(0);

      const restDesign = await rest.getDesign();
      const mcpDesignRes = await mcp.callTool({ name: "get_design", arguments: {} });
      const mcpDesignText =
        (mcpDesignRes.content as { type: string; text?: string }[])[0]?.text ?? "";

      expect(JSON.parse(cliSet.stdout).design).toEqual(restDesign.design);
      expect(mcpDesignText).toContain('"cells": 96');
      expect(mcpDesignText).toContain('"pattern": "linear"');

      const cliHtml = await runCli(
        ["export", "html", "--url", server.url, "--mode", "background", "--placement", "inline"],
        { isTTY: false },
      );
      const restHtml = await rest.exportHtml({ mode: "background", placement: "inline" });
      const mcpHtmlRes = await mcp.callTool({
        name: "export_html",
        arguments: { mode: "background", placement: "inline" },
      });
      const mcpHtml = (mcpHtmlRes.content as { type: string; text?: string }[])[0]?.text ?? "";

      expect(JSON.parse(cliHtml.stdout).html).toBe(restHtml.html);
      expect(mcpHtml).toBe(restHtml.html);

      await transport.terminateSession();
    } finally {
      await mcp.close();
    }
  });

  test("blends the same image into the active pattern from the CLI, REST, and MCP", async () => {
    const dir = await makeTempDir();
    const path = join(dir, "photo.png");
    await writeFile(path, Buffer.from(PNG_1X1_BASE64, "base64"));
    const server = await startDitheredServer({ port: 0, stateFile: join(dir, "state.json") });
    runningServers.push(server);

    const rest = new HttpBackend(server.url);
    const mcp = new Client({ name: "parity-test", version: "1.0.0" });
    await mcp.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`)));

    const cliLoad = (...flags: readonly string[]) =>
      runCli(["media", "load-image", path, "--url", server.url, ...flags], { isTTY: false });
    const mcpCall = (name: string, args: Record<string, unknown>) =>
      mcp.callTool({ name, arguments: args });

    try {
      const pattern = { pattern: "ridges", warp: 0.7, scale: 2 } as const;
      const loads = {
        cli: () => cliLoad("--image-mix", "0.4", "--image-blend", "screen", "--fit", "contain"),
        rest: () => rest.loadImage({ path, imageMix: 0.4, imageBlend: "screen", fit: "contain" }),
        mcp: () =>
          mcpCall("load_image", { path, image_mix: 0.4, image_blend: "screen", fit: "contain" }),
      };

      for (const [surface, load] of Object.entries(loads)) {
        const before = await rest.setDesign({ mode: "avatar", reset: true, params: pattern });
        await load();
        const { design, media } = await rest.getState();
        expect(media.image?.data, surface).toBe(PNG_1X1_BASE64);
        expect(design.avatar, surface).toEqual({
          ...before.design.avatar,
          imageMix: 0.4,
          imageBlend: "screen",
          fit: "contain",
          colorMap: "ramp",
        });
        await rest.clearMedia("image");
      }

      const { design } = await rest.getDesign();
      const outside = await cliLoad("--image-mix", "1.2");
      expect([outside.exitCode, outside.stderr]).toEqual([
        2,
        expect.stringContaining("invalid-image-mix"),
      ]);
      expect((await cliLoad("--image-blend", "dodge")).exitCode).toBe(2);

      for (const args of [
        { path, image_mix: 1.2 },
        { path, image_blend: "dodge" },
      ]) {
        expect((await mcpCall("load_image", args)).isError).toBe(true);
      }
      expect((await mcpCall("set_design", { params: { imageMix: -0.1 } })).isError).toBe(true);
      expect((await rest.getDesign()).design).toEqual(design);

      const params = { imageMix: 1, imageBlend: "mix" };
      expect((await mcpCall("set_design", { params })).isError).not.toBe(true);
      expect((await rest.getDesign()).design.avatar).toMatchObject({ ...params, ...pattern });
    } finally {
      await mcp.close();
    }
  });
});
