#!/usr/bin/env bun
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { ServerWebSocket } from "bun";
import { z } from "zod";
import { PLACEMENTS } from "../src/embed.ts";
import {
  CELL_STYLES,
  COLOR_MAPS,
  DITHER_MOTIONS,
  DITHERS,
  DRIVES,
  FITS,
  FORMATS,
  INTERACTIONS,
  MIRRORS,
  PALETTES,
  PATTERNS,
  type Params,
  SHAPES,
} from "../src/params.ts";
import { PRESETS } from "../src/presets.ts";
import { BRIDGE_PORT, type DesignResult, type FileResult, type HtmlResult, type Reply, type Request, type Result } from "../src/protocol.ts";

/* Dither Studio over MCP.

   The server holds no renderer of its own: drawing takes WebGL and video
   takes WebCodecs, which only a browser has. It listens on a local WebSocket,
   the open app tab dials in, and each tool call becomes one request the tab
   answers. Without an open tab, every tool but `describe_options` explains
   how to open one. stdout belongs to the MCP transport: log to stderr. */

const PORT = Number(process.env.DITHER_BRIDGE_PORT ?? BRIDGE_PORT);
const APP_URL = process.env.DITHER_APP_URL ?? "http://127.0.0.1:5199";
const OUT_DIR = process.env.DITHER_OUT_DIR ?? resolve(homedir(), "Downloads");
const REPO = resolve(dirname(new URL(import.meta.url).pathname), "..");

const log = (...args: unknown[]): void => console.error("[dither-mcp]", ...args);

// ---- bridge ----

let client: ServerWebSocket<unknown> | null = null;
let bridgeError: string | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: Reply) => void; timer: Timer }>();

try {
  Bun.serve({
    hostname: "127.0.0.1",
    port: PORT,
    fetch(req, server) {
      if (server.upgrade(req)) return undefined;
      return new Response("Dither Studio MCP bridge", { status: 426 });
    },
    websocket: {
      maxPayloadLength: 512 * 1024 * 1024,
      open(ws) {
        // The newest tab wins: it is the one the person just opened.
        client = ws;
        log("app connected");
      },
      message(_ws, raw) {
        const msg = JSON.parse(String(raw)) as Reply | { hello: string };
        if ("hello" in msg) return;
        const entry = pending.get(msg.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.delete(msg.id);
        entry.resolve(msg);
      },
      close(ws) {
        if (client === ws) client = null;
        log("app disconnected");
      },
    },
  });
  log(`bridge listening on ws://127.0.0.1:${PORT}`);
} catch (error) {
  bridgeError = `The bridge port ${PORT} is taken, probably by another Dither Studio MCP server. Stop it, or set DITHER_BRIDGE_PORT.`;
  log(bridgeError, error);
}

function noApp(): Error {
  return new Error(
    bridgeError ??
      [
        "No Dither Studio tab is connected.",
        `Start the app with \`bun run dev\` in ${REPO} and open ${APP_URL} in a browser with WebGL2.`,
        "It connects on its own within a couple of seconds; then retry.",
      ].join(" "),
  );
}

async function ask<T extends Result>(request: Request, timeoutMs = 60_000): Promise<T> {
  const ws = client;
  if (!ws) throw noApp();
  const id = nextId++;
  const reply = await new Promise<Reply>((resolveReply) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolveReply({ id, ok: false, error: `The app did not answer within ${timeoutMs / 1000}s.` });
    }, timeoutMs);
    pending.set(id, { resolve: resolveReply, timer });
    ws.send(JSON.stringify({ id, request }));
  });
  if (!reply.ok) throw new Error(reply.error);
  return reply.result as T;
}

// ---- schemas ----

const ids = <T extends readonly { id: string }[]>(list: T) => list.map((x) => x.id) as [T[number]["id"], ...T[number]["id"][]];

const mode = z.enum(["avatar", "background"]).optional().describe("Which tab to act on. Defaults to the tab the app is showing.");
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a #rrggbb colour");

const params = z
  .object({
    pattern: z.enum(ids(PATTERNS)),
    seed: z.number().int().min(0).max(999).describe("Varies noise, cell layout and light direction"),
    cells: z.number().int().min(4).max(512).describe("Pixel-art grid across the shorter side. Avatars 16–128, backgrounds 72–320"),
    scale: z.number().min(0.05).max(12).describe("Zoom of the pattern; higher = busier"),
    warp: z.number().min(0).max(4).describe("Noise distortion of the domain"),
    rotation: z.number().min(-360).max(360).describe("Degrees"),
    twist: z.number().min(-6).max(6).describe("Swirl that grows with distance from centre"),
    detail: z.number().int().min(1).max(8).describe("Octaves / ring count / arm count, depending on pattern"),
    phase: z.number().min(0).max(100).describe("Animation phase in radians; 2π is one full loop"),
    contrast: z.number().min(0).max(5),
    bias: z.number().min(-1).max(1).describe("Shifts the image toward the dark (-) or light (+) end of the palette"),
    gamma: z.number().min(0.1).max(5),
    vignette: z.number().min(0).max(1),
    ditherMode: z.enum(ids(DITHERS)),
    ditherAmount: z.number().min(0).max(4).describe("How far the dither spreads between palette steps; ~1 is classic"),
    palette: z.array(hex).min(2).max(8).describe("Ordered dark to light usually; values map along this ramp"),
    shift: z.number().int().min(0).max(7).describe("Rotates which colour each value lands on"),
    invert: z.boolean(),
    shape: z.enum(ids(SHAPES)).describe("Avatar mask; backgrounds ignore it"),
    background: hex.describe("Colour outside the avatar shape"),
    transparent: z.boolean().describe("Transparent outside the avatar shape instead"),
    animate: z.boolean().describe("Animate the live preview in the app"),
    speed: z.number().min(0).max(8).describe("Preview animation speed"),
    fit: z.enum(ids(FITS)).describe("Image pattern: cover crops to fill, contain letterboxes"),
    colorMap: z.enum(ids(COLOR_MAPS)).describe("Image pattern: nearest = photo in palette colours, ramp = brightness gradient map"),
    centerX: z.number().min(-3).max(3).describe("Pattern centre offset, frame units (short side spans -1..1)"),
    centerY: z.number().min(-3).max(3),
    stretch: z.number().min(-2).max(2).describe("Anisotropic squash: negative widens, positive heightens"),
    mirror: z.enum(ids(MIRRORS)).describe("Fold the pattern for symmetry"),
    grain: z.number().min(0).max(1).describe("Per-pixel noise before the palette snap; 0.05–0.2 reads as film grain"),
    cellStyle: z.enum(ids(CELL_STYLES)).describe("Pixel shape: square, round (LED dots) or diamond"),
    cellGap: z.number().min(0).max(0.9).describe("Gap between pixels as a share of a cell, painted in `background`"),
    interact: z.enum(ids(INTERACTIONS)).describe("What the pointer does in the live preview and HTML embed"),
    interactRadius: z.number().min(0.05).max(3).describe("Pointer effect radius, frame units"),
    interactStrength: z.number().min(0).max(3),
    interactEase: z.number().min(0).max(0.99).describe("Pointer smoothing: 0 sticks to the cursor, ~0.9 trails"),
    drive: z.enum(ids(DRIVES)).describe("What moves the animation in the embed: time loop, or page scroll"),
    ditherMotion: z.enum(ids(DITHER_MOTIONS)).describe("How the dither moves while animating: locked to screen, flow (drifts), shimmer (thresholds cycle), sparkle (jumps)"),
    ditherSpeed: z.number().int().min(1).max(8).describe("Dither motion cycles per animation loop"),
    steps: z.number().int().min(0).max(120).describe("Hold frames: 0 smooth, 6–16 gives a choppy sprite feel"),
  })
  .partial();

const size = {
  width: z.number().int().min(8).max(4096).optional(),
  height: z.number().int().min(8).max(4096).optional(),
};

function outPath(path: string | undefined, fallback: string): string {
  const p = path ?? fallback;
  return isAbsolute(p) ? p : resolve(OUT_DIR, p);
}

async function save(path: string, file: FileResult): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(file.data, "base64"));
}

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

function summary(r: DesignResult): string {
  const p = r.design[r.design.mode];
  const where = r.design.mode === "background" ? ` at ${r.design.format.width}×${r.design.format.height} (${r.design.format.id})` : "";
  return `${r.design.mode}${where}: ${p.pattern}, seed ${p.seed}, ${p.cells} cells, ${p.ditherMode}, palette ${p.palette.join(" ")}\nOpen: ${r.url}`;
}

// ---- server ----

const server = new McpServer(
  { name: "dither-studio", version: "0.1.0" },
  {
    instructions: [
      "Dither Studio makes pixel-art dithered avatars (square) and backgrounds (desktop, mobile, reels, social and web sizes), as PNG or seamlessly looping MP4/WebM.",
      "It renders in an open browser tab of the app; tools fail with setup instructions if none is connected.",
      "Workflow: describe_options once, then set_design (or randomize) to shape a design, render_image with include_image to look at it, iterate, then render_image / render_video with save_to for final files.",
      "set_design patches the current recipe unless reset is true. Palettes are ramps: list colours dark to light for a natural look.",
      "For website backgrounds: set_design with a preset (see describe_options), tune interact/drive, then export_html gives a self-contained <canvas>+<script> snippet to paste into the page.",
      "To dither a photo or logo, load_image a file: it becomes the 'image' pattern, mapped onto the palette (extract_palette takes the image's own colours).",
    ].join("\n"),
  },
);

server.registerTool(
  "describe_options",
  {
    title: "Describe options",
    description: "List every pattern, dither, shape, palette preset and background format, with what the parameters do. Works without the app.",
    annotations: { readOnlyHint: true },
  },
  async () =>
    json({
      patterns: PATTERNS,
      dithers: DITHERS,
      shapes: SHAPES,
      fits: FITS,
      presets: PRESETS.map((p) => ({ id: p.id, name: p.name, params: p.params })),
      interactions: INTERACTIONS,
      drives: DRIVES,
      ditherMotions: DITHER_MOTIONS,
      mirrors: MIRRORS,
      cellStyles: CELL_STYLES,
      placements: PLACEMENTS,
      colorMaps: COLOR_MAPS,
      palettes: PALETTES,
      formats: FORMATS,
      params: Object.fromEntries(Object.entries(params.shape).map(([k, v]) => [k, v.description ?? ""])),
      appConnected: client !== null,
      appUrl: APP_URL,
    }),
);

server.registerTool(
  "get_design",
  {
    title: "Get design",
    description: "The design open in the app: current tab, both recipes, the background format, and a link that reproduces it.",
    annotations: { readOnlyHint: true },
  },
  async () => {
    const r = await ask<DesignResult>({ type: "get_design" });
    return { content: [{ type: "text", text: `${summary(r)}\n\n${JSON.stringify(r.design, null, 2)}` }] };
  },
);

server.registerTool(
  "set_design",
  {
    title: "Set design",
    description:
      "Change the design in the app. Switches to `mode` if given, patches its recipe with `params` (starting from a background preset, or from defaults with reset, if asked), and for backgrounds sets the output format.",
    inputSchema: {
      mode,
      params: params.optional(),
      reset: z.boolean().optional().describe("Start from the tab's defaults instead of the current recipe"),
      preset: z
        .enum(PRESETS.map((p) => p.id) as [string, ...string[]])
        .optional()
        .describe("Start from a curated background preset"),
      format: z
        .object({
          id: z.enum(ids(FORMATS)),
          width: z.number().int().min(16).max(4096).optional().describe("Only for id 'custom'"),
          height: z.number().int().min(16).max(4096).optional().describe("Only for id 'custom'"),
        })
        .optional()
        .describe("Background output size"),
    },
  },
  async (args) => {
    const r = await ask<DesignResult>({ type: "set_design", ...args });
    return { content: [{ type: "text", text: summary(r) }] };
  },
);

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
};

server.registerTool(
  "load_image",
  {
    title: "Load image",
    description:
      "Dither an image file: it becomes the source of the 'image' pattern in the chosen tab and is mapped onto the palette. Geometry resets so the image shows undistorted; tone, dither, grid and palette stay unless changed.",
    inputSchema: {
      path: z.string().describe("Image file on this machine (png, jpg, webp, gif, avif, bmp, svg)"),
      mode,
      extract_palette: z.number().int().min(2).max(8).optional().describe("Replace the palette with this many of the image's dominant colours"),
      color_map: z.enum(ids(COLOR_MAPS)).optional(),
      fit: z.enum(ids(FITS)).optional(),
    },
  },
  async ({ path, mode: m, extract_palette, color_map, fit }) => {
    const file = isAbsolute(path) ? path : resolve(process.cwd(), path);
    const mime = MIME[extname(file).toLowerCase()];
    if (!mime) throw new Error(`Unsupported image type: ${extname(file) || "no extension"}`);
    const info = await stat(file);
    if (info.size > 40 * 1024 * 1024) throw new Error("Image is over 40 MB");
    const data = (await readFile(file)).toString("base64");
    const r = await ask<DesignResult>(
      { type: "set_image", mode: m, data, mime, name: basename(file), extractPalette: extract_palette, colorMap: color_map, fit },
      120_000,
    );
    return { content: [{ type: "text", text: `Loaded ${basename(file)}.\n${summary(r)}\n(The image itself is not in the link.)` }] };
  },
);

server.registerTool(
  "randomize",
  {
    title: "Randomize",
    description: "Roll a fresh recipe for a tab, optionally keeping some parameters (e.g. keep: ['palette'] to explore patterns in one palette).",
    inputSchema: {
      mode,
      seed: z.number().int().min(0).optional().describe("Same seed, same result"),
      keep: z.array(z.enum(Object.keys(params.shape) as [keyof Params, ...(keyof Params)[]])).optional(),
    },
  },
  async (args) => {
    const r = await ask<DesignResult>({ type: "randomize", ...args });
    return { content: [{ type: "text", text: summary(r) }] };
  },
);

server.registerTool(
  "render_image",
  {
    title: "Render image",
    description:
      "Render the current design as PNG. Size defaults to the export size (avatar setting or background format). Set save_to to write the full-size file; include_image returns a preview you can look at.",
    inputSchema: {
      mode,
      ...size,
      save_to: z.string().optional().describe(`File path; relative paths land in ${OUT_DIR}`),
      include_image: z.boolean().optional().describe("Return the image in the result. Default true"),
    },
  },
  async ({ mode: m, width, height, save_to, include_image = true }) => {
    const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [];
    if (save_to) {
      const file = await ask<FileResult>({ type: "render_image", mode: m, width, height });
      const path = outPath(save_to, "");
      await save(path, file);
      content.push({ type: "text", text: `Saved ${file.width}×${file.height} PNG (${(file.bytes / 1024).toFixed(0)} KB) to ${path}` });
    }
    if (include_image) {
      // Previews stay small: a 4K PNG would flood the context for no gain.
      const d = (await ask<DesignResult>({ type: "get_design" })).design;
      const mm = m ?? d.mode;
      const full = mm === "background" ? { w: width ?? d.format.width, h: height ?? d.format.height } : { w: width ?? 512, h: height ?? width ?? 512 };
      const k = Math.min(1, 768 / Math.max(full.w, full.h));
      const preview = await ask<FileResult>({ type: "render_image", mode: m, width: Math.round(full.w * k), height: Math.round(full.h * k) });
      content.push({ type: "image", data: preview.data, mimeType: "image/png" });
    }
    if (content.length === 0) content.push({ type: "text", text: "Nothing to do: pass save_to or include_image." });
    return { content };
  },
);

server.registerTool(
  "export_html",
  {
    title: "Export HTML",
    description:
      "The current design as a live, self-contained HTML snippet (<canvas> + inline <script>, no dependencies) to paste into a web page: it animates, follows the pointer, and pauses offscreen. With page: true, a complete demo page instead.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      mode,
      placement: z
        .enum(ids(PLACEMENTS))
        .optional()
        .describe("page = fixed full-viewport background behind content; fill = covers a position:relative parent; inline = block at the export aspect. Defaults: page for backgrounds, inline for avatars"),
      page: z.boolean().optional().describe("Wrap the snippet in a full demo HTML document"),
      save_to: z.string().optional().describe(`Write to this file instead of returning the HTML; relative paths land in ${OUT_DIR}`),
    },
  },
  async ({ mode: m, placement, page, save_to }) => {
    const r = await ask<HtmlResult>({ type: "export_html", mode: m, placement, page });
    if (save_to) {
      const path = outPath(save_to, "");
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, r.html);
      return { content: [{ type: "text", text: `Saved ${r.placement} embed (${(r.html.length / 1024).toFixed(1)} KB) to ${path}` }] };
    }
    return { content: [{ type: "text", text: r.html }] };
  },
);

server.registerTool(
  "render_video",
  {
    title: "Render video",
    description: "Encode the current design as a seamlessly looping video and save it. Encoding runs in the browser; 4K or 60fps clips can take a minute.",
    inputSchema: {
      mode,
      ...size,
      save_to: z.string().optional().describe(`File path; relative paths land in ${OUT_DIR}. Defaults to a generated name`),
      format: z.enum(["mp4", "webm"]).default("mp4"),
      seconds: z.number().min(1).max(60).default(6),
      fps: z.number().int().min(12).max(60).default(30),
      cycles: z.number().int().min(1).max(16).default(1).describe("Full animation loops in the clip; more = faster motion"),
    },
  },
  async ({ mode: m, width, height, save_to, format, seconds, fps, cycles }) => {
    const file = await ask<FileResult>({ type: "render_video", mode: m, width, height, format, seconds, fps, cycles }, 15 * 60_000);
    const path = outPath(save_to, `dither-${Date.now()}.${format}`);
    await save(path, file);
    return {
      content: [{ type: "text", text: `Saved ${file.width}×${file.height} ${format.toUpperCase()}, ${seconds}s at ${fps}fps (${(file.bytes / 1024 / 1024).toFixed(1)} MB) to ${path}` }],
    };
  },
);

await server.connect(new StdioServerTransport());
log("ready");

// The bridge listener would keep the process alive after the client hangs up,
// still holding the port the next session needs. Leave with the client.
const quit = (): never => process.exit(0);
process.stdin.on("end", quit);
process.stdin.on("close", quit);
server.server.onclose = quit;
