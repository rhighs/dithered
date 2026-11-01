import type { ColorMapId, Design, FitId, FormatId, Mode, Params } from "./params.ts";
import type { Placement } from "./embed.ts";
import type { VideoFormat } from "./export.ts";

/* The bridge between the MCP server and an open app tab.

   The MCP server listens on a local WebSocket; the app dials it and answers
   requests. Rendering needs WebGL and WebCodecs, which only the browser has,
   so the server never draws: it forwards a request, the tab paints and
   encodes, and the bytes travel back as base64. Shared by both sides, so this
   file must stay free of DOM and Node imports. */

export const BRIDGE_PORT = 5200;

export type Request =
  | { type: "get_design" }
  | {
      type: "set_design";
      mode?: Mode;
      params?: Partial<Params>;
      /** Start from the tab's defaults instead of patching the current recipe. */
      reset?: boolean;
      /** Start from a background preset (see PRESETS); `params` then patch it. */
      preset?: string;
      format?: { id: FormatId; width?: number; height?: number };
    }
  | { type: "randomize"; mode?: Mode; seed?: number; keep?: (keyof Params)[] }
  | {
      type: "set_image";
      mode?: Mode;
      /** Base64 file contents. */
      data: string;
      mime: string;
      name: string;
      /** Replace the palette with this many colours taken from the image. */
      extractPalette?: number;
      fit?: FitId;
      colorMap?: ColorMapId;
    }
  | { type: "export_html"; mode?: Mode; placement?: Placement; page?: boolean }
  | { type: "render_image"; mode?: Mode; width?: number; height?: number }
  | {
      type: "render_video";
      mode?: Mode;
      width?: number;
      height?: number;
      format: VideoFormat;
      seconds: number;
      fps: number;
      cycles: number;
    };

export type DesignResult = { design: Design; url: string };
export type FileResult = { mime: string; data: string; width: number; height: number; bytes: number };
export type HtmlResult = { html: string; placement: Placement; width: number; height: number };
export type Result = DesignResult | FileResult | HtmlResult;

export type Envelope = { id: number; request: Request };
export type Reply = { id: number; ok: true; result: Result } | { id: number; ok: false; error: string };
export type Hello = { hello: "dither"; url: string };
