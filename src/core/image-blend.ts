import {
  BACKGROUND_DEFAULTS,
  DEFAULTS,
  IMAGE_KEYS,
  IMAGE_NEUTRAL,
  type Mode,
  type Params,
  sanitize,
} from "./params.ts";

export const FIRST_MIX = 0.65;

export type ImageSettings = Partial<Pick<Params, (typeof IMAGE_KEYS)[number]>>;

export type LoadedImageSettings = ImageSettings & {
  pattern?: "image";
  palette?: string[];
};

export function imageSettings(input: ImageSettings): ImageSettings {
  return Object.fromEntries(
    IMAGE_KEYS.filter((key) => input[key] !== undefined).map((key) => [key, input[key]]),
  );
}

export function paramsWithImage(params: Params, settings: LoadedImageSettings): Params {
  const { pattern = params.pattern, palette } = settings;
  const start: Partial<Params> =
    pattern === "image"
      ? IMAGE_NEUTRAL
      : params.imageMix === 0
        ? { imageMix: FIRST_MIX, colorMap: "ramp" }
        : {};

  return sanitize(
    { ...start, ...imageSettings(settings), ...(palette ? { palette } : {}) },
    params,
  );
}

export function isImageAlone(params: Params): boolean {
  return params.pattern === "image" || (params.imageMix === 1 && params.imageBlend === "mix");
}

export function imageOnly(params: Params): Params {
  return isImageAlone(params) ? params : { ...params, imageMix: 1, imageBlend: "mix" };
}

export function blendWithPattern(params: Params, mode: Mode): Params {
  const { pattern } = mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS;

  return {
    ...params,
    pattern: params.pattern === "image" ? pattern : params.pattern,
    imageMix: params.imageMix === 0 || isImageAlone(params) ? FIRST_MIX : params.imageMix,
  };
}
