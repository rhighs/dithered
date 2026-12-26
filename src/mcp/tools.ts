import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { errorMessage } from "../core/errors.ts";
import type { DitheredBackend } from "../server/backend.ts";
import { defaultOutDir } from "./schemas.ts";
import { createDesignTools } from "./tools-design.ts";

export const MCP_TOOL_NAMES = [
  "describe_options",
  "get_design",
  "set_design",
  "randomize",
  "load_image",
  "load_logo",
  "clear_media",
  "render_image",
  "render_video",
  "export_html",
  "undo",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

export const MCP_INSTRUCTIONS = [
  "Dithered creates portable dithered and ASCII art for icons, badges, component textures, loading-loop artwork, illustrations, avatars, and backgrounds, with PNG, live HTML, and looping MP4/WebM exports.",
  "Design edits, HTML exports, and PNG rendering run headlessly against the local studio engine and sync live to any browser tab connected to `dithered serve`. Looping video encoding (`render_video`) runs in a connected browser tab.",
  "Workflow: call describe_options once, choose supplied imagery or abstract primitives, call set_design, inspect with render_image, iterate, and export.",
  "set_design patches the current recipe unless reset is true. Presets are art recipes. Palettes are ordered ramps from dark to light.",
  "For component art: choose mode:'background' with format:{id:'custom',width,height}, tune cells to the shorter side, and set transparent:true when transparent gaps are needed. ASCII requires roughly 8 output pixels per cell.",
  "For embeds: export_html placement:'inline' preserves aspect; placement:'fill' covers a position:relative host with explicit nonzero dimensions; placement:'page' is for full-page backgrounds.",
  "Pass a concise `note` on mutating calls to display live activity context in connected browser tabs.",
].join("\n");

export type CreateMcpServerOptions = {
  outDir?: string;
  version?: string;
  confineSavesToOutDir?: boolean;
};

const toolFailure = (message: string): CallToolResult => ({
  content: [{ type: "text", text: message }],
  isError: true,
});

export function createMcpServer(
  backend: DitheredBackend,
  options: CreateMcpServerOptions = {},
): Server {
  const server = new Server(
    { name: "dithered", version: options.version ?? "0.1.0" },
    { capabilities: { tools: {} }, instructions: MCP_INSTRUCTIONS },
  );
  const tools = createDesignTools(
    backend,
    defaultOutDir(options.outDir),
    options.confineSavesToOutDir === true,
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: tools.map((tool) => tool.definition),
  }));

  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = tools.find((entry) => entry.definition.name === params.name);
    if (!tool) {
      return toolFailure(`Tool ${params.name} not found`);
    }

    try {
      return await tool.call(params.arguments ?? {});
    } catch (error) {
      return toolFailure(errorMessage(error));
    }
  });

  return server;
}
