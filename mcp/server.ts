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
import { ARTS, CHART_TYPES, DECK_TEMPLATES, DECK_THEMES, EXTRA_TYPES, KIND_IDS, SHAPE_PATHS, type ShapeName, SLIDE_KINDS } from "../src/deck.ts";
import { BRIDGE_PORT, type DeckResult, type DesignResult, type FileResult, type HtmlResult, type LandingResult, type Notice, type Reply, type Request, type Result } from "../src/protocol.ts";

/* Dithered over MCP.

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
// Each request remembers the tab it went to and its envelope, so it can move if that tab goes.
const pending = new Map<number, { resolve: (r: Reply) => void; timer: Timer; ws: ServerWebSocket<unknown>; envelope: string }>();

const BIND_RETRY_MS = 3000;

/** Listen for the app tab. If the port is taken, keep trying: whatever holds it may let go. */
function listen(): void {
  try {
    Bun.serve({
      hostname: "127.0.0.1",
      port: PORT,
      fetch(req, server) {
        if (server.upgrade(req)) return undefined;
        return new Response("Dithered MCP bridge", { status: 426 });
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
          // Requests in flight on a tab that went away (a reload, or React's dev
          // double-mount closing its first socket) go to the tab that took over.
          const next = current();
          for (const [id, entry] of pending) {
            if (entry.ws !== ws) continue;
            if (next) {
              entry.ws = next;
              next.send(entry.envelope);
            } else {
              clearTimeout(entry.timer);
              pending.delete(id);
              entry.resolve({ id, ok: false, error: "The app tab closed before it answered. Reopen it and retry." });
            }
          }
        },
      },
    });
    bridgeError = null;
    log(`bridge listening on ws://127.0.0.1:${PORT}`);
  } catch (error) {
    if (!bridgeError) log(`port ${PORT} taken, retrying`, error);
    bridgeError = [
      `The bridge port ${PORT} is taken, so the app tab cannot reach this server.`,
      `Usually another Dithered MCP server, or a second \`bun run dev\` that fell back onto ${PORT}: stop it (\`lsof -iTCP:${PORT} -sTCP:LISTEN\`) and this server picks the port up within seconds.`,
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
        "Dithered isn't open.",
        "Open the Dithered app, or run `bun run dev` in a clone and open it in a browser.",
        "It connects on its own within a couple of seconds; then retry.",
      ].join(" "),
  );
}

/** With the desktop app installed, a request brings it up instead of failing. */
async function appTab(): Promise<ServerWebSocket<unknown>> {
  const open = current();
  if (open) return open;
  if (process.platform === "darwin") Bun.spawn(["open", "-g", "-a", "Dithered"], { stdout: "ignore", stderr: "ignore" });
  for (let i = 0; i < 40; i++) {
    await Bun.sleep(250);
    const ws = current();
    if (ws) return ws;
  }
  throw noApp();
}

async function ask<T extends Result>(request: Request, timeoutMs = 60_000, note?: string): Promise<T> {
  const ws = await appTab();
  const id = nextId++;
  const reply = await new Promise<Reply>((resolveReply) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolveReply({ id, ok: false, error: `The app did not answer within ${timeoutMs / 1000}s.` });
    }, timeoutMs);
    const envelope = JSON.stringify({ id, request, note });
    pending.set(id, { resolve: resolveReply, timer, ws, envelope });
    ws.send(envelope);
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
    logo: z.boolean().describe("Show the logo loaded with load_logo, dithered into the pattern"),
    logoSize: z.number().min(0.05).max(2).describe("Logo's longer side as a share of the frame's short side"),
    logoTone: z.number().min(0).max(1).describe("Where the logo lands on the palette ramp: 0 darkest, 1 lightest"),
    logoMix: z.number().min(0).max(1).describe("How solid the logo is; below 1 the pattern dithers through it"),
    logoHalo: z.number().min(0).max(1).describe("A ring of the opposite tone around the logo, for legibility"),
    logoColors: z.boolean().describe("Keep the logo's own light and dark instead of one flat tone"),
    logoX: z.number().min(-2).max(2).describe("Logo centre, frame units (short side = 2)"),
    logoY: z.number().min(-2).max(2),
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
  { name: "dithered", version: "0.1.0" },
  {
    instructions: [
      "Dithered makes pixel-art dithered avatars (square) and backgrounds (desktop, mobile, reels, social and web sizes), as PNG or seamlessly looping MP4/WebM.",
      "It renders in an open browser tab of the app; tools fail with setup instructions if none is connected.",
      "Workflow: describe_options once, then set_design (or randomize) to shape a design, render_image with include_image to look at it, iterate, then render_image / render_video with save_to for final files.",
      "set_design patches the current recipe unless reset is true. Palettes are ramps: list colours dark to light for a natural look.",
      "For website backgrounds: set_design with a preset (see describe_options), tune interact/drive, then export_html gives a self-contained <canvas>+<script> snippet to paste into the page.",
      "To dither a photo or logo, load_image a file: it becomes the 'image' pattern, mapped onto the palette (extract_palette takes the image's own colours).",
      "For a startup landing page: shape a background (set_design, presets), then set_landing for copy, layout, fonts and tokens, render_landing to look at desktop and mobile, iterate, export_landing to save one HTML file.",
      "For an investor pitch deck: set_deck with a template (pre-seed, seed, demo-day, eu-efficient) and a theme, then rewrite every slide with edit (headlines that state the takeaway, real numbers), render_deck to look, iterate, export_deck to save HTML or PDF. Each slide's notes carry the guidance for it.",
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
      deck: {
        kinds: SLIDE_KINDS,
        arts: ARTS,
        chartTypes: CHART_TYPES,
        templates: DECK_TEMPLATES.map((t) => ({ id: t.id, name: t.name, hint: t.hint, slides: t.slides.map((o) => `${o.kind}: ${o.eyebrow || "cover"}`) })),
        themes: DECK_THEMES.map((t) => ({ id: t.id, name: t.name, background: t.background, fonts: t.fonts, artCover: t.tokens.artCover, artBody: t.tokens.artBody })),
        note: "Slides are 1920×1080. Headlines state the takeaway (*stars* mark accent words). One idea per slide; numbers big, with their source. Images: a local file path, an https URL or a data: URL.",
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
  "load_logo",
  {
    title: "Load logo",
    description:
      "Put a logo into the design: it is dithered into the pattern, in the same cells and palette, centred by default. A logo without transparency has its flat background keyed out. Tune it with set_params (logoSize, logoTone, logoMix, logoHalo, logoX/logoY).",
    inputSchema: {
      path: z.string().describe("Logo file on this machine (svg or png with transparency work best)"),
      mode,
      size: z.number().min(0.05).max(2).optional().describe("Logo's longer side as a share of the frame's short side"),
      tone: z.number().min(0).max(1).optional().describe("0 darkest palette colour, 1 lightest"),
      note,
    },
  },
  async ({ path, mode: m, size, tone, note: why }) => {
    const file = isAbsolute(path) ? path : resolve(process.cwd(), path);
    let data: string;
    let mime: string | undefined;
    try {
      mime = MIME[extname(file).toLowerCase()];
      if (!mime) throw new Error(`Unsupported image type: ${extname(file) || "no extension"}`);
      const info = await stat(file);
      if (info.size > 20 * 1024 * 1024) throw new Error("Logo is over 20 MB");
      data = (await readFile(file)).toString("base64");
    } catch (error) {
      tell(`Could not load ${basename(file)}: ${error instanceof Error ? error.message : String(error)}`, "error");
      throw error;
    }
    const patch = { ...(size !== undefined ? { logoSize: size } : {}), ...(tone !== undefined ? { logoTone: tone } : {}) };
    const r = await ask<DesignResult>({ type: "set_logo", mode: m, data, mime, name: basename(file), patch }, 120_000, why);
    return { content: [{ type: "text", text: `Logo ${basename(file)} in.\n${summary(r)}\n(The logo itself is not in the link.)` }] };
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
async function screenshot(html: string, width: number, height: number, scale = 1): Promise<Buffer> {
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
        `--force-device-scale-factor=${scale}`,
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

// ---- pitch decks ----

const imageRef = z.string().max(4_000_000).describe("A local file path, an https URL, or a data: URL; '' removes it");

const crop = z
  .object({
    x: z.number().min(0).max(100).describe("Point kept in view, left to right; 50 is the centre"),
    y: z.number().min(0).max(100).describe("Point kept in view, top to bottom"),
    z: z.number().min(1).max(8).describe("Zoom; 1 fills the frame"),
    s: z.number().min(0).max(900).describe("Team portraits only: frame size in px; 0 keeps the layout's"),
  })
  .partial()
  .describe("How the image sits in its frame");

const extra = z
  .object({
    id: z.string().max(40).describe("Keep it to change an element in place; new elements get one"),
    type: z.enum(EXTRA_TYPES).describe("text (typed anywhere), image, video (plays muted, looping), embed (a YouTube, Vimeo, Loom or Figma link, or any page that allows framing), file (a download chip; text = its name), draw (a vector shape or pen stroke: give shape, or path)"),
    x: z.number().describe("Left edge in slide pixels (slide is 1920×1080; safe margins 112 left/right, 64 top)"),
    y: z.number().describe("Top edge in slide pixels"),
    w: z.number().min(24).describe("Width in slide pixels"),
    h: z.number().min(0).describe("Height in slide pixels; 0 for text, which grows to fit"),
    text: z.string().max(4000).describe("Text: the words (*stars* for accent, \n breaks). Media: a caption or alt text. File: its name"),
    src: z.string().max(80_000_000).describe("Image, video or file: a local path, https URL or data: URL. Embed: the page URL"),
    size: z.number().min(8).max(400).describe("Text size in px (body copy 28–36, headlines 64–120)"),
    font: z.enum(["display", "body", "mono"]),
    weight: z.number().min(100).max(900),
    align: z.enum(["left", "center", "right"]),
    color: z.string().describe("#rrggbb, or '' to follow the theme"),
    fit: z.enum(["cover", "contain"]).describe("Images and video: fill the box, or show all of it"),
    crop,
    shape: z.enum(Object.keys(SHAPE_PATHS) as [ShapeName, ...ShapeName[]]).describe("Draw: a ready-made path stretched over the box: rect, ellipse, line (top-left to bottom-right), hline, vline, arrow (pointing right; flip with a path)"),
    path: z.string().max(200_000).describe("Draw: SVG path data in a 0–1000 square stretched over the box, e.g. 'M0 1000L500 0L1000 1000Z'. Overrides shape"),
    stroke: z.number().min(0).max(120).describe("Draw: line width in px; 0 for a fill only"),
    fill: z.string().describe("Draw: fill #rrggbb, or '' for none"),
  })
  .partial();

const slidePatch = z
  .object({
    kind: z.enum(KIND_IDS).describe(SLIDE_KINDS.map((k) => `${k.id}: ${k.hint}`).join(" | ")),
    art: z.enum(ids(ARTS)).describe(ARTS.map((x) => `${x.id}: ${x.hint}`).join("; ")),
    eyebrow: z.string().max(80).describe("Small mono section label above the headline, e.g. 'Traction'. On the cover, '' shows the deck's round"),
    headline: z.string().max(240).describe("The takeaway as a sentence; *stars* for accent words, \n breaks the line. Under ~10 words"),
    body: z.string().max(600).describe("One or two lines backing the headline. Quote slides: the attribution"),
    items: z
      .array(z.object({ title: z.string().max(80), value: z.string().max(24), body: z.string().max(240), image: imageRef, crop }).partial())
      .max(12)
      .describe("Per kind: points (title, value = a figure, body), metric/chart (value, title = label, body), market tiers (value, title, body = the math), team (title = name, value = role, body = proof, image = photo), logos (title, image), product callouts (title, body), ask use of funds (title, value = '55%', body)"),
    list: z.array(z.string().max(160)).max(6).describe("Statement proof points, or the ask's milestones"),
    chart: z
      .object({
        type: z.enum(ids(CHART_TYPES)),
        labels: z.array(z.string().max(16)).max(24),
        values: z.array(z.number()).max(24).describe("Actuals, not cumulative, in raw units (1200000, not 1.2)"),
        prefix: z.string().max(4).describe("e.g. '$'"),
        suffix: z.string().max(6).describe("e.g. '%'; with a suffix values are not abbreviated"),
      })
      .partial(),
    table: z
      .object({
        cols: z.array(z.string().max(40)).max(6).describe("Criteria buyers use"),
        rows: z.array(z.object({ label: z.string().max(40), cells: z.array(z.string().max(40)).max(6).describe("yes, partial, no, or short text"), us: z.boolean().optional() })).max(8),
      })
      .partial(),
    image: imageRef.describe("Product slide screenshot"),
    imageCrop: crop,
    notes: z.string().max(2000).describe("Speaker notes: shown with N while presenting, never printed"),
    skip: z.boolean().describe("Keep in the deck but leave out of the presentation and PDF"),
    extras: z.array(extra).max(40).describe("Free elements over the layout; replaces the slide's list (use place/unplace in set_deck to add or remove one)"),
  })
  .partial();

const deckPatch = z
  .object({
    company: z.string().max(60),
    mark: z.string().max(20000).describe("Logo: inline <svg> (currentColor / var(--accent)), '' for the pixel mark, 'none' for none"),
    round: z.string().max(80).describe("e.g. 'Seed · raising $4M'; the cover shows it"),
    contact: z.string().max(120),
    footer: z.string().max(80).describe("Bottom-left on every slide, e.g. 'Confidential'"),
    fonts: z.object({ display: z.string(), body: z.string(), mono: z.string() }).partial(),
    tokens: z
      .object({
        fg: hex,
        muted: hex,
        accent: hex,
        accentFg: hex,
        ink: hex.describe("Slide colour where the art doesn't show"),
        radius: z.number().min(0).max(40),
        headlineScale: z.number().min(0.5).max(1.6),
        headlineWeight: z.number().min(100).max(900),
        tracking: z.number().min(-0.12).max(0.3),
        uppercase: z.boolean(),
        italicAccent: z.boolean(),
        accentStyle: z.enum(ids(ACCENTS)),
        artCover: z.enum(["full", "right", "strip", "none"]).describe("Art on the cover, statements and quotes"),
        artBody: z.enum(["full", "right", "strip", "none"]).describe("Art on every other slide; strip or none keep data slides calm"),
        shadeStrength: z.number().min(0).max(1),
        drift: z.number().min(0).max(2).describe("Radians the art moves per slide while presenting"),
        numbers: z.boolean(),
        chrome: z.boolean().describe("Brand top-left and footer on every slide"),
        labels: z.boolean().describe("Small section labels (eyebrows) over headlines; off by default, the headline carries the point"),
        ditherPhotos: z.boolean().describe("Dither team photos onto the palette; screenshots stay sharp"),
      })
      .partial(),
    slides: z.array(slidePatch).max(30).describe("Replaces every slide"),
    css: z.string().max(40000).describe("Extra CSS. Slides are .slide.k-<kind>.a-<art>; variables --fg --muted --accent --ink --display --body --mono --hs"),
  })
  .partial();

const IMAGE_MIME: Record<string, string> = { ...MIME };

const MEDIA_MIME: Record<string, string> = {
  ...MIME,
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".zip": "application/zip",
  ".key": "application/octet-stream",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** A free element's local file becomes a data: URL; embeds keep their page URL. */
async function inlineExtra<T extends { type?: string; src?: string }>(x: T): Promise<T> {
  if (!x.src || x.type === "embed" || /^(data:|https?:\/\/)/i.test(x.src)) return x;
  const file = resolve(process.cwd(), x.src.replace(/^~(?=\/)/, homedir()));
  const info = await stat(file);
  if (info.size > 60 * 1024 * 1024) throw new Error(`${basename(file)} is over 60 MB; trim it first`);
  const mime = MEDIA_MIME[extname(file).toLowerCase()] ?? "application/octet-stream";
  return { ...x, src: `data:${mime};base64,${(await readFile(file)).toString("base64")}` };
}

/** Local image paths in a patch become data: URLs; the app tab can't read this machine's files. */
async function inline(src: string | undefined): Promise<string | undefined> {
  if (!src || /^(data:|https?:\/\/)/i.test(src)) return src;
  const file = resolve(process.cwd(), src.replace(/^~(?=\/)/, homedir()));
  const mime = IMAGE_MIME[extname(file).toLowerCase()];
  if (!mime) throw new Error(`Unsupported image type for ${src}`);
  const info = await stat(file);
  if (info.size > 2.5 * 1024 * 1024) throw new Error(`${basename(file)} is over 2.5 MB; resize it first`);
  return `data:${mime};base64,${(await readFile(file)).toString("base64")}`;
}

type SlideIn = z.infer<typeof slidePatch>;
async function inlineSlide(sl: SlideIn): Promise<SlideIn> {
  return {
    ...sl,
    image: await inline(sl.image),
    items: sl.items ? await Promise.all(sl.items.map(async (it) => ({ ...it, image: await inline(it.image) }))) : undefined,
    extras: sl.extras ? await Promise.all(sl.extras.map(inlineExtra)) : undefined,
  };
}

function deckSummary(r: DeckResult): string {
  const dk = r.deck;
  const lines = dk.slides.map(
    (s, i) =>
      `${String(i).padStart(2)} ${s.skip ? "(skipped) " : ""}${s.kind}${s.eyebrow ? ` · ${s.eyebrow}` : ""} · ${JSON.stringify(s.headline)}${
        s.extras.length ? ` · placed: ${s.extras.map((x) => `${x.type} ${x.id} at ${x.x},${x.y} ${x.w}×${x.h || "auto"}${x.type === "text" ? ` ${JSON.stringify(x.text.slice(0, 40))}` : ""}`).join("; ")}` : ""
      }`,
  );
  return [
    `Deck for ${dk.company} (${dk.round}) over the ${r.background.pattern} background: ${dk.fonts.display} / ${dk.fonts.body}, accent ${dk.tokens.accent}, ink ${dk.tokens.ink}, art ${dk.tokens.artCover} on covers, ${dk.tokens.artBody} elsewhere.`,
    "Slides (0-based index, kind, eyebrow, headline):",
    ...lines,
    `HTML ${(r.html.length / 1024).toFixed(0)} KB. Look at it with render_deck.`,
  ].join("\n");
}

server.registerTool(
  "get_deck",
  {
    title: "Get deck",
    description: "The pitch deck in the app's Deck tab: company, theme, and every slide's recipe (kind, copy, items, chart, table, notes). The art behind it is the Background tab's design.",
    annotations: { readOnlyHint: true },
    inputSchema: { full: z.boolean().optional().describe("Also return the full JSON recipe (images elided)") },
  },
  async ({ full }) => {
    const r = await ask<DeckResult>({ type: "get_deck" });
    const elide = (k: string, v: unknown): unknown => ((k === "image" || k === "src") && typeof v === "string" && v.startsWith("data:") ? `(${Math.round(v.length / 1024)} KB ${v.slice(5, v.indexOf(";"))})` : v);
    return { content: [{ type: "text", text: `${deckSummary(r)}${full ? `\n\n${JSON.stringify(r.deck, elide, 2)}` : ""}` }] };
  },
);

server.registerTool(
  "set_deck",
  {
    title: "Design pitch deck",
    description: [
      "Build an investor pitch deck: 1920×1080 slides over the current background, in the app's Deck tab, live.",
      "Start from a template (outlines from YC, Sequoia, CRV and Point Nine guidance) and a theme, then rewrite each slide with edit.",
      "Steps run in order: reset, template, theme, randomize, tokens_from_palette, patch, remove, add, edit, place, unplace, duplicate, move, order, replace, select.",
      "Anything can also be placed freely on a slide with place: text anywhere, images, video, embeds (YouTube, Loom, Figma…), files. The person can drag, resize, type into and delete the same elements in the app, so read get_deck before changing what they placed.",
      "Write like a funded deck: the headline is the takeaway, one idea per slide, numbers big and sourced, a traction curve of actuals, bottom-up market math, an honest competition table, a team slide of proof, an ask with use of funds and dated milestones.",
      "Check with render_deck.",
    ].join(" "),
    inputSchema: {
      reset: z.boolean().optional(),
      template: z
        .enum(DECK_TEMPLATES.map((t) => t.id) as [string, ...string[]])
        .optional()
        .describe(`Replaces the slides with an outline: ${DECK_TEMPLATES.map((t) => `${t.id} (${t.hint})`).join("; ")}`),
      theme: z
        .enum(DECK_THEMES.map((t) => t.id) as [string, ...string[]])
        .optional()
        .describe(`A whole look (background, type, colour, art placement), keeps the slides: ${DECK_THEMES.map((t) => t.id).join(", ")}`),
      randomize: z.number().int().min(0).optional().describe("A random look over the same slides, from this seed"),
      tokens_from_palette: z.boolean().optional(),
      patch: deckPatch.optional(),
      remove: z.array(z.number().int().min(0)).optional().describe("Slide indexes to drop"),
      add: z
        .array(z.object({ kind: z.enum(KIND_IDS), at: z.number().int().min(0).optional(), patch: slidePatch.optional() }))
        .optional()
        .describe("Slides to insert, with starter copy unless patched; at = index it lands on"),
      edit: z.array(z.object({ index: z.number().int().min(0), patch: slidePatch })).optional().describe("Patches by index, after remove and add. items, list and table rows replace whole lists"),
      place: z
        .array(z.object({ slide: z.number().int().min(0), extra }))
        .optional()
        .describe("Free elements to add to a slide, or, with an existing id, to change in place (only the given fields)"),
      unplace: z.array(z.object({ slide: z.number().int().min(0), id: z.string() })).optional().describe("Free elements to remove, by slide and id"),
      duplicate: z.array(z.number().int().min(0)).optional().describe("Slides to copy, by index (after edit); each copy lands right after its original"),
      order: z.array(z.number().int().min(0)).optional().describe("The whole new slide order as old indexes, e.g. [0, 3, 1, 2, …]; every index exactly once"),
      replace: z.array(z.object({ find: z.string().min(1), with: z.string() })).optional().describe("Find and replace across every piece of text in the deck (company, round, copy, tables, notes, text boxes)"),
      move: z.object({ from: z.number().int().min(0), to: z.number().int().min(0) }).optional(),
      select: z.number().int().min(0).optional().describe("The slide the app shows"),
      note,
    },
  },
  async ({ reset, template, theme, randomize, tokens_from_palette, patch, remove, add, edit, place, unplace, duplicate, order, replace, move, select, note: why }) => {
    let p = patch;
    if (p?.slides) p = { ...p, slides: await Promise.all(p.slides.map(inlineSlide)) };
    const a = add ? await Promise.all(add.map(async (x) => ({ ...x, patch: x.patch ? await inlineSlide(x.patch) : undefined }))) : undefined;
    const e = edit ? await Promise.all(edit.map(async (x) => ({ ...x, patch: await inlineSlide(x.patch) }))) : undefined;
    const pl = place ? await Promise.all(place.map(async (x) => ({ ...x, extra: await inlineExtra(x.extra) }))) : undefined;
    const r = await ask<DeckResult>(
      { type: "set_deck", reset, template, theme, randomize, tokensFromPalette: tokens_from_palette, patch: p, remove, add: a, edit: e, place: pl, unplace, duplicate, order, replace, move, select },
      120_000,
      why,
    );
    return { content: [{ type: "text", text: deckSummary(r) }] };
  },
);

server.registerTool(
  "render_deck",
  {
    title: "Render deck",
    description: "Screenshot slides as they print, with the art still, to check the design. Needs Chrome or Chromium. Returns half-size images unless full_size; save_to writes PNGs.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      slides: z.array(z.number().int().min(0)).max(30).optional().describe("0-based indexes; default all presented slides, at most 8 when returning images"),
      full_size: z.boolean().optional().describe("1920×1080 instead of 960×540"),
      save_to: z.string().optional().describe(`Directory or file prefix for the PNGs; relative paths land in ${OUT_DIR}`),
    },
  },
  async ({ slides, full_size, save_to }) => {
    const r = await ask<DeckResult>({ type: "export_deck", slides: true }, 120_000);
    const pages = r.slides ?? [];
    const pick = (slides ?? pages.map((_, i) => i)).filter((i) => pages[i]).slice(0, save_to ? 30 : 8);
    const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [];
    if (!pick.length) content.push({ type: "text", text: "No such slides (skipped slides don't render)." });
    for (const i of pick) {
      const png = await screenshot(pages[i] as string, 1920, 1080, full_size || save_to ? 1 : 0.5);
      if (save_to) {
        const path = outPath(`${save_to.replace(/\.png$/i, "")}-${String(i + 1).padStart(2, "0")}.png`, "");
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, png);
        content.push({ type: "text", text: `slide ${i} saved to ${path}` });
      } else {
        content.push({ type: "text", text: `slide ${i} · ${r.deck.slides[i]?.kind}` });
        content.push({ type: "image", data: png.toString("base64"), mimeType: "image/png" });
      }
    }
    if (save_to) tell(`Saved ${pick.length} slide PNGs`);
    return { content };
  },
);

/* Where everything sits on a slide, measured in a real browser with the
   slide's fonts: so an agent can put a free element in empty space, size a
   text box to its neighbours, or spot text that runs into something. */
const MEASURE = `<script>
(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){
var st=document.querySelector(".stage").getBoundingClientRect(),sl=document.querySelector(".slide.on")||document.querySelector(".slide");
var Q=[["brand",".brand"],["eyebrow",".eyebrow"],["headline",".hl"],["body",".lede"],["contact",".contact"],["proof",".proof li"],["card",".cards>*"],["metric",".metrics>*"],["tier",".tiers>*"],["callout",".callouts>*"],["screenshot",".window"],["chart",".plot"],["table","table.matrix"],["person",".people>*"],["logo",".logos .logo"],["funds",".funds"],["milestones",".miles"],["attribution",".who"],["footer",".foot"],["number",".num"]];
var out=[];Q.forEach(function(q){[].forEach.call(sl.querySelectorAll(q[1]),function(el,i){var r=el.getBoundingClientRect();if(!r.width||!r.height)return;
out.push({what:q[0]+(sl.querySelectorAll(q[1]).length>1?" "+i:""),x:Math.round(r.left-st.left),y:Math.round(r.top-st.top),w:Math.round(r.width),h:Math.round(r.height),text:(el.innerText||"").replace(/\\s+/g," ").trim().slice(0,60)})})});
[].forEach.call(sl.querySelectorAll(".xel"),function(el,i){var r=el.getBoundingClientRect();out.push({what:"placed "+i,x:Math.round(r.left-st.left),y:Math.round(r.top-st.top),w:Math.round(r.width),h:Math.round(r.height),text:(el.innerText||"").replace(/\\s+/g," ").trim().slice(0,60)})});
var pre=document.createElement("pre");pre.id="layout";pre.textContent=JSON.stringify(out);document.body.append(pre)})
</script>`;

async function measure(html: string): Promise<{ what: string; x: number; y: number; w: number; h: number; text: string }[]> {
  const chrome = CHROMES.find((p) => existsSync(p));
  if (!chrome) throw new Error("layout_deck needs Chrome or Chromium installed (or DITHER_CHROME set to its binary).");
  const dir = await mkdtemp(resolve(tmpdir(), "dither-layout-"));
  try {
    const page = resolve(dir, "slide.html");
    await writeFile(page, html.replace("</body>", `${MEASURE}</body>`));
    const proc = Bun.spawn(
      [chrome, "--headless=new", "--hide-scrollbars", "--window-size=1920,1080", "--virtual-time-budget=5000", `--user-data-dir=${resolve(dir, "profile")}`, "--dump-dom", `file://${page}`],
      { stdout: "pipe", stderr: "ignore" },
    );
    const timer = setTimeout(() => proc.kill(), 60_000);
    const dom = await new Response(proc.stdout).text();
    clearTimeout(timer);
    const json = dom.match(/<pre id="layout">([\s\S]*?)<\/pre>/)?.[1];
    if (!json) throw new Error("Chrome did not measure the slide");
    return JSON.parse(json.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

server.registerTool(
  "layout_deck",
  {
    title: "Measure deck layout",
    description:
      "Where everything sits on each slide, in slide pixels (1920×1080, origin top-left), measured in Chrome with the real fonts: headline, body, cards, chart, table, people, footer, and every placed element (in the order of the slide's extras). Use it to place free elements in empty space, line them up with the layout, or catch text that overflows. Needs Chrome.",
    annotations: { readOnlyHint: true },
    inputSchema: { slides: z.array(z.number().int().min(0)).max(30).optional().describe("0-based indexes; default all") },
  },
  async ({ slides }) => {
    const r = await ask<DeckResult>({ type: "export_deck", slides: true }, 120_000);
    const pages = r.slides ?? [];
    const pick = (slides ?? pages.map((_, i) => i)).filter((i) => pages[i]);
    const lines: string[] = ["Slide boxes in px (x,y w×h). Safe area: x 112–1808, y 64–1016; footer row near y 960."];
    for (const i of pick) {
      const boxes = await measure(pages[i] as string);
      const s = r.deck.slides[i];
      lines.push(`\nslide ${i} · ${s?.kind}${s?.extras.length ? ` · placed ids in order: ${s.extras.map((x) => x.id).join(", ")}` : ""}`);
      for (const b of boxes) lines.push(`  ${b.what.padEnd(12)} ${b.x},${b.y} ${b.w}×${b.h}${b.text ? `  ${JSON.stringify(b.text)}` : ""}`);
      const bottom = Math.max(...boxes.filter((b) => !/footer|number|brand/.test(b.what)).map((b) => b.y + b.h), 0);
      lines.push(`  free below content: y ${bottom}–940`);
    }
    return { content: [{ type: "text", text: lines.join("\n") }] };
  },
);

server.registerTool(
  "undo",
  {
    title: "Undo",
    description: "Step back through the app's own history, as ⌘Z does: the design (avatar and background recipes) or the deck. The person's own edits are in the same history.",
    inputSchema: { target: z.enum(["design", "deck"]), steps: z.number().int().min(1).max(50).optional(), note },
  },
  async ({ target, steps, note: why }) => {
    const r = await ask<Result>({ type: "undo", target, steps }, 120_000, why);
    return { content: [{ type: "text", text: "deck" in r ? deckSummary(r as DeckResult) : summary(r as DesignResult) }] };
  },
);

server.registerTool(
  "present_deck",
  {
    title: "Present deck",
    description: "Open the deck fullscreen in the desktop app's Present window, from a slide. In a browser tab, popup blocking usually stops it.",
    inputSchema: { slide: z.number().int().min(0).optional().describe("0-based index; default the slide in hand"), note },
  },
  async ({ slide, note: why }) => {
    await ask<DesignResult>({ type: "present", slide }, 30_000, why);
    return { content: [{ type: "text", text: "Presenting." }] };
  },
);

server.registerTool(
  "clear_media",
  {
    title: "Remove image or logo",
    description: "Take away the dropped image (the source of the image pattern) or the logo dithered into the design.",
    inputSchema: { what: z.enum(["image", "logo"]), note },
  },
  async ({ what, note: why }) => {
    const r = await ask<DesignResult>({ type: "clear_media", what }, 30_000, why);
    return { content: [{ type: "text", text: `The ${what} is gone.\n${summary(r)}` }] };
  },
);

/** The deck as a PDF, one slide per page, through headless Chrome's print. */
async function printPdf(html: string, path: string): Promise<void> {
  const chrome = CHROMES.find((p) => existsSync(p));
  if (!chrome) throw new Error("A PDF needs Chrome or Chromium installed (or DITHER_CHROME set to its binary). Or use format html and print from a browser.");
  const dir = await mkdtemp(resolve(tmpdir(), "dither-deck-"));
  try {
    const page = resolve(dir, "deck.html");
    await writeFile(page, html);
    const proc = Bun.spawn(
      [
        chrome,
        "--headless=new",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--allow-file-access-from-files",
        "--virtual-time-budget=8000",
        "--run-all-compositor-stages-before-draw",
        "--no-pdf-header-footer",
        `--user-data-dir=${resolve(dir, "profile")}`,
        `--print-to-pdf=${path}`,
        `file://${page}`,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    const timer = setTimeout(() => proc.kill(), 120_000);
    await proc.exited;
    clearTimeout(timer);
    if (!existsSync(path)) throw new Error("Chrome did not produce a PDF");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

server.registerTool(
  "export_deck",
  {
    title: "Export deck",
    description:
      "Save the deck. html: one self-contained file that presents (arrows, F fullscreen, N notes, the art drifting between slides) and prints. pdf: one slide per page, text selectable, for DocSend and email; needs Chrome.",
    inputSchema: {
      format: z.enum(["html", "pdf", "dithered"]).default("pdf").describe("dithered: a deck file (deck, design, all media), to open in the desktop app or another browser"),
      save_to: z.string().optional().describe(`File path; relative paths land in ${OUT_DIR}. Default: <company>-deck.<format>`),
    },
  },
  async ({ format, save_to }) => {
    const r = await ask<DeckResult>({ type: "export_deck" }, 120_000);
    const name = `${r.deck.company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pitch"}-deck.${format}`;
    const path = outPath(save_to ? (extname(save_to) ? save_to : `${save_to}.${format}`) : name, "");
    await mkdir(dirname(path), { recursive: true });
    if (format === "pdf") await printPdf(r.html, path);
    else if (format === "dithered") {
      const { design } = await ask<DesignResult>({ type: "get_design" });
      await writeFile(path, JSON.stringify({ app: "dithered", version: 1, deck: r.deck, design }));
    } else await writeFile(path, r.html);
    const kb = (await stat(path)).size / 1024;
    tell(`Saved deck ${format.toUpperCase()} to ${path}`);
    return { content: [{ type: "text", text: `Saved ${r.deck.slides.filter((x) => !x.skip).length}-slide deck as ${format.toUpperCase()} (${kb.toFixed(0)} KB) to ${path}` }] };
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
