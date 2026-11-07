#!/usr/bin/env bun
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { ServerWebSocket } from "bun";
import { z } from "zod";
import { generate, parse, walk } from "css-tree";
import { PLACEMENTS } from "../src/embed.ts";
import { ACCENTS, BUTTON_STYLES, COMPONENTS, FONTS, LANDING_PRESETS, LAYOUTS, PAIRINGS, SECTION_LAYOUTS, SHADES, SOCIALS, WORDMARKS, type LandingPatch, type SectionOperation, type VariantOperation } from "../src/landing.ts";
import { mapCssAssets, mapMarkupAssets, type Composition, type ElementChange, type SectionVariant } from "../src/composition.ts";
import { screenshot } from "./capture.ts";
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
import { fetchImageSource } from "../src/media.ts";
import { ARTS, CHART_TYPES, DECK_TEMPLATES, DECK_THEMES, EXTRA_TYPES, KIND_IDS, SHAPE_PATHS, type ShapeName, SLIDE_KINDS } from "../src/deck.ts";
import { BRIDGE_PORT, type DeckResult, type DesignResult, type FileResult, type HtmlResult, type LandingResult, type LandingRootResult, type Notice, type Reply, type Request, type Result } from "../src/protocol.ts";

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
        "Dithered isn't running.",
        "Run `dithered` (or `bun run start` in a clone) and open the URL it prints.",
        "It connects on its own within a couple of seconds; then retry.",
      ].join(" "),
  );
}

function openInBrowser(url: string): void {
  const command = process.platform === "darwin" ? ["open", url] : process.platform === "win32" ? ["cmd", "/c", "start", "", url] : ["xdg-open", url];
  Bun.spawn(command, { stdout: "ignore", stderr: "ignore" }).unref();
}

/** Start the local server when this machine is the one serving the app. */
function launchServer(): void {
  const url = new URL(APP_URL);
  if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) return;
  const bun = Bun.which("bun");
  if (!bun) return;
  Bun.spawn([bun, "run", resolve(REPO, "scripts/serve.ts"), "--no-open", "--port", url.port || "5199"], { stdout: "ignore", stderr: "ignore" }).unref();
}

async function reachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/__health`, { signal: AbortSignal.timeout(500) });
    return res.ok;
  } catch {
    return false;
  }
}

// Do not race duplicate servers when calls arrive at once, but allow a later
// request to try again after the server is gone.
let launchedAt = 0;

/** A request brings the app up instead of failing. */
async function appTab(): Promise<ServerWebSocket<unknown>> {
  const open = current();
  if (open) return open;
  if (!(await reachable(APP_URL))) {
    if (Date.now() - launchedAt > 10_000) {
      launchedAt = Date.now();
      launchServer();
    }
    for (let i = 0; i < 20; i++) {
      await Bun.sleep(150);
      if (await reachable(APP_URL)) break;
    }
  }
  openInBrowser(APP_URL);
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
    cells: z.number().int().min(4).max(512).describe("Cells across the shorter output side; ASCII needs roughly 8 output pixels per cell, so use at most shortSide/8 cells for legibility"),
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
    background: hex.describe("Colour outside the avatar and in pixel gaps or empty ASCII glyph pixels"),
    transparent: z.boolean().describe("Transparent outside the avatar and in pixel gaps or empty ASCII glyph pixels"),
    animate: z.boolean().describe("Animate the live preview in the app"),
    speed: z.number().min(0).max(8).describe("Preview animation speed"),
    fit: z.enum(ids(FITS)).describe("Image pattern: cover crops to fill, contain letterboxes"),
    colorMap: z.enum(ids(COLOR_MAPS)).describe("Image pattern: nearest = photo in palette colours, ramp = brightness gradient map"),
    centerX: z.number().min(-3).max(3).describe("Pattern centre offset, frame units (short side spans -1..1)"),
    centerY: z.number().min(-3).max(3),
    stretch: z.number().min(-2).max(2).describe("Anisotropic squash: negative widens, positive heightens"),
    mirror: z.enum(ids(MIRRORS)).describe("Fold the pattern for symmetry"),
    grain: z.number().min(0).max(1).describe("Per-pixel noise before the palette snap; 0.05–0.2 reads as film grain"),
    cellStyle: z.enum(ids(CELL_STYLES)).describe("Treatment: square, round LED dots, diamond, or real ASCII characters. Works with any pattern/image and existing animation"),
    cellGap: z.number().min(0).max(0.9).describe("Inset within each pixel/character cell, painted in background or transparent"),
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
      "Dithered makes portable dithered and ASCII art for icons, badges, component textures, loading-loop artwork, illustrations, avatars, backgrounds, landing pages and pitch decks, with PNG, live HTML and looping MP4/WebM exports.",
      "It renders in an open browser tab of the app; tools fail with setup instructions if none is connected.",
      "Workflow: describe_options once, choose supplied imagery or simple abstract primitives to match the brief, set_design, render_image with include_image to inspect, iterate, then export. Use picture scenes only when the context asks for them; there is no default scene.",
      "set_design patches the current recipe unless reset is true. Presets are art recipes, not page templates. Palettes are ramps: list colours dark to light for a natural look.",
      "For a small component: choose mode:'background' and format:{id:'custom',width:128,height:128}, tune cells to the shorter side, and set transparent:true for transparent gaps. ASCII needs about 8 output pixels per cell; 128px art should use at most 16 ASCII cells.",
      "For loading-loop artwork, use the loading-loop recipe or abstract geometry and render_video with the requested dimensions/cycles, or export_html with placement:'inline'/'fill'. This is art, not a loader API: the host provides accessible loading/status text, state and reduced-motion alternatives.",
      "For embeds: export_html placement:'inline' keeps the export aspect; 'fill' covers a position:relative host with explicit nonzero width and height. Give meaningful component art an accessible host label, or hide decorative art from assistive technology. Use placement:'page' only for an actual page background.",
      "To dither supplied imagery, load_image accepts a local file or an explicit HTTP(S) URL; load_logo overlays a supplied mark. URL tools fetch server-side and embed bytes, not a browser CORS workaround. UI URL imports require the image host to permit browser CORS; failures leave the accepted asset unchanged.",
      "For a landing page: shape context-appropriate art with set_design, then set_landing for the hero and shared look. Flat sections support generated layouts or custom HTML/CSS with multiple images, rich writing and reusable variants. Read get_landing first; use get_landing section:<id> to discover canonical node IDs for element edits, including page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2. Scoped edits preserve other roots and page fonts/tokens. render_landing shows desktop/mobile; export_landing saves one HTML file.",
      "For an investor pitch deck: set_deck with a template (pre-seed, seed, demo-day, eu-efficient) and a theme, then rewrite every slide with edit (headlines that state the takeaway, real numbers), render_deck to look, iterate, export_deck to save HTML or PDF. Each slide's notes carry the guidance for it.",
      "Every tool that changes something takes a `note`: a short line on what you are going for, shown live in the app. Use it.",
    ].join("\n"),
  },
);

server.registerTool(
  "describe_options",
  {
    title: "Describe options",
    description: "Discover art recipes, patterns, dithers, formats, fonts, hero/section layouts and slide kinds, with component/export guidance and parameter descriptions. Works without the app.",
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
      componentWorkflow: {
        source: "Prefer supplied images/logos or abstract primitives (checker, rings, linear, folds); choose a semantic scene only when requested.",
        dimensions: "Use set_design mode:'background', format:{id:'custom',width,height} for component dimensions; render_image/render_video also accept explicit dimensions.",
        grid: "cells counts the shorter side. ASCII needs roughly 8 output pixels per cell; at 128×128 use cells:16 or fewer.",
        transparency: "transparent:true clears mask exterior, pixel gaps and empty ASCII glyph pixels, not every dark palette colour.",
        embed: "export_html placement:'inline' preserves aspect; placement:'fill' needs a position:relative host with explicit nonzero dimensions.",
        accessibility: "Host supplies an accessible label for meaningful art or aria-hidden for decoration. Loading status/state and reduced-motion alternatives belong to the host, not a dedicated loader API.",
        assets: "load_image/load_logo path accepts local files or explicit HTTP(S) URLs. Server URL imports validate MIME/size and embed bytes; browser UI URL imports require CORS. A failed import preserves the accepted asset.",
        examples: [
          { tool: "set_design", arguments: { mode: "background", reset: true, preset: "badge-grid", format: { id: "custom", width: 96, height: 96 }, params: { transparent: true, cells: 12 }, note: "compact neutral badge art" } },
          { tool: "set_design", arguments: { mode: "background", reset: true, preset: "loading-loop", format: { id: "custom", width: 128, height: 128 }, params: { transparent: true, cells: 16 }, note: "abstract loading-loop artwork" } },
          { tool: "export_html", arguments: { mode: "background", placement: "inline", page: false } },
          { tool: "render_video", arguments: { mode: "background", width: 128, height: 128, seconds: 2, cycles: 1, format: "webm" } },
        ],
      },
      landing: {
        layouts: LAYOUTS,
        sectionLayouts: SECTION_LAYOUTS,
        editableRoots: ["page:header", "page:hero", "page:footer", "page:wordmark", "page:corner1", "page:corner2"],
        authoring: {
          operations: ["add", "edit", "duplicate", "remove", "move", "compose", "element", "apply-variant", "insert-variant"],
          elementChanges: ["text", "html", "attributes", "style", "remove", "insert"],
          discovery: "get_landing section:<ordinary section ID or virtual root ID> returns canonical html/css/revision with data-node-id on every element; node:'root' targets wrapper children.",
          styling: "Custom HTML is inert; CSS is local to one root, supports :scope/media/grid/flex, and inherits shared typography/tokens. Global rules and selectors escaping a root are rejected.",
          variants: "Save named reusable CSS-only layouts or HTML/CSS component templates via variants operations. Library updates do not rewrite existing instances. Full layout application preserves data-content-key content/media slots or fails rather than discarding copy; insertion adds a new component.",
          assets: "Composition/variant HTML and CSS, inserted HTML, image src attributes and local style url() values can reference local image files; MCP embeds them before the atomic page update.",
        },
        buttonStyles: BUTTON_STYLES,
        shades: SHADES,
        accents: ACCENTS,
        wordmarks: WORDMARKS,
        presets: LANDING_PRESETS.map((p) => ({ id: p.id, name: p.name, background: p.background, layout: p.style.layout, fonts: p.style.fonts })),
        socials: SOCIALS.map((x) => ({ id: x.id, label: x.label })),
        fonts: Object.keys(FONTS),
        fontPairings: PAIRINGS,
        note: "Listed Google Fonts families use their supported axes/weights; arbitrary family names load regular weight. 'system' uses the platform font. Ambient geometric marks are opt-in (tokens.ambient). All modes use the art recipe's Params.interact as the single pointer control; 'none' disables it.",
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
      "Change the art recipe in the app. Switches to `mode` if given, patches its recipe with `params` (starting from a curated art preset, or from defaults with reset, if asked). Background mode supports custom output dimensions for components as well as page formats.",
    inputSchema: {
      mode,
      params: params.optional(),
      reset: z.boolean().optional().describe("Start from the tab's defaults instead of the current recipe"),
      preset: z
        .enum(PRESETS.map((p) => p.id) as [string, ...string[]])
        .optional()
        .describe("Start from a curated art recipe; useful for components, avatars, illustrations or backgrounds"),
      format: z
        .object({
          id: z.enum(ids(FORMATS)),
          width: z.number().int().min(16).max(4096).optional().describe("Only for id 'custom'"),
          height: z.number().int().min(16).max(4096).optional().describe("Only for id 'custom'"),
        })
        .optional()
        .describe("Output dimensions in background mode; choose custom for badges, icons, loading loops and other component art"),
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

/** Resolve explicit remote images or local files before changing the accepted asset. */
async function loadImageAsset(source: string, maxBytes: number): Promise<{ data: string; mime: string; name: string }> {
  try {
    if (/^https?:/i.test(source)) {
      const { blob, name } = await fetchImageSource(source, maxBytes);
      return { data: Buffer.from(await blob.arrayBuffer()).toString("base64"), mime: blob.type, name };
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(source)) throw new Error("Use an HTTP(S) URL or a local image file path");
    const file = isAbsolute(source) ? source : resolve(process.cwd(), source.replace(/^~(?=\/)/, homedir()));
    const mime = MIME[extname(file).toLowerCase()];
    if (!mime) throw new Error(`Unsupported image type: ${extname(file) || "no extension"}`);
    const info = await stat(file);
    if (info.size > maxBytes) throw new Error(`Image is over ${maxBytes / (1024 * 1024)} MB`);
    const bytes = await readFile(file);
    if (bytes.byteLength > maxBytes) throw new Error(`Image is over ${maxBytes / (1024 * 1024)} MB`);
    return { data: bytes.toString("base64"), mime, name: basename(file) };
  } catch (error) {
    tell(`Could not load image: ${error instanceof Error ? error.message : String(error)}`, "error");
    throw error;
  }
}

server.registerTool(
  "load_image",
  {
    title: "Load image",
    description:
      "Dither an image from a local file or explicit HTTP(S) URL (40 MB maximum): it becomes the source of the 'image' pattern and is mapped onto the palette. URL fetches run server-side, validate image MIME and embed the bytes. Failed imports leave the accepted image unchanged. Geometry resets so the image shows undistorted; tone, dither, grid and palette stay unless changed.",
    inputSchema: {
      path: z.string().min(1).describe("Local image file path (png, jpg, webp, gif, avif, bmp, svg) or explicit HTTP(S) image URL, including extensionless image endpoints"),
      mode,
      extract_palette: z.number().int().min(2).max(8).optional().describe("Replace the palette with this many of the image's dominant colours"),
      color_map: z.enum(ids(COLOR_MAPS)).optional(),
      fit: z.enum(ids(FITS)).optional(),
      note,
    },
  },
  async ({ path, mode: m, extract_palette, color_map, fit, note: why }) => {
    const { data, mime, name } = await loadImageAsset(path, 40 * 1024 * 1024);
    const r = await ask<DesignResult>(
      { type: "set_image", mode: m, data, mime, name, extractPalette: extract_palette, colorMap: color_map, fit },
      120_000,
      why,
    );
    return { content: [{ type: "text", text: `Loaded ${name}.\n${summary(r)}\n(The image itself is not in the link.)` }] };
  },
);

server.registerTool(
  "load_logo",
  {
    title: "Load logo",
    description:
      "Put a supplied logo from a local file or explicit HTTP(S) URL into the design (20 MB maximum): it is dithered in the same cells and palette, centred by default. URL fetches run server-side, validate image MIME and embed bytes; failure leaves the accepted logo unchanged. A logo without transparency has its flat background keyed out. Tune it with set_design params (logoSize, logoTone, logoMix, logoHalo, logoX/logoY).",
    inputSchema: {
      path: z.string().min(1).describe("Local logo file path or explicit HTTP(S) image URL; SVG or PNG with transparency work best"),
      mode,
      size: z.number().min(0.05).max(2).optional().describe("Logo's longer side as a share of the frame's short side"),
      tone: z.number().min(0).max(1).optional().describe("0 darkest palette colour, 1 lightest"),
      note,
    },
  },
  async ({ path, mode: m, size, tone, note: why }) => {
    const { data, mime, name } = await loadImageAsset(path, 20 * 1024 * 1024);
    const patch = { ...(size !== undefined ? { logoSize: size } : {}), ...(tone !== undefined ? { logoTone: tone } : {}) };
    const r = await ask<DesignResult>({ type: "set_logo", mode: m, data, mime, name, patch }, 120_000, why);
    return { content: [{ type: "text", text: `Logo ${name} in.\n${summary(r)}\n(The logo itself is not in the link.)` }] };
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
      "The current art as a live, self-contained HTML snippet (<canvas> + inline <script>, no dependencies): animates, follows the pointer and pauses offscreen. Components should use inline/fill placement, not page; fill requires a position:relative host with explicit nonzero dimensions. Host supplies accessible labels/loading status or hides decorative art. With page:true, returns a complete demo page.",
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

const link = z.object({ label: z.string().max(60), href: z.string().max(500) }).strict();
const sectionId = z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/);
const rootId = z.union([sectionId, z.enum(["page:header", "page:hero", "page:footer", "page:wordmark", "page:corner1", "page:corner2"])]);
const variantId = sectionId;
const markup = z.string().max(16_000_000);
const localCss = z.string().max(40_000).describe("Local CSS scoped to this root; :scope targets its wrapper. Inherits page fonts/tokens (--fg, --muted, --accent, --display, --body, --mono) unless explicitly overridden. Global rules and escaping selectors are rejected.");
const composition = z.object({ html: markup, css: localCss }).strict();
const sectionVariant = z.object({
  id: variantId,
  name: z.string().min(1).max(120),
  html: markup.optional().describe("Omit for a CSS-only layout; include a component template for insertion or a layout with data-content-key slots to preserve existing copy/media."),
  css: localCss,
}).strict();
const variantOperation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), variant: sectionVariant }).strict(),
  z.object({ op: z.literal("remove"), id: variantId }).strict(),
]);
const elementValues = z.record(z.string().min(1).max(200), z.string().max(16_000_000).nullable());
const elementStyles = z.record(z.string().min(1).max(200), z.string().max(40_000).nullable());
const insertion = z.enum(["before", "after", "start", "end"]);
const elementChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), value: markup }).strict(),
  z.object({ kind: z.literal("html"), html: markup }).strict(),
  z.object({ kind: z.literal("attributes"), values: elementValues }).strict(),
  z.object({ kind: z.literal("style"), values: elementStyles }).strict(),
  z.object({ kind: z.literal("remove") }).strict(),
  z.object({ kind: z.literal("insert"), where: insertion, html: markup }).strict(),
]);
const sectionFields = z.object({
  layout: z.enum(ids(SECTION_LAYOUTS)),
  headline: z.string().max(240),
  body: z.string().max(6000),
  image: z.string().max(16_000_000).describe("Image URL, data URL, or local file path; empty keeps the section copy-only. Composition HTML can contain any number of images."),
  alt: z.string().max(500),
  items: z.array(z.object({ headline: z.string().max(240), body: z.string().max(3000) }).strict()).max(12),
  composition: composition.optional().describe("Canonical custom HTML/CSS, including html:'' for an intentionally empty root. Generated fields no longer compete with it."),
  variant: variantId.optional(),
});
const sectionPatch = sectionFields.partial().strict();
const sectionOperation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), layout: z.enum(ids(SECTION_LAYOUTS)), after: sectionId.optional(), patch: sectionPatch.optional() }).strict(),
  z.object({ op: z.literal("edit"), id: sectionId, patch: sectionPatch }).strict(),
  z.object({ op: z.literal("duplicate"), id: sectionId }).strict(),
  z.object({ op: z.literal("remove"), id: sectionId }).strict(),
  z.object({ op: z.literal("move"), id: sectionId, to: z.number().int().min(0).max(63) }).strict(),
  z.object({ op: z.literal("compose"), id: rootId, html: markup, css: localCss.optional() }).strict(),
  z.object({ op: z.literal("element"), id: rootId, node: z.string().min(1).max(200), change: elementChange }).strict(),
  z.object({ op: z.literal("apply-variant"), id: rootId, variant: variantId }).strict(),
  z.object({ op: z.literal("insert-variant"), id: rootId, node: z.string().min(1).max(200).optional(), variant: variantId, where: insertion.optional() }).strict(),
]);

async function inlineAsset(src: string): Promise<string> {
  return (await inline(src)) ?? src;
}

async function inlineComposition(value: Composition): Promise<Composition> {
  const [html, css] = await Promise.all([mapMarkupAssets(value.html, inlineAsset), mapCssAssets(value.css, inlineAsset)]);
  return { html, css };
}

async function inlineVariant(value: SectionVariant): Promise<SectionVariant> {
  const [html, css] = await Promise.all([
    value.html === undefined ? undefined : mapMarkupAssets(value.html, inlineAsset),
    mapCssAssets(value.css, inlineAsset),
  ]);
  return { ...value, ...(html === undefined ? {} : { html }), css };
}

/** Reuse the stylesheet asset mapper for inline declarations without string slicing. */
async function inlineStyle(style: string): Promise<string> {
  const declarations = parse(style, { context: "declarationList" });
  const mapped = await mapCssAssets(`:scope{${generate(declarations)}}`, inlineAsset);
  const result: string[] = [];
  walk(parse(mapped), {
    visit: "Declaration",
    enter(node) { result.push(generate(node)); },
  });
  return result.join(";");
}

async function inlineElementChange(change: ElementChange): Promise<ElementChange> {
  if (change.kind === "html" || change.kind === "insert") return { ...change, html: await mapMarkupAssets(change.html, inlineAsset) };
  if (change.kind === "attributes") {
    const entries = await Promise.all(Object.entries(change.values).map(async ([key, value]) => {
      if (value === null) return [key, value] as const;
      if (key.toLowerCase() === "src") return [key, await inlineAsset(value)] as const;
      if (key.toLowerCase() === "style") return [key, await inlineStyle(value)] as const;
      return [key, value] as const;
    }));
    return { ...change, values: Object.fromEntries(entries) };
  }
  if (change.kind === "style") {
    const entries = await Promise.all(Object.entries(change.values).map(async ([key, value]) => {
      if (value === null) return [key, value] as const;
      const mapped = await mapCssAssets(`:scope{${key}:${value}}`, inlineAsset);
      let result = value;
      walk(parse(mapped), {
        visit: "Declaration",
        enter(node) {
          if (node.property === key) result = `${generate(node.value)}${node.important ? " !important" : ""}`;
        },
      });
      return [key, result] as const;
    }));
    return { ...change, values: Object.fromEntries(entries) };
  }
  return change;
}

async function inlineSection<T extends { image?: string; composition?: Composition }>(section: T): Promise<T> {
  return {
    ...section,
    ...(section.image === undefined ? {} : { image: await inline(section.image) }),
    ...(section.composition === undefined ? {} : { composition: await inlineComposition(section.composition) }),
  };
}

async function inlineSectionOperation(operation: SectionOperation): Promise<SectionOperation> {
  if ((operation.op === "add" || operation.op === "edit") && operation.patch) return { ...operation, patch: await inlineSection(operation.patch) };
  if (operation.op === "compose") {
    const [html, css] = await Promise.all([
      mapMarkupAssets(operation.html, inlineAsset),
      operation.css === undefined ? undefined : mapCssAssets(operation.css, inlineAsset),
    ]);
    return { ...operation, html, ...(css === undefined ? {} : { css }) };
  }
  if (operation.op === "element") return { ...operation, change: await inlineElementChange(operation.change) };
  return operation;
}

async function inlineLandingPatch(patch: LandingPatch): Promise<LandingPatch> {
  const [sections, regions, sectionVariants] = await Promise.all([
    patch.sections === undefined ? undefined : Promise.all(patch.sections.map(inlineSection)),
    patch.regions === undefined ? undefined : Promise.all(Object.entries(patch.regions).map(async ([id, value]) => [id, value === undefined ? undefined : await inlineComposition(value)] as const)),
    patch.sectionVariants === undefined ? undefined : Promise.all(patch.sectionVariants.map(inlineVariant)),
  ]);
  return {
    ...patch,
    ...(sections === undefined ? {} : { sections }),
    ...(regions === undefined ? {} : { regions: Object.fromEntries(regions) }),
    ...(sectionVariants === undefined ? {} : { sectionVariants }),
  };
}

const landingPatch = z
  .object({
    layout: z.enum(ids(LAYOUTS)).describe(LAYOUTS.map((x) => `${x.id}: ${x.hint}`).join("; ")),
    brand: z.string().max(60),
    mark: z.string().max(4_000_000).describe("Logo: inline <svg> markup (currentColor / var(--accent)), HTTP(S) image URL or image data URL; '' uses the default pixel mark, 'none' removes it"),
    nav: z.array(link).max(4).describe("Pill links top-right"),
    eyebrow: z.string().max(120).describe("Small mono label above the headline"),
    headline: z.string().max(240).describe("Wrap words in *stars* for the accent colour; \n breaks the line. Short and strong: 3 to 9 words"),
    sub: z.string().max(600).describe("One or two sentences under the headline"),
    ctas: z
      .array(link.extend({ kind: z.enum(["primary", "secondary"]) }))
      .max(3)
      .describe("Buttons; one primary is usual"),
    note: z.string().max(120).describe("Status line beside the buttons, with a pulsing dot, e.g. 'Launching Q1'"),
    socials: z.array(z.object({ kind: z.enum(ids(SOCIALS)), href: z.string().max(500) }).strict()).max(8),
    footer: z.string().max(200),
    corners: z.tuple([z.string().max(80), z.string().max(80)]).describe("Two tiny mono corner labels, top-right and bottom-right; '' hides one"),
    sections: z.array(sectionFields.extend({ id: sectionId }).strict()).max(64).describe("Whole section-list replacement. Prefer sections operations by stable ID for ordinary edits; shared fonts/tokens belong only to the page"),
    regions: z.object({
      header: composition.optional(),
      hero: composition.optional(),
      footer: composition.optional(),
      wordmark: composition.optional(),
      corner1: composition.optional(),
      corner2: composition.optional(),
    }).strict().describe("Explicit canonical content for page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2. Empty HTML deliberately clears a region; use targeted operations for normal edits."),
    sectionVariants: z.array(sectionVariant).max(128).describe("Whole reusable library replacement; prefer variants save/remove operations. Updates never propagate into existing instances."),
    fonts: z
      .object({ display: z.string(), body: z.string(), mono: z.string() })
      .partial()
      .strict()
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
        ambient: z.boolean().describe("Opt-in drifting geometric marks (cross, diamond, ring, dash, dot); off by default"),
      })
      .partial().strict(),
    css: z.string().max(40000).describe("Extra CSS after the generated styles. Variables: --fg --muted --accent --accent-fg --ink --radius --display --body --mono --hs"),
    html: z
      .string()
      .max(16_000_000)
      .describe(
        "Replaces generated hero and sections inside .page; keeps background, shade, fonts and tokens but disables inline/section editing. '' returns to generated. Use sections operations for structured long pages; reserve HTML for an explicit custom page",
      ),
    hidden: z.array(z.enum(ids(COMPONENTS))).describe("Parts not shown; their copy is kept, so removing one from the list brings it back"),
    place: z
      .partialRecord(
        z.enum(ids(COMPONENTS)),
        z.object({
          x: z.number().min(-0.2).max(1.2),
          y: z.number().min(-0.2).max(1.2),
          ax: z.number().min(0).max(1),
          ay: z.number().min(0).max(1),
          w: z.number().min(0.05).max(1).optional(),
        }).strict(),
      )
      .describe(
        "Parts pulled out of the layout and pinned (wide screens only; phones stack): x, y in 0..1 of the content box, ax, ay which point of the part sits there (1,0 = its top-right), w its width as a share. {} unpins all",
      ),
    title: z.string().max(120),
    description: z.string().max(300),
  })
  .partial().strict();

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


function landingSummary(r: LandingResult): string {
  const l = r.landing;
  return [
    `Landing page: ${l.layout} layout over the ${r.background.pattern} background (${r.background.width}×${r.background.height}).`,
    `Headline: ${JSON.stringify(l.headline)} · fonts ${l.fonts.display} / ${l.fonts.body} / ${l.fonts.mono} · accent ${l.tokens.accent} · buttons ${l.tokens.buttonStyle} · shade ${l.tokens.shade} ${l.tokens.shadeStrength}`,
    ...l.sections.map((s, i) => `Section ${i}: ${s.id} · ${s.layout}${s.composition !== undefined ? " · custom composition" : ""}${s.variant ? ` · variant ${s.variant}` : ""} · ${JSON.stringify(s.headline)}`),
    `Editable roots: page:header, page:hero, page:footer, page:wordmark, page:corner1, page:corner2${l.sections.length ? `, ${l.sections.map((s) => s.id).join(", ")}` : ""}. Use get_landing section:<id> for canonical HTML/CSS/revision and node IDs.`,
    `Reusable variants: ${l.sectionVariants.length ? l.sectionVariants.map((v) => `${v.id} (${v.html === undefined ? "CSS layout" : "HTML/CSS component"})`).join(", ") : "none"}.`,
    l.html.trim() ? "Legacy whole-page custom HTML is on; root authoring applies to generated page mode." : "",
    `HTML ${(r.html.length / 1024).toFixed(0)} KB. Look at it with render_landing.`,
  ]
    .filter(Boolean)
    .join("\n");
}

server.registerTool(
  "get_landing",
  {
    title: "Get landing page",
    description: "The landing page recipe: copy, layouts, inherited fonts/tokens and reusable variants. With section, return only that root's canonical HTML/CSS/revision with data-node-id identities for targeted element edits, without the full page/background shader. Virtual roots: page:header, page:hero, page:footer, page:wordmark, page:corner1, page:corner2.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      include_html: z.boolean().optional().describe("Also return the full built HTML when section is omitted"),
      section: rootId.optional().describe("Ordinary section ID or page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2; response is {section:{id,html,css,revision,generated}}"),
    },
  },
  async ({ include_html, section }) => {
    if (section !== undefined) return json(await ask<LandingRootResult>({ type: "get_landing", section }));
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
      "Design a landing page over the current background (shape that with set_design first; ASCII is cellStyle:'ascii').",
      "Page patch/preset/randomize explicitly change the hero or shared look. Fonts and tokens remain page-wide; root HTML/CSS inherit them unless explicitly styled locally.",
      "For local changes use sections by stable ID: add/edit/duplicate/remove/move, compose for arbitrary HTML/CSS, element for text/HTML/attributes/style/remove/insert on a discovered node, apply-variant or insert-variant. Virtual roots page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2 support composition/element/variant operations. node:'root' addresses wrapper children; removing it clears content.",
      "Read get_landing section:<id> to discover current node identities before editing. Composition presence, even empty HTML, is canonical; generated-field edits cannot silently override it. Multiple images and rich semantic HTML are supported. Custom scripts/events/unsafe URLs are removed, CSS stays inside the targeted root, and local file assets are embedded.",
      "variants save/remove update the named reusable library after page patch and before section operations. CSS-only layout application preserves HTML; HTML layouts preserve matching data-content-key slots and fail rather than discard meaningful copy/media. insert-variant adds a component; library updates do not propagate to instances.",
      "Omitted add.after appends; move.to is the final zero-based index. All changes commit atomically after assets resolve; unknown root/node/variant IDs fail without a partial commit. A local operation cannot change page tokens/fonts or other roots.",
      "Preserve accepted copy and design decisions outside the request. Use real content, not invented customer proof.",
      "Check the full page and relevant sections with render_landing at desktop and mobile.",
    ].join(" "),
    inputSchema: {
      patch: landingPatch.optional(),
      sections: z.array(sectionOperation).max(128).optional().describe("Scoped root/flat section operations after page patch and variant changes. Ordinary edits preserve other roots, fonts and page tokens."),
      variants: z.array(variantOperation).max(128).optional().describe("Reusable library save/remove operations, after page patch and before sections, in the same atomic commit."),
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
        .describe("A new random composition from this seed: layout, which parts show and where, type, buttons, effects, a curated art recipe. Keeps the copy; patch applies after"),
      tokens_from_palette: z.boolean().optional().describe("Derive colour tokens from the background palette, before patch"),
      note,
    },
  },
  async ({ patch, sections, variants, reset, preset, randomize, tokens_from_palette, note: why }) => {
    const [p, operations, library] = await Promise.all([
      patch === undefined ? undefined : inlineLandingPatch(patch),
      sections === undefined ? undefined : Promise.all(sections.map(inlineSectionOperation)),
      variants === undefined ? undefined : Promise.all(variants.map(async (operation): Promise<VariantOperation> => operation.op === "save" ? { ...operation, variant: await inlineVariant(operation.variant) } : operation)),
    ]);
    const r = await ask<LandingResult>({ type: "set_landing", patch: p, sections: operations, variants: library, reset, preset, randomize, tokensFromPalette: tokens_from_palette }, undefined, why);
    return { content: [{ type: "text", text: landingSummary(r) }] };
  },
);

server.registerTool(
  "render_landing",
  {
    title: "Render landing page",
    description: "Screenshot the rendered landing page at desktop, laptop and/or mobile. Multi-section pages default to full-page capture; use section for a close-up by stable ID, or full_page:false for the opening viewport. Needs Chrome/Chromium. save_to writes PNGs.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      devices: z
        .array(z.enum(["desktop", "laptop", "mobile"]))
        .min(1)
        .max(3)
        .optional()
        .describe("Default: desktop and mobile"),
      full_page: z.boolean().optional().describe("Capture the full document without changing viewport layout; defaults on when sections exist"),
      section: rootId.optional().describe("Capture one section or page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2, instead of the full document"),
      save_to: z.string().optional().describe(`Directory or file prefix for the PNGs; relative paths land in ${OUT_DIR}`),
    },
  },
  async ({ devices = ["desktop", "mobile"], full_page, section, save_to }) => {
    const r = await ask<LandingResult>({ type: "export_landing" });
    const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [];
    for (const d of devices) {
      const [w, h] = LANDING_DEVICES[d];
      const png = await screenshot(r.html, w, h, 1, { fullPage: !section && (full_page ?? r.landing.sections.length > 0), section });
      content.push({ type: "text", text: `${d} ${w}×${h} viewport${section ? ` · section ${section}` : (full_page ?? r.landing.sections.length > 0) ? " · full page" : ""}` });
      content.push({ type: "image", data: png.toString("base64"), mimeType: "image/png" });
      if (save_to) {
        const path = outPath(`${save_to.replace(/\.png$/i, "")}${section ? `-${section}` : ""}-${d}.png`, "");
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
      .describe("Per kind: points (title, value = a figure, body), metric/chart (value, title = label, body), market tiers (value, title, body = the math), team (title = name, value = role, body = proof, image = photo), logos (title, image), product callouts (title, body), process steps (title, body), ask use of funds (title, value = '55%', body)"),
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
    image: imageRef.describe("Product screenshot or photo slide image"),
    imageCrop: crop,
    notes: z.string().max(2000).describe("Speaker notes: shown with N while presenting, never printed"),
    skip: z.boolean().describe("Keep in the deck but leave out of the presentation and PDF"),
    extras: z.array(extra).max(40).describe("Free elements over the layout; replaces the slide's list (use place/unplace in set_deck to add or remove one)"),
  })
  .partial();

const deckPatch = z
  .object({
    company: z.string().max(60),
    mark: z.string().max(4_000_000).describe("Logo: inline <svg> (currentColor / var(--accent)), HTTP(S) image URL or image data URL; '' uses the pixel mark, 'none' removes it"),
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
    description: "Step back through the app's own history, as ⌘Z does: design (avatar/background recipes), landing page (including section edits), or deck. Human and agent edits share history.",
    inputSchema: { target: z.enum(["design", "landing", "deck"]), steps: z.number().int().min(1).max(50).optional(), note },
  },
  async ({ target, steps, note: why }) => {
    const r = await ask<Result>({ type: "undo", target, steps }, 120_000, why);
    return { content: [{ type: "text", text: "deck" in r ? deckSummary(r) : "landing" in r ? landingSummary(r) : summary(r as DesignResult) }] };
  },
);

server.registerTool(
  "present_deck",
  {
    title: "Present deck",
    description: "Open the deck fullscreen in a new browser tab, from a slide.",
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
      format: z.enum(["html", "pdf", "dithered"]).default("pdf").describe("dithered: a deck file (deck, design, all media), to open in the app or another browser"),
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
