import type { ColorMapId, Design, FitId, FormatId, Mode, Params } from "./params.ts";
import type { Placement } from "./embed.ts";
import type { Landing, LandingPatch, SectionOperation, VariantOperation } from "./landing.ts";
import type { Deck, DeckPatch, ExtraPatch, SlideKind, SlidePatch } from "./deck.ts";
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
      /** Start from a curated art preset (see PRESETS); `params` then patch it. */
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
  | {
      type: "set_logo";
      mode?: Mode;
      /** Base64 file contents. */
      data: string;
      mime: string;
      name: string;
      /** Logo settings to apply with it (logoSize, logoTone…). */
      patch?: Partial<Params>;
    }
  | { type: "export_html"; mode?: Mode; placement?: Placement; page?: boolean }
  /** Step back through the app's own history, as ⌘Z does. */
  | { type: "undo"; target: "design" | "landing" | "deck"; steps?: number }
  /** Open the deck's presentation page in a new tab, from a slide. */
  | { type: "present"; slide?: number }
  /** Take the dropped image or the logo away. */
  | { type: "clear_media"; what: "image" | "logo" }
  /** A flat section ID or page:header/page:hero/page:footer/page:wordmark/page:corner1/page:corner2. */
  | { type: "get_landing"; section?: string }
  | {
      type: "set_landing";
      patch?: LandingPatch;
      /** Start from the defaults instead of the current page. */
      reset?: boolean;
      /** A landing preset (see LANDING_PRESETS): sets the background and the look, keeps the copy; `patch` applies after. */
      preset?: string;
      /** A new random composition (layout, parts, positions, type, background) over the copy, from this seed. */
      randomize?: number;
      /** Take text, accent and shade colours from the background palette, before `patch`. */
      tokensFromPalette?: boolean;
      /** Reusable library operations after page changes, before section operations. */
      variants?: VariantOperation[];
      /** Scoped root/flat section operations by stable ID, after library changes. */
      sections?: SectionOperation[];
    }
  | { type: "export_landing" }
  | { type: "get_deck" }
  | {
      type: "set_deck";
      /** Start from the defaults instead of the current deck. */
      reset?: boolean;
      /** A deck template (see DECK_TEMPLATES): replaces the slides with its outline, keeps the company and the theme. */
      template?: string;
      /** A deck theme (see DECK_THEMES): sets the background, type and colours, keeps the slides. */
      theme?: string;
      /** A new random look (type, colours, art placement, a background) over the same slides, from this seed. */
      randomize?: number;
      /** Take text, accent and ink colours from the background palette. */
      tokensFromPalette?: boolean;
      /** Deck-level changes; `slides` here replaces the whole list. */
      patch?: DeckPatch;
      /** Slides to drop, by index, before `add` and `edit`. */
      remove?: number[];
      /** Slides to insert: `at` is the index it lands on (default: the end); starter copy unless `patch` says otherwise. */
      add?: { kind: SlideKind; at?: number; patch?: SlidePatch }[];
      /** Patches to slides by index, after `remove` and `add`. */
      edit?: { index: number; patch: SlidePatch }[];
      /** Free elements to add, or with a known id to change in place, after `edit`. */
      place?: { slide: number; extra: ExtraPatch }[];
      /** Free elements to remove. */
      unplace?: { slide: number; id: string }[];
      /** Copy slides, by index; each copy lands right after its original. After `edit`. */
      duplicate?: number[];
      /** The whole new order, as old indexes: [2, 0, 1, …]. Applied last but `select`. */
      order?: number[];
      /** Find and replace across all of the deck's text: company, round, every slide's copy, table, notes and text boxes. */
      replace?: { find: string; with: string }[];
      /** Move one slide. */
      move?: { from: number; to: number };
      /** Which slide the app shows. */
      select?: number;
    }
  | {
      type: "export_deck";
      /** Also build each slide alone with still art, for screenshots. */
      slides?: boolean;
    }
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
/** The page recipe and the full HTML it builds, background included. */
export type LandingResult = { landing: Landing; html: string; background: { pattern: string; width: number; height: number } };
/** One canonical editable root, without the full page or background shader. */
export type LandingRootResult = { section: { id: string; html: string; css: string; revision: string; generated: boolean } };
/** The deck recipe and the presenting HTML; `slides` are single-slide pages with still art, when asked for. */
export type DeckResult = { deck: Deck; html: string; slides?: string[]; background: { pattern: string } };
export type Result = DesignResult | FileResult | HtmlResult | LandingResult | LandingRootResult | DeckResult;

/** `note` is the agent's own one-line account of why, shown beside the step in the app. */
export type Envelope = { id: number; request: Request; note?: string };
/** Server-side news for the activity feed: work the tab never sees, like saving a file. */
export type Notice = { notice: string; level: "ok" | "error" };
export type Reply = { id: number; ok: true; result: Result } | { id: number; ok: false; error: string };
export type Hello = { hello: "dither"; url: string };
