import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import * as Schema from "effect/Schema";
import { decodeInput, JsonObject } from "../core/decode.ts";
import { PlacementSchema } from "../core/embed.ts";
import { PARAM_BOUNDS, ParamKeySchema } from "../core/params.ts";
import {
  type FileResult,
  MediaKindSchema,
  VIDEO_DEFAULTS,
  VideoFormatSchema,
} from "../core/protocol.ts";
import { DEFAULT_AVATAR_EXPORT_SIZE } from "../core/studio-state.ts";
import type { DitheredBackend } from "../server/backend.ts";
import { saveFile } from "../server/files.ts";
import {
  designSummary,
  formatInputSchema,
  modeSchema,
  noteSchema,
  numberIn,
  paramsSchema,
  resolveOutPath,
  sizeSchema,
} from "./schemas.ts";

type McpTool = {
  readonly definition: Tool;
  readonly call: (args: unknown) => Promise<CallToolResult>;
};

function defineTool<S extends Schema.ConstraintDecoder<unknown>>(
  meta: Omit<Tool, "inputSchema">,
  input: S,
  run: (args: S["Type"]) => Promise<string | CallToolResult["content"]>,
): McpTool {
  const { schema } = Schema.toJsonSchemaDocument(input);

  return {
    definition: { ...meta, inputSchema: { properties: {}, ...schema, type: "object" } },
    call: async (args) => {
      const output = await run(decodeInput(input, args));
      return {
        content: typeof output === "string" ? [{ type: "text", text: output }] : output,
      };
    },
  };
}

const sourcePath = (description: string) =>
  Schema.String.check(Schema.isMinLength(1)).annotate({ description });

const optionalPath = (description: string) =>
  Schema.optionalKey(Schema.String.annotate({ description }));

const optionalFlag = (description: string) =>
  Schema.optionalKey(Schema.Boolean.annotate({ description }));

export function createDesignTools(
  backend: DitheredBackend,
  outDir: string,
  confineToOutDir: boolean,
): readonly McpTool[] {
  const outPath = (path: string | undefined, fallback = "") =>
    resolveOutPath(path, fallback, outDir, { confineToOutDir });

  return [
    defineTool(
      {
        name: "describe_options",
        title: "Describe options",
        description:
          "Discover patterns, dithers, palettes, and formats, with component/export guidance and parameter descriptions.",
        annotations: { readOnlyHint: true },
      },
      JsonObject,
      async () => JSON.stringify(await backend.describeOptions(), null, 2),
    ),
    defineTool(
      {
        name: "get_design",
        title: "Get design",
        description:
          "The current studio design: active mode, both recipes, background format, and a share URL.",
        annotations: { readOnlyHint: true },
      },
      JsonObject,
      async () => {
        const result = await backend.getDesign();
        return `${designSummary(result)}\n\n${JSON.stringify(result.design, null, 2)}`;
      },
    ),
    defineTool(
      {
        name: "set_design",
        title: "Set design",
        description:
          "Update the art recipe. Switches mode if given and patches its recipe with params, starting from the mode defaults when requested.",
      },
      Schema.Struct({
        mode: modeSchema,
        params: Schema.optionalKey(paramsSchema),
        reset: optionalFlag("Start from the mode defaults instead of the current recipe"),
        format: formatInputSchema,
        note: noteSchema,
      }),
      async (args) => designSummary(await backend.setDesign(args)),
    ),
    defineTool(
      {
        name: "randomize",
        title: "Randomize",
        description:
          "Roll a fresh recipe for a mode, optionally keeping selected parameters such as palette.",
      },
      Schema.Struct({
        mode: modeSchema,
        seed: Schema.optionalKey(
          numberIn({ min: 0, max: Number.MAX_SAFE_INTEGER, int: true }).annotate({
            description: "Same seed, same result",
          }),
        ),
        keep: Schema.optionalKey(Schema.Array(ParamKeySchema)),
        note: noteSchema,
      }),
      async (args) => designSummary(await backend.randomize(args)),
    ),
    defineTool(
      {
        name: "load_image",
        title: "Load image",
        description:
          "Dither an image from a local file or explicit HTTP(S) URL (40 MB maximum) into the design. The active pattern stays: the image is blended into it, starting at image_mix 0.65. image_mix 1 with image_blend mix shows the image alone.",
      },
      Schema.Struct({
        path: sourcePath("Local image file path or explicit HTTP(S) image URL"),
        mode: modeSchema,
        extract_palette: Schema.optionalKey(
          numberIn({ min: 2, max: 8, int: true }).annotate({
            description: "Replace the palette with this many dominant colours from the image",
          }),
        ),
        color_map: paramsSchema.fields.colorMap,
        fit: paramsSchema.fields.fit,
        image_mix: paramsSchema.fields.imageMix,
        image_blend: paramsSchema.fields.imageBlend,
        note: noteSchema,
      }),
      async ({ extract_palette, color_map, image_mix, image_blend, ...input }) => {
        const result = await backend.loadImage({
          ...input,
          ...(extract_palette !== undefined ? { extractPalette: extract_palette } : {}),
          ...(color_map !== undefined ? { colorMap: color_map } : {}),
          ...(image_mix !== undefined ? { imageMix: image_mix } : {}),
          ...(image_blend !== undefined ? { imageBlend: image_blend } : {}),
        });
        return `Loaded ${result.name}.\n${designSummary(result)}\n(The image itself is not in the link.)`;
      },
    ),
    defineTool(
      {
        name: "load_logo",
        title: "Load logo",
        description:
          "Overlay a supplied logo from a local file or explicit HTTP(S) URL (20 MB maximum), dithered in the same cells and palette. Tune it afterwards with set_design (logoSize, logoTone, logoMix, logoHalo, logoX, logoY).",
      },
      Schema.Struct({
        path: sourcePath("Local logo file path or explicit HTTP(S) image URL"),
        mode: modeSchema,
        size: Schema.optionalKey(
          numberIn(PARAM_BOUNDS.logoSize).annotate({
            description: "Logo longer side as a share of the frame short side",
          }),
        ),
        tone: Schema.optionalKey(
          numberIn(PARAM_BOUNDS.logoTone).annotate({
            description: "0 darkest palette colour, 1 lightest",
          }),
        ),
        note: noteSchema,
      }),
      async (args) => {
        const result = await backend.loadLogo(args);
        return `Logo ${result.name} in.\n${designSummary(result)}\n(The logo itself is not in the link.)`;
      },
    ),
    defineTool(
      {
        name: "clear_media",
        title: "Remove image or logo",
        description: "Remove the loaded image or logo from the studio state.",
      },
      Schema.Struct({ what: MediaKindSchema, note: noteSchema }),
      async ({ what, note }) =>
        `The ${what} is gone.\n${designSummary(await backend.clearMedia(what, note))}`,
    ),
    defineTool(
      {
        name: "render_image",
        title: "Render image",
        description:
          "Render the current design as PNG headlessly. Set save_to to write the full-size file; include_image returns a preview.",
      },
      Schema.Struct({
        mode: modeSchema,
        ...sizeSchema,
        save_to: optionalPath(`File path; relative paths land in ${outDir}`),
        include_image: optionalFlag("Return the image in the result. Default true"),
      }),
      async ({ save_to, include_image = true, ...input }) => {
        const content: CallToolResult["content"] = [];
        let savedFile: FileResult | undefined;

        if (save_to) {
          const target = outPath(save_to);
          savedFile = await backend.renderImage(input);
          await saveFile(target, Buffer.from(savedFile.data, "base64"));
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
            const { design } = await backend.getDesign();
            const isBackground = (input.mode ?? design.mode) === "background";
            const fullW =
              input.width ?? (isBackground ? design.format.width : DEFAULT_AVATAR_EXPORT_SIZE);
            const fullH = input.height ?? (isBackground ? design.format.height : fullW);
            const scale = Math.min(1, 768 / Math.max(fullW, fullH));
            const preview = await backend.renderImage({
              ...input,
              width: Math.max(8, Math.round(fullW * scale)),
              height: Math.max(8, Math.round(fullH * scale)),
            });
            content.push({ type: "image", data: preview.data, mimeType: "image/png" });
          }
        }

        return content.length > 0 ? content : "Nothing to do: pass save_to or include_image.";
      },
    ),
    defineTool(
      {
        name: "render_video",
        title: "Render video",
        description:
          "Encode the current design as a looping MP4 or WebM video in a connected browser tab and save it.",
      },
      Schema.Struct({
        mode: modeSchema,
        ...sizeSchema,
        save_to: optionalPath(
          `File path; relative paths land in ${outDir}. Defaults to a generated name`,
        ),
        format: Schema.optionalKey(VideoFormatSchema.annotate({ default: VIDEO_DEFAULTS.format })),
        seconds: Schema.optionalKey(
          numberIn({ min: 1, max: 60 }).annotate({ default: VIDEO_DEFAULTS.seconds }),
        ),
        fps: Schema.optionalKey(
          numberIn({ min: 12, max: 60, int: true }).annotate({ default: VIDEO_DEFAULTS.fps }),
        ),
        cycles: Schema.optionalKey(
          numberIn({ min: 1, max: 16, int: true }).annotate({
            default: VIDEO_DEFAULTS.cycles,
            description: "Full animation loops in the clip",
          }),
        ),
      }),
      async ({ save_to, ...args }) => {
        const input = { ...VIDEO_DEFAULTS, ...args };
        const target = outPath(save_to, `dither-${Date.now()}.${input.format}`);
        const file = await backend.renderVideo(input);
        await saveFile(target, Buffer.from(file.data, "base64"));
        const format = input.format.toUpperCase();
        const size = `${(file.bytes / 1024 / 1024).toFixed(1)} MB`;
        backend.notify(`Saved ${format} (${size}) to ${target}`);
        return `Saved ${file.width}x${file.height} ${format}, ${input.seconds}s at ${input.fps}fps (${size}) to ${target}`;
      },
    ),
    defineTool(
      {
        name: "export_html",
        title: "Export HTML",
        description:
          "Export the current art as a live, self-contained HTML snippet (<canvas> + inline <script>, zero dependencies). With page:true, wraps it in a complete demo document.",
        annotations: { readOnlyHint: true },
      },
      Schema.Struct({
        mode: modeSchema,
        placement: Schema.optionalKey(
          PlacementSchema.annotate({
            description:
              "page, fill, or inline. Defaults: page for backgrounds, inline for avatars",
          }),
        ),
        page: optionalFlag("Wrap the snippet in a full demo HTML document"),
        save_to: optionalPath(
          `Write to this file instead of returning HTML; relative paths land in ${outDir}`,
        ),
      }),
      async ({ save_to, ...input }) => {
        const { html, placement } = await backend.exportHtml(input);
        if (!save_to) {
          return html;
        }

        const target = outPath(save_to);
        await saveFile(target, html);
        backend.notify(`Saved ${placement} embed to ${target}`);
        return `Saved ${placement} embed (${(html.length / 1024).toFixed(1)} KB) to ${target}`;
      },
    ),
    defineTool(
      {
        name: "undo",
        title: "Undo",
        description:
          "Step back through shared studio history for the avatar and background recipes.",
      },
      Schema.Struct({
        steps: Schema.optionalKey(numberIn({ min: 1, max: 50, int: true })),
        note: noteSchema,
      }),
      async (args) => designSummary(await backend.undo(args)),
    ),
  ];
}
