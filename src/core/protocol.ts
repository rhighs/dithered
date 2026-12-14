import type { Placement } from "./embed.ts";
import type { Landing, LandingPatch, SectionOperation, VariantOperation } from "./landing/index.ts";
import type { ColorMapId, Design, FitId, FormatId, Mode, Params } from "./params.ts";

export const BRIDGE_PORT = 5200;

export type VideoFormat = "mp4" | "webm";

export type VideoOptions = {
  format: VideoFormat;
  seconds: number;
  fps: number;
  cycles: number;
};

export const VIDEO_DEFAULTS: VideoOptions = {
  format: "mp4",
  seconds: 6,
  fps: 30,
  cycles: 1,
};

export type StudioTab = Mode | "landing";

export type MediaKind = "image" | "logo";

export type UndoTarget = "design" | "landing";

export type MediaSnapshot = {
  readonly data: string;
  readonly mime: string;
  readonly name: string;
  readonly dataUrl: string;
};

export type StudioMediaSnapshot = {
  readonly image: MediaSnapshot | null;
  readonly logo: MediaSnapshot | null;
};

export type Request =
  | { type: "get_design" }
  | {
      type: "set_design";
      mode?: Mode;
      params?: Partial<Params>;
      reset?: boolean;
      preset?: string;
      format?: { id: FormatId; width?: number; height?: number };
    }
  | { type: "randomize"; mode?: Mode; seed?: number; keep?: (keyof Params)[] }
  | {
      type: "set_image";
      mode?: Mode;
      data: string;
      mime: string;
      name: string;
      extractPalette?: number;
      fit?: FitId;
      colorMap?: ColorMapId;
    }
  | {
      type: "set_logo";
      mode?: Mode;
      data: string;
      mime: string;
      name: string;
      patch?: Partial<Params>;
    }
  | { type: "export_html"; mode?: Mode; placement?: Placement; page?: boolean }
  | { type: "undo"; target: UndoTarget; steps?: number }
  | { type: "clear_media"; what: MediaKind }
  | { type: "get_landing"; section?: string }
  | {
      type: "set_landing";
      patch?: LandingPatch;
      reset?: boolean;
      preset?: string;
      randomize?: number;
      tokensFromPalette?: boolean;
      variants?: VariantOperation[];
      sections?: SectionOperation[];
    }
  | { type: "export_landing" }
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

export type DesignResult = {
  design: Design;
  url: string;
};

export type FileResult = {
  mime: string;
  data: string;
  width: number;
  height: number;
  bytes: number;
};

export type HtmlResult = {
  html: string;
  placement: Placement;
  width: number;
  height: number;
};

export type LandingResult = {
  landing: Landing;
  html: string;
  background: { pattern: string; width: number; height: number };
};

export type LandingRootResult = {
  section: { id: string; html: string; css: string; revision: string; generated: boolean };
};

export type Result = DesignResult | FileResult | HtmlResult | LandingResult | LandingRootResult;

export type Envelope = {
  id: number;
  request: Request;
  note?: string;
};

export type Notice = {
  notice: string;
  level: "ok" | "error";
};

export type StateSyncMessage = {
  type: "state_sync";
  revision: number;
  design: Design;
  landing: Landing;
  media: StudioMediaSnapshot;
  note?: string;
};

export type StatePushMessage = {
  type: "state_push";
  design?: Design;
  landing?: Landing;
  media?: {
    image?: MediaSnapshot | null;
    logo?: MediaSnapshot | null;
  };
};

export type ServerToTabMessage = Envelope | Notice | StateSyncMessage;

export type Reply =
  | { id: number; ok: true; result: Result }
  | { id: number; ok: false; error: string };

export type Hello = {
  hello: "dither";
  url: string;
};

export type TabToServerMessage = Hello | Reply | StatePushMessage;
