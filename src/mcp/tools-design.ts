import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PLACEMENTS } from "../core/embed.ts";
import { COLOR_MAPS, FITS, type Params } from "../core/params.ts";
import { PRESETS } from "../core/presets.ts";
import type { DitheredBackend } from "../server/backend.ts";
import {
  designSummary,
  formatInputSchema,
  ids,
  jsonToolResult,
  landingSummary,
  modeSchema,
  noteSchema,
  omitUndefined,
  paramsSchema,
  resolveOutPath,
  saveBase64File,
  sizeSchema,
} from "./schemas.ts";

export function registerDesignTools(
  server: McpServer,
  backend: DitheredBackend,
  outDir: string,
  options: { confineToOutDir?: boolean } = {},
): void {
  const pathOptions = { confineToOutDir: options.confineToOutDir === true };
  server.registerTool(
    "describe_options",
    {
      title: "Describe options",
      description:
        "Discover art recipes, patterns, dithers, formats, fonts and hero/section layouts, with component/export guidance and parameter descriptions.",
      annotations: { readOnlyHint: true },
    },
    async () => jsonToolResult(await backend.describeOptions()),
  );

  server.registerTool(
    "get_design",
    {
      title: "Get design",
      description:
        "The current studio design: active mode, both recipes, background format, and a share URL.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const result = await backend.getDesign();
      return {
        content: [
          {
            type: "text",
            text: `${designSummary(result)}\n\n${JSON.stringify(result.design, null, 2)}`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "set_design",
    {
      title: "Set design",
      description:
        "Update the art recipe. Switches mode if given and patches its recipe with params, starting from a curated preset or defaults when requested.",
      inputSchema: {
        mode: modeSchema,
        params: paramsSchema.optional(),
        reset: z
          .boolean()
          .optional()
          .describe("Start from the mode defaults instead of the current recipe"),
        preset: z
          .enum(PRESETS.map((entry) => entry.id) as [string, ...string[]])
          .optional()
          .describe("Start from a curated art recipe"),
        format: formatInputSchema,
        note: noteSchema,
      },
    },
    async (args) => {
      const result = await backend.setDesign(omitUndefined(args));
      return { content: [{ type: "text", text: designSummary(result) }] };
    },
  );

  server.registerTool(
    "randomize",
    {
      title: "Randomize",
      description:
        "Roll a fresh recipe for a mode, optionally keeping selected parameters such as palette.",
      inputSchema: {
        mode: modeSchema,
        seed: z.number().int().min(0).optional().describe("Same seed, same result"),
        keep: z
          .array(z.enum(Object.keys(paramsSchema.shape) as [keyof Params, ...(keyof Params)[]]))
          .optional(),
        note: noteSchema,
      },
    },
    async (args) => {
      const result = await backend.randomize(omitUndefined(args));
      return { content: [{ type: "text", text: designSummary(result) }] };
    },
  );

  server.registerTool(
    "load_image",
    {
      title: "Load image",
      description:
        "Dither an image from a local file or explicit HTTP(S) URL (40 MB maximum) as the source of the image pattern.",
      inputSchema: {
        path: z.string().min(1).describe("Local image file path or explicit HTTP(S) image URL"),
        mode: modeSchema,
        extract_palette: z
          .number()
          .int()
          .min(2)
          .max(8)
          .optional()
          .describe("Replace the palette with this many dominant colours from the image"),
        color_map: z.enum(ids(COLOR_MAPS)).optional(),
        fit: z.enum(ids(FITS)).optional(),
        note: noteSchema,
      },
    },
    async ({ path, mode, extract_palette, color_map, fit, note }) => {
      const result = await backend.loadImage(
        omitUndefined({
          path,
          mode,
          extractPalette: extract_palette,
          colorMap: color_map,
          fit,
          note,
        }),
      );

      return {
        content: [
          {
            type: "text",
            text: `Loaded ${result.name}.\n${designSummary(result)}\n(The image itself is not in the link.)`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "load_logo",
    {
      title: "Load logo",
      description:
        "Overlay a supplied logo from a local file or explicit HTTP(S) URL (20 MB maximum), dithered in the same cells and palette.",
      inputSchema: {
        path: z.string().min(1).describe("Local logo file path or explicit HTTP(S) image URL"),
        mode: modeSchema,
        size: z
          .number()
          .min(0.05)
          .max(2)
          .optional()
          .describe("Logo longer side as a share of the frame short side"),
        tone: z.number().min(0).max(1).optional().describe("0 darkest palette colour, 1 lightest"),
        note: noteSchema,
      },
    },
    async ({ path, mode, size, tone, note }) => {
      const result = await backend.loadLogo(omitUndefined({ path, mode, size, tone, note }));
      return {
        content: [
          {
            type: "text",
            text: `Logo ${result.name} in.\n${designSummary(result)}\n(The logo itself is not in the link.)`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "clear_media",
    {
      title: "Remove image or logo",
      description: "Remove the loaded image or logo from the studio state.",
      inputSchema: { what: z.enum(["image", "logo"]), note: noteSchema },
    },
    async ({ what, note }) => {
      const result = await backend.clearMedia(what, note);
      return {
        content: [{ type: "text", text: `The ${what} is gone.\n${designSummary(result)}` }],
      };
    },
  );

  server.registerTool(
    "render_image",
    {
      title: "Render image",
      description:
        "Render the current design as PNG headlessly. Set save_to to write the full-size file; include_image returns a preview.",
      inputSchema: {
        mode: modeSchema,
        ...sizeSchema,
        save_to: z.string().optional().describe(`File path; relative paths land in ${outDir}`),
        include_image: z
          .boolean()
          .optional()
          .describe("Return the image in the result. Default true"),
      },
    },
    async ({ mode, width, height, save_to, include_image = true }) => {
      const content: (
        | { type: "text"; text: string }
        | { type: "image"; data: string; mimeType: string }
      )[] = [];
      let savedFile: Awaited<ReturnType<DitheredBackend["renderImage"]>> | undefined;

      if (save_to) {
        const target = resolveOutPath(save_to, "", outDir, pathOptions);
        savedFile = await backend.renderImage(omitUndefined({ mode, width, height }));
        await saveBase64File(target, savedFile);
        backend.notify(`Saved ${savedFile.width}x${savedFile.height} PNG to ${target}`);
        content.push({
          type: "text",
          text: `Saved ${savedFile.width}x${savedFile.height} PNG (${(savedFile.bytes / 1024).toFixed(0)} KB) to ${target}`,
        });
      }

      if (include_image) {
        if (savedFile && Math.max(savedFile.width, savedFile.height) <= 768) {
          content.push({ type: "image", data: savedFile.data, mimeType: "image/png" });
        } else {
          const currentDesign = (await backend.getDesign()).design;
          const targetMode = mode ?? currentDesign.mode;
          const fullW =
            targetMode === "background" ? (width ?? currentDesign.format.width) : (width ?? 512);
          const fullH =
            targetMode === "background"
              ? (height ?? currentDesign.format.height)
              : (height ?? width ?? 512);
          const scale = Math.min(1, 768 / Math.max(fullW, fullH));
          const preview = await backend.renderImage(
            omitUndefined({
              mode,
              width: Math.max(8, Math.round(fullW * scale)),
              height: Math.max(8, Math.round(fullH * scale)),
            }),
          );
          content.push({ type: "image", data: preview.data, mimeType: "image/png" });
        }
      }

      if (content.length === 0) {
        content.push({ type: "text", text: "Nothing to do: pass save_to or include_image." });
      }

      return { content };
    },
  );

  server.registerTool(
    "render_video",
    {
      title: "Render video",
      description:
        "Encode the current design as a looping MP4 or WebM video in a connected browser tab and save it.",
      inputSchema: {
        mode: modeSchema,
        ...sizeSchema,
        save_to: z
          .string()
          .optional()
          .describe(`File path; relative paths land in ${outDir}. Defaults to a generated name`),
        format: z.enum(["mp4", "webm"]).default("mp4"),
        seconds: z.number().min(1).max(60).default(6),
        fps: z.number().int().min(12).max(60).default(30),
        cycles: z
          .number()
          .int()
          .min(1)
          .max(16)
          .default(1)
          .describe("Full animation loops in the clip"),
      },
    },
    async ({ mode, width, height, save_to, format, seconds, fps, cycles }) => {
      const target = resolveOutPath(save_to, `dither-${Date.now()}.${format}`, outDir, pathOptions);
      const file = await backend.renderVideo(
        omitUndefined({ mode, width, height, format, seconds, fps, cycles }),
      );
      await saveBase64File(target, file);
      backend.notify(
        `Saved ${format.toUpperCase()} (${(file.bytes / 1024 / 1024).toFixed(1)} MB) to ${target}`,
      );

      return {
        content: [
          {
            type: "text",
            text: `Saved ${file.width}x${file.height} ${format.toUpperCase()}, ${seconds}s at ${fps}fps (${(file.bytes / 1024 / 1024).toFixed(1)} MB) to ${target}`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "export_html",
    {
      title: "Export HTML",
      description:
        "Export the current art as a live, self-contained HTML snippet (<canvas> + inline <script>, zero dependencies). With page:true, wraps it in a complete demo document.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        mode: modeSchema,
        placement: z
          .enum(ids(PLACEMENTS))
          .optional()
          .describe("page, fill, or inline. Defaults: page for backgrounds, inline for avatars"),
        page: z.boolean().optional().describe("Wrap the snippet in a full demo HTML document"),
        save_to: z
          .string()
          .optional()
          .describe(
            `Write to this file instead of returning HTML; relative paths land in ${outDir}`,
          ),
      },
    },
    async ({ mode, placement, page, save_to }) => {
      const result = await backend.exportHtml(omitUndefined({ mode, placement, page }));

      if (save_to) {
        const target = resolveOutPath(save_to, "", outDir, pathOptions);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, result.html);
        backend.notify(`Saved ${result.placement} embed to ${target}`);
        return {
          content: [
            {
              type: "text",
              text: `Saved ${result.placement} embed (${(result.html.length / 1024).toFixed(1)} KB) to ${target}`,
            },
          ],
        };
      }

      return { content: [{ type: "text", text: result.html }] };
    },
  );

  server.registerTool(
    "undo",
    {
      title: "Undo",
      description:
        "Step back through shared studio history for design (avatar/background recipes) or landing page.",
      inputSchema: {
        target: z.enum(["design", "landing"]),
        steps: z.number().int().min(1).max(50).optional(),
        note: noteSchema,
      },
    },
    async ({ target, steps, note }) => {
      const result = await backend.undo(omitUndefined({ target, steps, note }));
      return {
        content: [
          {
            type: "text",
            text: "landing" in result ? landingSummary(result) : designSummary(result),
          },
        ],
      };
    },
  );
}
