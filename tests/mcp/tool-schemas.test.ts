import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { RenderError } from "../../src/core/errors.ts";
import { type Bounds, PARAM_BOUNDS, ParamsSchema } from "../../src/core/params.ts";
import { defined } from "../../src/core/safety.ts";
import { createMcpServer, MCP_TOOL_NAMES } from "../../src/mcp/tools.ts";
import { EngineBackend } from "../../src/server/backend.ts";
import { DitheredEngine } from "../../src/server/engine.ts";
import { StudioStateStore } from "../../src/server/state-store.ts";

describe("MCP tool schemas", () => {
  const client = new Client({ name: "schema-test", version: "1.0.0" });
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "dithered-mcp-schema-test-"));
    const store = await StudioStateStore.open(join(dir, "state.json"));
    const capture = (): Promise<Buffer> =>
      Promise.reject(new RenderError({ message: "The browser went away." }));
    const server = createMcpServer(new EngineBackend(new DitheredEngine({ store, capture })), {
      outDir: dir,
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  });

  afterAll(async () => {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  });

  const inputOf = async (name: string) => {
    const { tools } = await client.listTools();
    return defined(
      tools.find((tool) => tool.name === name),
      name,
    ).inputSchema;
  };

  const call = async (name: string, args: Record<string, unknown> = {}): Promise<unknown> =>
    await client.callTool({ name, arguments: args });

  const failure = (text: unknown): object => ({
    isError: true,
    content: [{ type: "text", text }],
  });

  test("lists every tool with an object schema", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([...MCP_TOOL_NAMES]);
    expect((await inputOf("describe_options")).properties).toEqual({});
    expect((await inputOf("load_image")).required).toEqual(["path"]);
    expect((await inputOf("clear_media")).required).toEqual(["what"]);
  });

  test("describes every design parameter within the bounds the studio clamps to", async () => {
    const { params, format } = defined((await inputOf("set_design")).properties, "properties");
    const bounds: Readonly<Record<string, Bounds>> = PARAM_BOUNDS;

    expect(Object.keys(ParamsSchema.fields)).toHaveLength(48);
    for (const key of Object.keys(ParamsSchema.fields)) {
      expect(params, key).toHaveProperty(["properties", key, "type"]);
      const range = bounds[key];
      if (range) {
        expect(params, key).toHaveProperty(
          ["properties", key],
          expect.objectContaining({
            type: range.int ? "integer" : "number",
            minimum: range.min,
            maximum: range.max,
          }),
        );
      }
    }
    expect(params).toHaveProperty(
      ["properties", "palette"],
      expect.objectContaining({
        minItems: 2,
        maxItems: 8,
        items: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      }),
    );
    expect(format).toHaveProperty("required", ["id"]);
  });

  test("announces the video defaults", async () => {
    const { format, seconds, fps, cycles } = defined(
      (await inputOf("render_video")).properties,
      "properties",
    );
    expect([format, seconds, fps, cycles]).toMatchObject([
      { default: "mp4", enum: ["mp4", "webm"] },
      { default: 6, minimum: 1, maximum: 60 },
      { default: 30, minimum: 12, maximum: 60 },
      { default: 1, minimum: 1, maximum: 16 },
    ]);
  });

  test("answers wrong arguments, unknown tools, and failing work with an error result", async () => {
    const missing = join(dir, "missing.png");

    expect(await call("undo", { steps: 0 })).toEqual(
      failure("steps: Expected a value between 1 and 50"),
    );
    expect(await call("set_design", { params: { palette: ["red", "#000000"] } })).toMatchObject(
      failure(expect.stringContaining("params.palette.0")),
    );
    expect(await call("nope")).toEqual(failure("Tool nope not found"));
    expect(await call("load_image", { path: missing })).toMatchObject(
      failure(expect.stringContaining(missing)),
    );
    expect(await call("render_image")).toEqual(failure("The browser went away."));
    expect(await call("get_design")).not.toHaveProperty("isError");
  });
});
