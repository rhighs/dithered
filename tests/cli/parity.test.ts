import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test } from "vitest";
import { CLI_HELP } from "../../src/cli/help.ts";
import { CLI_MCP_PARITY, runCli } from "../../src/cli/index.ts";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { HttpBackend } from "../../src/server/backend.ts";
import { type RunningDitheredServer, startDitheredServer } from "../../src/server/http-server.ts";

const tempDirs: string[] = [];
const runningServers: RunningDitheredServer[] = [];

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

    for (const cliMapping of Object.values(CLI_MCP_PARITY)) {
      for (const command of cliMapping.split(" / ")) {
        expect(CLI_HELP).toContain(`dithered ${command}`);
      }
    }
  });

  test("produces identical design and landing state across CLI, HTTP REST, and Streamable HTTP MCP", async () => {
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
          "--preset",
          "synth-sunset",
          "--params",
          '{"cells":96}',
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

      await mcp.callTool({
        name: "set_landing",
        arguments: {
          patch: { headline: "Shared Across Surfaces", layout: "center" },
        },
      });

      const cliLanding = await runCli(["landing", "get", "--url", server.url], { isTTY: false });
      expect(cliLanding.exitCode).toBe(0);
      const restLanding = await rest.getLanding();
      expect("landing" in restLanding).toBe(true);
      if ("landing" in restLanding) {
        expect(JSON.parse(cliLanding.stdout).landing).toEqual(restLanding.landing);
        expect(restLanding.landing.headline).toBe("Shared Across Surfaces");
        expect(restLanding.landing.layout).toBe("center");
      }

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
});
