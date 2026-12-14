import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { LANDING_PRESETS } from "../core/landing/index.ts";
import type { DitheredBackend } from "../server/backend.ts";
import {
  jsonToolResult,
  landingSummary,
  noteSchema,
  omitUndefined,
  resolveOutPath,
} from "./schemas.ts";
import {
  landingPatchSchema,
  rootIdSchema,
  sectionOperationSchema,
  variantOperationSchema,
} from "./schemas-landing.ts";

export function registerLandingTools(
  server: McpServer,
  backend: DitheredBackend,
  outDir: string,
  options: { confineToOutDir?: boolean } = {},
): void {
  const pathOptions = { confineToOutDir: options.confineToOutDir === true };
  server.registerTool(
    "get_landing",
    {
      title: "Get landing page",
      description:
        "The landing page recipe: copy, layouts, inherited fonts/tokens and reusable variants. With section, returns that root's canonical HTML/CSS/revision with data-node-id identities.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        include_html: z
          .boolean()
          .optional()
          .describe("Also return the full built HTML when section is omitted"),
        section: rootIdSchema
          .optional()
          .describe(
            "Ordinary section ID or page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2",
          ),
      },
    },
    async ({ include_html, section }) => {
      if (section !== undefined) {
        return jsonToolResult(await backend.getLanding({ section }));
      }

      const result = await backend.getLanding();
      if ("section" in result) {
        return jsonToolResult(result);
      }

      const text = `${landingSummary(result)}\n\n${JSON.stringify(result.landing, null, 2)}${include_html ? `\n\n${result.html}` : ""}`;
      return { content: [{ type: "text", text }] };
    },
  );

  server.registerTool(
    "set_landing",
    {
      title: "Design landing page",
      description:
        "Design a landing page over the current background. Supports page patches, presets, randomization, reusable variant operations, and atomic section/element operations with local asset inlining.",
      inputSchema: {
        patch: landingPatchSchema.optional(),
        sections: z
          .array(sectionOperationSchema)
          .max(128)
          .optional()
          .describe("Scoped root or section operations applied after page patch and variants."),
        variants: z
          .array(variantOperationSchema)
          .max(128)
          .optional()
          .describe("Reusable library save/remove operations applied before sections."),
        reset: z.boolean().optional().describe("Start from the landing defaults"),
        preset: z
          .enum(LANDING_PRESETS.map((entry) => entry.id) as [string, ...string[]])
          .optional()
          .describe(
            `A whole look that keeps the copy; patch applies after. ${LANDING_PRESETS.map((entry) => `${entry.id}: ${entry.name}`).join(", ")}`,
          ),
        randomize: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Roll a random composition from this seed while keeping copy"),
        tokens_from_palette: z
          .boolean()
          .optional()
          .describe("Derive colour tokens from the background palette before patch"),
        note: noteSchema,
      },
    },
    async ({ patch, sections, variants, reset, preset, randomize, tokens_from_palette, note }) => {
      const result = await backend.setLanding(
        omitUndefined({
          patch,
          sections,
          variants,
          reset,
          preset,
          randomize,
          tokensFromPalette: tokens_from_palette,
          note,
        }),
      );

      return { content: [{ type: "text", text: landingSummary(result) }] };
    },
  );

  server.registerTool(
    "render_landing",
    {
      title: "Render landing page",
      description:
        "Screenshot the rendered landing page at desktop, laptop and/or mobile using headless Chromium.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        devices: z
          .array(z.enum(["desktop", "laptop", "mobile"]))
          .min(1)
          .max(3)
          .optional()
          .describe("Default: desktop and mobile"),
        full_page: z
          .boolean()
          .optional()
          .describe("Capture the full document; defaults on when sections exist"),
        section: rootIdSchema
          .optional()
          .describe("Capture one section or virtual page root instead of the full document"),
        save_to: z
          .string()
          .optional()
          .describe(`Directory or file prefix for PNG files; relative paths land in ${outDir}`),
      },
    },
    async ({ devices = ["desktop", "mobile"], full_page, section, save_to }) => {
      const images = await backend.renderLanding(
        omitUndefined({
          devices,
          fullPage: full_page,
          section,
        }),
      );

      const content: (
        | { type: "text"; text: string }
        | { type: "image"; data: string; mimeType: string }
      )[] = [];

      for (const image of images) {
        const label = image.device ?? `${image.width}x${image.height}`;
        const suffix = image.section
          ? ` | section ${image.section}`
          : image.fullPage
            ? " | full page"
            : "";
        content.push({
          type: "text",
          text: `${label} ${image.width}x${image.height} viewport${suffix}`,
        });
        content.push({ type: "image", data: image.data, mimeType: "image/png" });

        if (save_to) {
          const target = resolveOutPath(
            `${save_to.replace(/\.png$/i, "")}${image.section ? `-${image.section}` : ""}-${label}.png`,
            "",
            outDir,
            pathOptions,
          );
          await mkdir(dirname(target), { recursive: true });
          await writeFile(target, Buffer.from(image.data, "base64"));
          backend.notify(`Saved ${label} screenshot to ${target}`);
        }
      }

      return { content };
    },
  );

  server.registerTool(
    "export_landing",
    {
      title: "Export landing page",
      description:
        "Export the landing page as one self-contained HTML file (background canvas, fonts, styles, content). Without save_to, returns the HTML.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        save_to: z.string().optional().describe(`File path; relative paths land in ${outDir}`),
      },
    },
    async ({ save_to }) => {
      const result = await backend.exportLanding();

      if (!save_to) {
        return { content: [{ type: "text", text: result.html }] };
      }

      const target = resolveOutPath(
        save_to.endsWith(".html") ? save_to : `${save_to}.html`,
        "",
        outDir,
        pathOptions,
      );
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, result.html);
      backend.notify(`Saved landing page to ${target}`);

      return {
        content: [
          {
            type: "text",
            text: `Saved landing page (${(result.html.length / 1024).toFixed(0)} KB) to ${target}`,
          },
        ],
      };
    },
  );
}
