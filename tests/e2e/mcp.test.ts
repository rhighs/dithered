import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, test } from "vitest";
import { MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { findChromeBinary } from "../../src/server/capture-process.ts";
import {
  assertBuiltArtifacts,
  BUILT_CLI,
  cleanEnv,
  makeTempDir,
  parsePngDimensions,
  removeTempDirs,
  spawnServeProcess,
} from "./harness.ts";

const tempDirs: string[] = [];

const cleanups: (() => Promise<void>)[] = [];

type ToolContentBlock = {
  readonly type: string;
  readonly text?: string;
  readonly data?: string;
  readonly mimeType?: string;
};

function toolBlocks(result: Awaited<ReturnType<Client["callTool"]>>): readonly ToolContentBlock[] {
  return Array.isArray(result.content) ? (result.content as readonly ToolContentBlock[]) : [];
}

function firstText(result: Awaited<ReturnType<Client["callTool"]>>): string {
  return toolBlocks(result).find((block) => block.type === "text")?.text ?? "";
}

async function exerciseMcpSurface(
  client: Client,
  outDir: string,
  transportLabel: string,
): Promise<void> {
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name).sort();
  expect(names).toHaveLength(15);
  expect(names).toEqual([...MCP_TOOL_NAMES].sort());
  expect(names.some((name) => name.includes("deck"))).toBe(false);

  const optionsRes = await client.callTool({ name: "describe_options", arguments: {} });
  expect(optionsRes.isError).not.toBe(true);
  const optionsJson = JSON.parse(firstText(optionsRes)) as {
    patterns: { id: string }[];
    presets: { id: string }[];
  };
  expect(optionsJson.patterns.length).toBeGreaterThan(15);
  expect(optionsJson.presets.some((preset) => preset.id === "badge-grid")).toBe(true);

  const baselineRes = await client.callTool({
    name: "set_design",
    arguments: {
      mode: "background",
      preset: "paper-folds",
      params: { cells: 48, seed: 11 },
      note: `${transportLabel} baseline`,
    },
  });
  expect(baselineRes.isError).not.toBe(true);

  const updatedRes = await client.callTool({
    name: "set_design",
    arguments: {
      mode: "background",
      preset: "badge-grid",
      params: { cells: 24, seed: 91 },
      note: `${transportLabel} edit`,
    },
  });
  expect(updatedRes.isError).not.toBe(true);

  const designRes = await client.callTool({ name: "get_design", arguments: {} });
  expect(designRes.isError).not.toBe(true);
  const designText = firstText(designRes);
  expect(designText).toContain('"cells": 24');
  expect(designText).toContain('"seed": 91');

  const htmlRes = await client.callTool({
    name: "export_html",
    arguments: { mode: "background", placement: "inline" },
  });
  expect(htmlRes.isError).not.toBe(true);
  const htmlText = firstText(htmlRes);
  expect(htmlText).toContain("<canvas");
  expect(htmlText).toContain("<script");

  const landingBefore = await client.callTool({ name: "get_landing", arguments: {} });
  expect(landingBefore.isError).not.toBe(true);
  expect(firstText(landingBefore)).toContain('"layout"');

  const landingSet = await client.callTool({
    name: "set_landing",
    arguments: {
      patch: { headline: `MCP ${transportLabel} Headline` },
      sections: [{ op: "add", layout: "text", patch: { headline: "MCP Added Section" } }],
      note: `${transportLabel} landing`,
    },
  });
  expect(landingSet.isError).not.toBe(true);

  const landingHero = await client.callTool({
    name: "get_landing",
    arguments: { section: "page:hero" },
  });
  expect(landingHero.isError).not.toBe(true);
  const heroText = firstText(landingHero);
  expect(heroText).toContain("page:hero");
  expect(heroText).toContain(`MCP ${transportLabel} Headline`);

  if (findChromeBinary() !== null) {
    const pngOut = join(outDir, `${transportLabel}-design.png`);
    const renderRes = await client.callTool({
      name: "render_image",
      arguments: {
        mode: "background",
        width: 128,
        height: 128,
        save_to: pngOut,
      },
    });
    expect(renderRes.isError).not.toBe(true);

    const imageBlock = toolBlocks(renderRes).find((block) => block.type === "image");
    expect(imageBlock?.mimeType).toBe("image/png");
    const inlineBytes = Buffer.from(imageBlock?.data ?? "", "base64");
    expect(parsePngDimensions(inlineBytes)).toEqual({ width: 128, height: 128 });

    const savedBytes = await readFile(pngOut);
    expect(savedBytes.byteLength).toBeGreaterThan(200);
    expect(parsePngDimensions(savedBytes)).toEqual({ width: 128, height: 128 });
  }

  const undoRes = await client.callTool({
    name: "undo",
    arguments: { target: "design", note: `${transportLabel} undo` },
  });
  expect(undoRes.isError).not.toBe(true);

  const afterUndo = await client.callTool({ name: "get_design", arguments: {} });
  const afterUndoText = firstText(afterUndo);
  expect(afterUndoText).toContain('"cells": 48');
  expect(afterUndoText).toContain('"seed": 11');
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const task = cleanups.pop();
    if (task) {
      await task();
    }
  }

  await removeTempDirs(tempDirs);
});

describe("MCP end-to-end across Streamable HTTP and stdio transports", () => {
  test("runs full MCP workflow over Streamable HTTP (/mcp) on spawned dithered serve", async () => {
    const dir = await makeTempDir("dithered-e2e-mcp-http-");
    tempDirs.push(dir);
    const stateFile = join(dir, "state.json");

    const serve = await spawnServeProcess({
      stateFile,
      env: { DITHERED_OUT_DIR: join(dir, "out") },
    });
    cleanups.push(() => serve.close());

    const client = new Client({ name: "dithered-e2e-http", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(serve.mcpUrl));
    await client.connect(transport);
    cleanups.push(async () => {
      await transport.terminateSession().catch(() => undefined);
      await client.close();
    });

    await exerciseMcpSurface(client, join(dir, "out"), "http");
  }, 90_000);

  test("runs full MCP workflow over built stdio CLI (dist-node/cli/index.js mcp)", async () => {
    assertBuiltArtifacts();
    const dir = await makeTempDir("dithered-e2e-mcp-stdio-");
    tempDirs.push(dir);
    const stateFile = join(dir, "state.json");

    const serve = await spawnServeProcess({
      stateFile,
      env: { DITHERED_OUT_DIR: join(dir, "out") },
    });
    cleanups.push(() => serve.close());

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_CLI, "mcp"],
      env: cleanEnv({
        DITHERED_URL: serve.url,
        DITHERED_STATE_FILE: stateFile,
        DITHERED_OUT_DIR: join(dir, "out"),
      }),
      stderr: "pipe",
    });

    const client = new Client({ name: "dithered-e2e-stdio", version: "1.0.0" });
    await client.connect(transport);
    cleanups.push(() => client.close());

    await exerciseMcpSurface(client, join(dir, "out"), "stdio");
  }, 90_000);
});
