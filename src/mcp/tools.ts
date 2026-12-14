import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DitheredBackend } from "../server/backend.ts";
import { defaultOutDir } from "./schemas.ts";
import { registerDesignTools } from "./tools-design.ts";
import { registerLandingTools } from "./tools-landing.ts";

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
  "get_landing",
  "set_landing",
  "render_landing",
  "export_landing",
  "undo",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

export const MCP_INSTRUCTIONS = [
  "Dithered creates portable dithered and ASCII art for icons, badges, component textures, loading-loop artwork, illustrations, avatars, backgrounds, and landing pages, with PNG, live HTML, and looping MP4/WebM exports.",
  "Design edits, landing authoring, HTML exports, and PNG rendering run headlessly against the local studio engine and sync live to any browser tab connected to `dithered serve`. Looping video encoding (`render_video`) runs in a connected browser tab.",
  "Workflow: call describe_options once, choose supplied imagery or abstract primitives, call set_design, inspect with render_image, iterate, and export.",
  "set_design patches the current recipe unless reset is true. Presets are art recipes, not page templates. Palettes are ordered ramps from dark to light.",
  "For component art: choose mode:'background' with format:{id:'custom',width,height}, tune cells to the shorter side, and set transparent:true when transparent gaps are needed. ASCII requires roughly 8 output pixels per cell.",
  "For embeds: export_html placement:'inline' preserves aspect; placement:'fill' covers a position:relative host with explicit nonzero dimensions; placement:'page' is for full-page backgrounds.",
  "For landing pages: shape the background with set_design, then author the page with set_landing. Use get_landing section:<id> to discover canonical node IDs for targeted element edits, inspect with render_landing, and export with export_landing.",
  "Pass a concise `note` on mutating calls to display live activity context in connected browser tabs.",
].join("\n");

export type CreateMcpServerOptions = {
  outDir?: string;
  version?: string;
  confineSavesToOutDir?: boolean;
};

export function createMcpServer(
  backend: DitheredBackend,
  options: CreateMcpServerOptions = {},
): McpServer {
  const server = new McpServer(
    { name: "dithered", version: options.version ?? "0.1.0" },
    { instructions: MCP_INSTRUCTIONS },
  );

  const outDir = defaultOutDir(options.outDir);
  const confineToOutDir = options.confineSavesToOutDir === true;
  registerDesignTools(server, backend, outDir, { confineToOutDir });
  registerLandingTools(server, backend, outDir, { confineToOutDir });

  return server;
}
