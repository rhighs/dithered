#!/usr/bin/env bun
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { ServerWebSocket } from "bun";
import { z } from "zod";
import { PLACEMENTS } from "../src/embed.ts";
import { ACCENTS, BUTTON_STYLES, COMPONENTS, FONTS, LANDING_PRESETS, LAYOUTS, POINTERS, SHADES, SOCIALS, WORDMARKS } from "../src/landing.ts";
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
import { BRIDGE_PORT, type DesignResult, type FileResult, type HtmlResult, type LandingResult, type Notice, type Reply, type Request, type Result } from "../src/protocol.ts";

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

// Every connected tab, oldest first. The newest one answers: it is the one the
// person just opened. When it closes, the one before it takes over again.
const tabs: ServerWebSocket<unknown>[] = [];
const current = (): ServerWebSocket<unknown> | null => tabs.at(-1) ?? null;
let bridgeError: string | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: Reply) => void; timer: Timer }>();

const BIND_RETRY_MS = 3000;

/** Listen for the app tab. If the port is taken, keep trying: whatever holds it may let go. */
function listen(): void {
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
          tabs.push(ws);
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
          const i = tabs.indexOf(ws);
          if (i >= 0) tabs.splice(i, 1);
          log("app disconnected");
        },
      },
    });
    bridgeError = null;
    log(`bridge listening on ws://127.0.0.1:${PORT}`);
  } catch (error) {
    if (!bridgeError) log(`port ${PORT} taken, retrying`, error);
    bridgeError = [
      `The bridge port ${PORT} is taken, so the app tab cannot reach this server.`,
      `Usually another Dither Studio MCP server, or a second \`bun run dev\` that fell back onto ${PORT}: stop it (\`lsof -iTCP:${PORT} -sTCP:LISTEN\`) and this server picks the port up within seconds.`,
    ].join(" ");
    setTimeout(listen, BIND_RETRY_MS);
  }
}
listen();

/** Tell the app's activity feed about work done here, out of the tab's sight. */
function tell(notice: string, level: Notice["level"] = "ok"): void {
  current()?.send(JSON.stringify({ notice, level } satisfies Notice));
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

async function ask<T extends Result>(request: Request, timeoutMs = 60_000, note?: string): Promise<T> {
  const ws = current();
  if (!ws) throw noApp();
  const id = nextId++;
  const reply = await new Promise<Reply>((resolveReply) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolveReply({ id, ok: false, error: `The app did not answer within ${timeoutMs / 1000}s.` });
    }, timeoutMs);
    pending.set(id, { resolve: resolveReply, timer });
    ws.send(JSON.stringify({ id, request, note }));
  });
  if (!reply.ok) throw new Error(reply.error);
  return reply.result as T;
}

// ---- schemas ----

const ids = <T extends readonly { id: string }[]>(list: T) => list.map((x) => x.id) as [T[number]["id"], ...T[number]["id"][]];

const mode = z.enum(["avatar", "background"]).optional().describe("Which tab to act on. Defaults to the tab the app is showing.");
const note = z
  .string()
  .max(200)
  .optional()
  .describe("One short line on what you are going for, shown live in the app beside this step, e.g. 'darker, so the headline reads'");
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
      "For a startup landing page: shape a background (set_design, presets), then set_landing for copy, layout, fonts and tokens, render_landing to look at desktop and mobile, iterate, export_landing to save one HTML file.",
      "Every tool that changes something takes a `note`: a short line on what you are going for, shown live in the app. Use it.",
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
      landing: {
        layouts: LAYOUTS,
        buttonStyles: BUTTON_STYLES,
        shades: SHADES,
        pointers: POINTERS,
        accents: ACCENTS,
        wordmarks: WORDMARKS,
        presets: LANDING_PRESETS.map((p) => ({ id: p.id, name: p.name, background: p.background, layout: p.style.layout, fonts: p.style.fonts })),
        socials: SOCIALS.map((x) => ({ id: x.id, label: x.label })),
        fonts: Object.keys(FONTS),
        note: "Any Google Fonts family name works; the listed ones load all their weights. 'system' uses the platform font.",
      },
      colorMaps: COLOR_MAPS,
      palettes: PALETTES,
      formats: FORMATS,
      params: Object.fromEntries(Object.entries(params.shape).map(([k, v]) => [k, v.description ?? ""])),
      appConnected: current() !== null,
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
      note,
    },
  },
  async ({ note: why, ...args }) => {
    const r = await ask<DesignResult>({ type: "set_design", ...args }, undefined, why);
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
      note,
    },
  },
  async ({ path, mode: m, extract_palette, color_map, fit, note: why }) => {
    const file = isAbsolute(path) ? path : resolve(process.cwd(), path);
    let data: string;
    let mime: string | undefined;
    try {
      mime = MIME[extname(file).toLowerCase()];
      if (!mime) throw new Error(`Unsupported image type: ${extname(file) || "no extension"}`);
      const info = await stat(file);
      if (info.size > 40 * 1024 * 1024) throw new Error("Image is over 40 MB");
      data = (await readFile(file)).toString("base64");
    } catch (error) {
      // The tab never sees this request, so say in the feed why nothing happened.
      tell(`Could not load ${basename(file)}: ${error instanceof Error ? error.message : String(error)}`, "error");
      throw error;
    }
    const r = await ask<DesignResult>(
      { type: "set_image", mode: m, data, mime, name: basename(file), extractPalette: extract_palette, colorMap: color_map, fit },
      120_000,
      why,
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
      note,
    },
  },
  async ({ note: why, ...args }) => {
    const r = await ask<DesignResult>({ type: "randomize", ...args }, undefined, why);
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
      tell(`Saved ${file.width}×${file.height} PNG to ${path}`);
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
      tell(`Saved ${r.placement} embed to ${path}`);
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
    tell(`Saved ${format.toUpperCase()} (${(file.bytes / 1024 / 1024).toFixed(1)} MB) to ${path}`);
    return {
      content: [{ type: "text", text: `Saved ${file.width}×${file.height} ${format.toUpperCase()}, ${seconds}s at ${fps}fps (${(file.bytes / 1024 / 1024).toFixed(1)} MB) to ${path}` }],
    };
  },
);

// ---- landing pages ----

const link = z.object({ label: z.string().max(60), href: z.string().max(500) });

const landingPatch = z
  .object({
    layout: z.enum(ids(LAYOUTS)).describe(LAYOUTS.map((x) => `${x.id}: ${x.hint}`).join("; ")),
    brand: z.string().max(60),
    mark: z.string().max(20000).describe("Logo: inline <svg> markup (use currentColor / var(--accent)), '' for the default pixel mark, 'none' for no mark"),
    nav: z.array(link).max(4).describe("Pill links top-right"),
    eyebrow: z.string().max(120).describe("Small mono label above the headline"),
    headline: z.string().max(240).describe("Wrap words in *stars* for the accent colour; \n breaks the line. Short and strong: 3 to 9 words"),
    sub: z.string().max(600).describe("One or two sentences under the headline"),
    ctas: z
      .array(link.extend({ kind: z.enum(["primary", "secondary"]) }))
      .max(3)
      .describe("Buttons; one primary is usual"),
    note: z.string().max(120).describe("Status line beside the buttons, with a pulsing dot, e.g. 'Launching Q1'"),
    socials: z.array(z.object({ kind: z.enum(ids(SOCIALS)), href: z.string().max(500) })).max(8),
    footer: z.string().max(200),
    corners: z.tuple([z.string().max(80), z.string().max(80)]).describe("Two tiny mono corner labels, top-right and bottom-right; '' hides one"),
    fonts: z
      .object({ display: z.string(), body: z.string(), mono: z.string() })
      .partial()
      .describe("Google Fonts family names, or 'system'"),
    tokens: z
      .object({
        fg: hex,
        muted: hex,
        accent: hex,
        accentFg: hex.describe("Text on accent-coloured buttons"),
        ink: hex.describe("Shade and page colour, usually the background palette's darkest"),
        shade: z.enum(ids(SHADES)).describe("Scrim over the art so copy reads"),
        shadeStrength: z.number().min(0).max(1),
        radius: z.number().min(0).max(40),
        buttonStyle: z.enum(ids(BUTTON_STYLES)),
        headlineScale: z.number().min(0.5).max(2),
        headlineWeight: z.number().min(100).max(900),
        tracking: z.number().min(-0.12).max(0.3).describe("Headline letter spacing in em; display type looks best tight, -0.06..-0.02"),
        uppercase: z.boolean(),
        italicAccent: z.boolean(),
        accentStyle: z.enum(ids(ACCENTS)).describe(ACCENTS.map((x) => `${x.id}: ${x.hint}`).join("; ")),
        wordmark: z.enum(ids(WORDMARKS)).describe(WORDMARKS.map((x) => `${x.id}: ${x.hint}`).join("; ")),
        sky: z.boolean().describe("Little pixel ships, UFOs, satellites and shooting stars cross the sky"),
        pointer: z.enum(ids(POINTERS)).describe(POINTERS.map((x) => `${x.id}: ${x.hint}`).join("; ")),
      })
      .partial(),
    css: z.string().max(40000).describe("Extra CSS after the generated styles. Variables: --fg --muted --accent --accent-fg --ink --radius --display --body --mono --hs"),
    html: z
      .string()
      .max(80000)
      .describe(
        "Replaces the generated content (inside .page, a full-viewport grid with rows auto/1fr/auto) while keeping the background, shade, fonts and tokens. '' goes back to generated. Classes .btn.primary/.btn.secondary, .pill, .eyebrow, .note>.dot, .soc are styled",
      ),
    hidden: z.array(z.enum(ids(COMPONENTS))).describe("Parts not shown; their copy is kept, so removing one from the list brings it back"),
    place: z
      .record(
        z.enum(ids(COMPONENTS)),
        z.object({
          x: z.number().min(-0.2).max(1.2),
          y: z.number().min(-0.2).max(1.2),
          ax: z.number().min(0).max(1),
          ay: z.number().min(0).max(1),
          w: z.number().min(0.05).max(1).optional(),
        }),
      )
      .describe(
        "Parts pulled out of the layout and pinned (wide screens only; phones stack): x, y in 0..1 of the content box, ax, ay which point of the part sits there (1,0 = its top-right), w its width as a share. {} unpins all",
      ),
    title: z.string().max(120),
    description: z.string().max(300),
  })
  .partial();

const CHROMES = [
  process.env.DITHER_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((p): p is string => Boolean(p));

const LANDING_DEVICES = { desktop: [1440, 900], laptop: [1280, 720], mobile: [390, 844] } as const;

/** Screenshot `html` at a device size in headless Chrome. Fonts load from the network. */
async function screenshot(html: string, width: number, height: number): Promise<Buffer> {
  const chrome = CHROMES.find((p) => existsSync(p));
  if (!chrome) throw new Error("render_landing needs Chrome or Chromium installed (or DITHER_CHROME set to its binary).");
  const dir = await mkdtemp(resolve(tmpdir(), "dither-landing-"));
  try {
    // Headless windows can't go narrower than ~500px, so phones render in a
    // frame of their real width inside a wider window.
    const page = resolve(dir, "page.html");
    const shell = resolve(dir, "shell.html");
    await writeFile(page, html);
    await writeFile(
      shell,
      `<!doctype html><style>html,body{margin:0;height:100%;background:#111}body{display:grid;place-items:center}iframe{display:block;border:0;width:${width}px;height:${height}px}</style><iframe src="page.html"></iframe>`,
    );
    const png = resolve(dir, "shot.png");
    const proc = Bun.spawn(
      [
        chrome,
        "--headless=new",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--hide-scrollbars",
        "--allow-file-access-from-files",
        `--window-size=${Math.max(width, 600)},${height}`,
        "--virtual-time-budget=5000",
        `--user-data-dir=${resolve(dir, "profile")}`,
        `--screenshot=${png}`,
        `file://${shell}`,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    const timer = setTimeout(() => proc.kill(), 60_000);
    await proc.exited;
    clearTimeout(timer);
    if (!existsSync(png)) throw new Error("Chrome did not produce a screenshot");
    return await readFile(png);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function landingSummary(r: LandingResult): string {
  const l = r.landing;
  return [
    `Landing page: ${l.layout} layout over the ${r.background.pattern} background (${r.background.width}×${r.background.height}).`,
    `Headline: ${JSON.stringify(l.headline)} · fonts ${l.fonts.display} / ${l.fonts.body} / ${l.fonts.mono} · accent ${l.tokens.accent} · buttons ${l.tokens.buttonStyle} · shade ${l.tokens.shade} ${l.tokens.shadeStrength}`,
    l.html.trim() ? "Custom HTML is on." : "",
    `HTML ${(r.html.length / 1024).toFixed(0)} KB. Look at it with render_landing.`,
  ]
    .filter(Boolean)
    .join("\n");
}

server.registerTool(
  "get_landing",
  {
    title: "Get landing page",
    description: "The landing page recipe in the app's Landing tab: copy, layout, fonts, tokens, custom CSS/HTML. The background is the Background tab's design.",
    annotations: { readOnlyHint: true },
    inputSchema: { include_html: z.boolean().optional().describe("Also return the full built HTML") },
  },
  async ({ include_html }) => {
    const r = await ask<LandingResult>({ type: "get_landing" });
    const text = `${landingSummary(r)}\n\n${JSON.stringify(r.landing, null, 2)}${include_html ? `\n\n${r.html}` : ""}`;
    return { content: [{ type: "text", text }] };
  },
);

server.registerTool(
  "set_landing",
  {
    title: "Design landing page",
    description: [
      "Design a one-screen, no-scroll startup landing page over the current background (shape that with set_design first; presets work well).",
      "Patches the recipe (tokens and fonts merge key by key) and switches the app to its Landing tab so the person sees it live.",
      "Aim for big, confident type and few words: brand, a headline that carries the page, one or two lines of copy, one primary button, maybe a secondary, a status note, socials.",
      "tokens_from_palette derives text/accent/ink colours from the background palette, a good start. For layouts the recipe can't express, write css, or html to replace the content entirely.",
      "Check the result with render_landing, at desktop and mobile.",
    ].join(" "),
    inputSchema: {
      patch: landingPatch.optional(),
      reset: z.boolean().optional().describe("Start from the defaults"),
      preset: z
        .enum(LANDING_PRESETS.map((p) => p.id) as [string, ...string[]])
        .optional()
        .describe(`A whole look (background, layout, type, colour, effects) that keeps the copy; patch applies after. ${LANDING_PRESETS.map((p) => `${p.id}: ${p.name}`).join(", ")}`),
      randomize: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("A new random composition from this seed: layout, which parts show and where, type, buttons, effects, a background preset. Keeps the copy; patch applies after"),
      tokens_from_palette: z.boolean().optional().describe("Derive colour tokens from the background palette, before patch"),
      note,
    },
  },
  async ({ patch, reset, preset, randomize, tokens_from_palette, note: why }) => {
    const r = await ask<LandingResult>({ type: "set_landing", patch, reset, preset, randomize, tokensFromPalette: tokens_from_palette }, undefined, why);
    return { content: [{ type: "text", text: landingSummary(r) }] };
  },
);

server.registerTool(
  "render_landing",
  {
    title: "Render landing page",
    description: "Screenshot the landing page as a browser shows it, at desktop, laptop and/or mobile size, to check the design. Needs Chrome or Chromium on this machine. save_to writes the PNG too.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      devices: z
        .array(z.enum(["desktop", "laptop", "mobile"]))
        .min(1)
        .max(3)
        .optional()
        .describe("Default: desktop and mobile"),
      save_to: z.string().optional().describe(`Directory or file prefix for the PNGs; relative paths land in ${OUT_DIR}`),
    },
  },
  async ({ devices = ["desktop", "mobile"], save_to }) => {
    const r = await ask<LandingResult>({ type: "export_landing" });
    const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [];
    for (const d of devices) {
      const [w, h] = LANDING_DEVICES[d];
      const png = await screenshot(r.html, w, h);
      content.push({ type: "text", text: `${d} ${w}×${h}` });
      content.push({ type: "image", data: png.toString("base64"), mimeType: "image/png" });
      if (save_to) {
        const path = outPath(`${save_to.replace(/\.png$/i, "")}-${d}.png`, "");
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, png);
        tell(`Saved ${d} screenshot to ${path}`);
      }
    }
    return { content };
  },
);

server.registerTool(
  "export_landing",
  {
    title: "Export landing page",
    description: "Write the landing page as one self-contained HTML file (background canvas, fonts link, styles, content). Without save_to, returns the HTML.",
    inputSchema: { save_to: z.string().optional().describe(`File path; relative paths land in ${OUT_DIR}`) },
  },
  async ({ save_to }) => {
    const r = await ask<LandingResult>({ type: "export_landing" });
    if (!save_to) return { content: [{ type: "text", text: r.html }] };
    const path = outPath(save_to.endsWith(".html") ? save_to : `${save_to}.html`, "");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, r.html);
    tell(`Saved landing page to ${path}`);
    return { content: [{ type: "text", text: `Saved landing page (${(r.html.length / 1024).toFixed(0)} KB) to ${path}` }] };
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
