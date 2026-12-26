import type { Placement } from "./embed.ts";
import {
  BACKGROUND_DEFAULTS,
  type ColorMapId,
  DEFAULT_DESIGN,
  DEFAULTS,
  type Design,
  encode,
  type FitId,
  FORMATS,
  type FormatId,
  formatOf,
  type Mode,
  type Params,
  sanitize,
} from "./params.ts";
import { bestEffort, defined } from "./safety.ts";
import { sizeSvg } from "./svg.ts";

export const MAX_HISTORY = 50;

export const DEFAULT_AVATAR_EXPORT_SIZE = 1024;

export type MediaAsset = {
  readonly data: string;
  readonly mime: string;
  readonly name: string;
  readonly dataUrl: string;
};

export type StudioMedia = {
  readonly image: MediaAsset | null;
  readonly logo: MediaAsset | null;
};

export type StudioHistory = {
  readonly design: readonly Design[];
};

export type StudioState = {
  readonly design: Design;
  readonly media: StudioMedia;
  readonly history: StudioHistory;
  readonly revision: number;
};

export type CreateStudioStateInput = {
  design?: Partial<Design>;
  media?: Partial<StudioMedia>;
};

export type OperationContext = {
  baseUrl?: string;
};

export type OperationOutput<T> = {
  readonly state: StudioState;
  readonly result: T;
};

export type SetDesignInput = {
  mode?: Mode;
  params?: Partial<Params>;
  reset?: boolean;
  preset?: string;
  format?: { id: FormatId; width?: number; height?: number };
};

export type RandomizeDesignInput = {
  mode?: Mode;
  seed?: number;
  keep?: readonly (keyof Params)[];
};

export type MediaSourceInput =
  | { data: string; mime: string; dataUrl?: undefined; name: string }
  | { dataUrl: string; data?: undefined; mime?: undefined; name: string };

export type SetMediaInput =
  | ({
      kind: "image";
      mode?: Mode;
      fit?: FitId;
      colorMap?: ColorMapId;
      palette?: string[];
    } & MediaSourceInput)
  | ({
      kind: "logo";
      mode?: Mode;
      patch?: Partial<Params>;
    } & MediaSourceInput);

export type ExportHtmlInput = {
  mode?: Mode;
  placement?: Placement;
  page?: boolean;
  width?: number;
  height?: number;
};

export type UndoInput = {
  steps?: number;
};

const IMAGE_MIME = /^image\/[a-z0-9.+-]+$/i;

const DATA_URL_BASE64 = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i;

export function pushHistory<T>(stack: readonly T[], entry: T): readonly T[] {
  return [...stack.slice(-(MAX_HISTORY - 1)), entry];
}

export function designShareUrl(design: Design, baseUrl?: string): string {
  const hash = `#${encode(design)}`;
  if (!baseUrl) {
    return hash;
  }

  return `${baseUrl.replace(/#.*$/, "")}${hash}`;
}

function sizeSvgData(data: string): string {
  const source = atob(data);
  const sized = sizeSvg(source);
  return sized === source ? data : btoa(sized);
}

function mediaAsset(mime: string, payload: string, name: string): MediaAsset {
  const sized =
    mime === "image/svg+xml"
      ? bestEffort("the SVG payload may not decode", () => sizeSvgData(payload))
      : undefined;
  const data = sized ?? payload;

  return { data, mime, name, dataUrl: `data:${mime};base64,${data}` };
}

export function normalizeMediaAsset(input: MediaSourceInput): MediaAsset {
  const name = input.name.trim() || "image";

  if (typeof input.dataUrl === "string") {
    const trimmed = input.dataUrl.trim();
    const match = DATA_URL_BASE64.exec(trimmed);
    if (!match) {
      throw new Error("Media data URL must be a valid base64-encoded image data URL.");
    }

    const mime = defined(match[1], "media data URL mime").toLowerCase();
    const data = defined(match[2], "media data URL payload").replace(/\s+/g, "");
    if (!data) {
      throw new Error("Media image data cannot be empty.");
    }

    return mediaAsset(mime, data, name);
  }

  const mime = input.mime.trim().toLowerCase();
  if (!IMAGE_MIME.test(mime)) {
    throw new Error(`Unsupported media MIME type: ${input.mime || "(empty)"}.`);
  }

  const data = input.data.replace(/\s+/g, "");
  if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) {
    throw new Error("Media image payload must be non-empty base64 data.");
  }

  return mediaAsset(mime, data, name);
}

function sanitizeInitialDesign(raw?: Partial<Design>): Design {
  if (!raw) {
    return DEFAULT_DESIGN;
  }

  const format =
    raw.format && FORMATS.some((entry) => entry.id === raw.format?.id)
      ? formatOf(raw.format.id, raw.format)
      : DEFAULT_DESIGN.format;

  return {
    mode: raw.mode === "background" ? "background" : "avatar",
    avatar: sanitize(raw.avatar ?? {}, DEFAULTS),
    background: sanitize(raw.background ?? {}, BACKGROUND_DEFAULTS),
    format,
  };
}

export function createStudioState(initial: CreateStudioStateInput = {}): StudioState {
  return {
    design: sanitizeInitialDesign(initial.design),
    media: {
      image: initial.media?.image ?? null,
      logo: initial.media?.logo ?? null,
    },
    history: { design: [] },
    revision: 0,
  };
}
