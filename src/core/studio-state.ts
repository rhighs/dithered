import { buildEmbed, buildPage } from "./embed.ts";
import { applyLandingUpdate, buildLanding, getEditableRoot } from "./landing/index.ts";
import { type DescribeOptionsContext, describeOptions, type StudioOptions } from "./options.ts";
import {
  BACKGROUND_DEFAULTS,
  DEFAULTS,
  type Design,
  formatOf,
  IMAGE_NEUTRAL,
  type Params,
  randomize,
  sanitize,
} from "./params.ts";
import { applyPreset, PRESETS } from "./presets.ts";
import type {
  DesignResult,
  HtmlResult,
  LandingResult,
  LandingRootResult,
  MediaKind,
} from "./protocol.ts";
import { defined, ValidationError } from "./safety.ts";
import {
  type CreateStudioStateInput,
  createStudioState,
  DEFAULT_AVATAR_EXPORT_SIZE,
  designShareUrl,
  type ExportHtmlInput,
  type GetLandingInput,
  MAX_HISTORY,
  type MediaAsset,
  normalizeMediaAsset,
  type OperationContext,
  type OperationOutput,
  pushHistory,
  type RandomizeDesignInput,
  type SetDesignInput,
  type SetLandingInput,
  type SetMediaInput,
  type StudioHistory,
  type StudioMedia,
  type StudioState,
  type UndoInput,
} from "./studio-model.ts";
import {
  assertMode,
  validateExportHtmlInput,
  validateRandomizeDesignInput,
  validateSetDesignInput,
  validateSetLandingInput,
  validateUndoInput,
} from "./studio-validation.ts";

export {
  type CreateStudioStateInput,
  createStudioState,
  DEFAULT_AVATAR_EXPORT_SIZE,
  type DescribeOptionsContext,
  describeOptions,
  type ExportHtmlInput,
  type GetLandingInput,
  MAX_HISTORY,
  type MediaAsset,
  type OperationContext,
  type OperationOutput,
  type RandomizeDesignInput,
  type SetDesignInput,
  type SetLandingInput,
  type SetMediaInput,
  type StudioHistory,
  type StudioMedia,
  type StudioOptions,
  type StudioState,
  type UndoInput,
};

export function getDesign(
  state: StudioState,
  context: Pick<OperationContext, "baseUrl"> = {},
): DesignResult {
  return {
    design: state.design,
    url: designShareUrl(state.design, context.baseUrl),
  };
}

export function setDesign(
  state: StudioState,
  input: SetDesignInput,
  context: Pick<OperationContext, "baseUrl"> = {},
): OperationOutput<DesignResult> {
  validateSetDesignInput(input);

  const targetMode = input.mode ?? state.design.mode;
  const preset = input.preset ? PRESETS.find((entry) => entry.id === input.preset) : undefined;

  if (input.preset && !preset) {
    throw new ValidationError(
      `Unknown preset "${input.preset}". Known: ${PRESETS.map((entry) => entry.id).join(", ")}`,
    );
  }

  const base = preset
    ? applyPreset(preset)
    : input.reset
      ? targetMode === "avatar"
        ? DEFAULTS
        : BACKGROUND_DEFAULTS
      : state.design[targetMode];

  const format = input.format
    ? formatOf(input.format.id, {
        width: input.format.width ?? state.design.format.width,
        height: input.format.height ?? state.design.format.height,
      })
    : state.design.format;

  const nextDesign: Design = {
    ...state.design,
    mode: targetMode,
    [targetMode]: sanitize(input.params ?? {}, base),
    format,
  };

  const nextState: StudioState = {
    ...state,
    design: nextDesign,
    history: {
      ...state.history,
      design: pushHistory(state.history.design, state.design),
    },
    revision: state.revision + 1,
  };

  return { state: nextState, result: getDesign(nextState, context) };
}

export function randomizeDesign(
  state: StudioState,
  input: RandomizeDesignInput = {},
  context: Pick<OperationContext, "baseUrl"> = {},
): OperationOutput<DesignResult> {
  validateRandomizeDesignInput(input);

  const targetMode = input.mode ?? state.design.mode;
  const currentParams = state.design[targetMode];
  const keep: Partial<Params> = {};

  for (const key of input.keep ?? []) {
    Object.assign(keep, { [key]: currentParams[key] });
  }

  const seed =
    input.seed !== undefined
      ? Math.abs(Math.trunc(input.seed)) >>> 0
      : (Math.imul(state.revision + 1, 2654435761) ^ (currentParams.seed + 1)) >>> 0;

  const nextDesign: Design = {
    ...state.design,
    mode: targetMode,
    [targetMode]: randomize(seed, keep, targetMode),
  };

  const nextState: StudioState = {
    ...state,
    design: nextDesign,
    history: {
      ...state.history,
      design: pushHistory(state.history.design, state.design),
    },
    revision: state.revision + 1,
  };

  return { state: nextState, result: getDesign(nextState, context) };
}

export function setMedia(
  state: StudioState,
  input: SetMediaInput,
  context: Pick<OperationContext, "baseUrl"> = {},
): OperationOutput<DesignResult> {
  if (input.mode !== undefined) {
    assertMode(input.mode);
  }

  const asset = normalizeMediaAsset(input);
  const targetMode = input.mode ?? state.design.mode;
  const currentParams = state.design[targetMode];

  const nextParams =
    input.kind === "image"
      ? sanitize(
          {
            ...IMAGE_NEUTRAL,
            ...(input.palette && input.palette.length >= 2 ? { palette: input.palette } : {}),
            ...(input.fit !== undefined ? { fit: input.fit } : {}),
            ...(input.colorMap !== undefined ? { colorMap: input.colorMap } : {}),
          },
          currentParams,
        )
      : sanitize({ ...currentParams, logo: true, ...input.patch }, currentParams);

  const nextDesign: Design = {
    ...state.design,
    mode: targetMode,
    [targetMode]: nextParams,
  };

  const nextState: StudioState = {
    ...state,
    design: nextDesign,
    media:
      input.kind === "image" ? { ...state.media, image: asset } : { ...state.media, logo: asset },
    history: {
      ...state.history,
      design: pushHistory(state.history.design, state.design),
    },
    revision: state.revision + 1,
  };

  return { state: nextState, result: getDesign(nextState, context) };
}

export function clearMedia(
  state: StudioState,
  what: MediaKind,
  context: Pick<OperationContext, "baseUrl"> = {},
): OperationOutput<DesignResult> {
  const nextState: StudioState = {
    ...state,
    media: what === "image" ? { ...state.media, image: null } : { ...state.media, logo: null },
    revision: state.revision + 1,
  };

  return { state: nextState, result: getDesign(nextState, context) };
}

export function exportHtml(state: StudioState, input: ExportHtmlInput = {}): HtmlResult {
  validateExportHtmlInput(input);

  const targetMode = input.mode ?? state.design.mode;
  const placement = input.placement ?? (targetMode === "avatar" ? "inline" : "page");
  const defaultWidth =
    targetMode === "background" ? state.design.format.width : DEFAULT_AVATAR_EXPORT_SIZE;
  const defaultHeight =
    targetMode === "background" ? state.design.format.height : (input.width ?? defaultWidth);
  const width = Math.round(input.width ?? defaultWidth);
  const height = Math.round(input.height ?? defaultHeight);

  if (width < 8 || height < 8 || width > 4096 || height > 4096) {
    throw new ValidationError("width and height must be between 8 and 4096");
  }

  const params = state.design[targetMode];
  const snippet = buildEmbed(params, {
    placement,
    width,
    height,
    image: params.pattern === "image" ? (state.media.image?.dataUrl ?? null) : null,
    logo: params.logo ? (state.media.logo?.dataUrl ?? null) : null,
  });

  return {
    html: input.page ? buildPage(snippet, placement) : snippet,
    placement,
    width,
    height,
  };
}

export function exportLanding(
  state: StudioState,
  context: Pick<OperationContext, "editor"> = {},
): LandingResult {
  const background = state.design.background;
  const embed = buildEmbed(background, {
    placement: "page",
    width: state.design.format.width,
    height: state.design.format.height,
    image: background.pattern === "image" ? (state.media.image?.dataUrl ?? null) : null,
    logo: background.logo ? (state.media.logo?.dataUrl ?? null) : null,
  });
  const html = buildLanding(
    state.landing,
    embed,
    background.palette,
    context.editor ? { editor: true } : {},
  );

  return {
    landing: state.landing,
    html,
    background: {
      pattern: background.pattern,
      width: state.design.format.width,
      height: state.design.format.height,
    },
  };
}

export function getLanding(
  state: StudioState,
  input: GetLandingInput = {},
): LandingResult | LandingRootResult {
  if (input.section !== undefined) {
    return { section: getEditableRoot(state.landing, input.section) };
  }

  return exportLanding(state, input.editor ? { editor: true } : {});
}

export function setLanding(
  state: StudioState,
  input: SetLandingInput,
  context: Pick<OperationContext, "editor"> = {},
): OperationOutput<LandingResult> {
  validateSetLandingInput(input);

  const updated = applyLandingUpdate(state.landing, state.design.background, input);
  const designChanged =
    updated.background !== state.design.background || state.design.mode !== "background";
  const nextDesign: Design = designChanged
    ? { ...state.design, mode: "background", background: updated.background }
    : state.design;

  const nextState: StudioState = {
    ...state,
    design: nextDesign,
    landing: updated.landing,
    history: {
      design: designChanged
        ? pushHistory(state.history.design, state.design)
        : state.history.design,
      landing: pushHistory(state.history.landing, state.landing),
    },
    revision: state.revision + 1,
  };

  return { state: nextState, result: exportLanding(nextState, context) };
}

export function undo(
  state: StudioState,
  input: UndoInput,
  context: OperationContext = {},
): OperationOutput<DesignResult | LandingResult> {
  validateUndoInput(input);

  const steps = Math.max(1, Math.min(MAX_HISTORY, Math.round(input.steps ?? 1)));

  if (input.target === "landing") {
    const past = state.history.landing;
    if (past.length === 0) {
      throw new ValidationError("Nothing to undo in the landing page.");
    }

    const targetIndex = Math.max(0, past.length - steps);
    const restored = defined(past[targetIndex], "landing undo snapshot");
    const nextState: StudioState = {
      ...state,
      landing: restored,
      history: {
        ...state.history,
        landing: past.slice(0, targetIndex),
      },
      revision: state.revision + 1,
    };

    return { state: nextState, result: exportLanding(nextState, context) };
  }

  const past = state.history.design;
  if (past.length === 0) {
    throw new ValidationError("Nothing to undo in the design.");
  }

  const targetIndex = Math.max(0, past.length - steps);
  const restored = defined(past[targetIndex], "design undo snapshot");
  const nextState: StudioState = {
    ...state,
    design: restored,
    history: {
      ...state.history,
      design: past.slice(0, targetIndex),
    },
    revision: state.revision + 1,
  };

  return { state: nextState, result: getDesign(nextState, context) };
}
