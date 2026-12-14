import type { WebSocket } from "ws";
import { LANDING_DEFAULTS, patchLanding } from "../core/landing/index.ts";
import type { FetchImageOptions } from "../core/media.ts";
import { extractPalette, type Params } from "../core/params.ts";
import type {
  DesignResult,
  FileResult,
  HtmlResult,
  LandingResult,
  LandingRootResult,
  MediaKind,
  StatePushMessage,
} from "../core/protocol.ts";
import { normalizeMediaAsset, pushHistory } from "../core/studio-model.ts";
import {
  clearMedia as applyClearMedia,
  randomizeDesign as applyRandomizeDesign,
  setDesign as applySetDesign,
  setLanding as applySetLanding,
  setMedia as applySetMedia,
  undo as applyUndo,
  exportHtml as buildExportHtml,
  exportLanding as buildExportLanding,
  describeOptions as buildStudioOptions,
  type ExportHtmlInput,
  type GetLandingInput,
  type MediaAsset,
  type RandomizeDesignInput,
  getDesign as readDesign,
  getLanding as readLanding,
  type SetDesignInput,
  type SetLandingInput,
  type StudioOptions,
  type StudioState,
  type UndoInput,
} from "../core/studio-state.ts";
import {
  inlineLandingUpdateInput,
  loadImageAsset,
  MAX_IMAGE_BYTES,
  MAX_LOGO_BYTES,
} from "./assets.ts";
import type { StudioBridge } from "./bridge.ts";
import { sampleImageRgba, screenshot } from "./capture.ts";
import {
  type CaptureFn,
  type DitheredEngineOptions,
  LANDING_DEVICES,
  type LandingDevice,
  type LoadImageInput,
  type LoadLogoInput,
  type MediaDesignResult,
  type MediaSourceSpec,
  type RenderedLandingImage,
  type RenderImageInput,
  type RenderLandingInput,
  type RenderVideoInput,
  type SamplePixelsFn,
  type StateResult,
  type StatusResult,
  sanitizePushedDesign,
} from "./engine-contract.ts";
import { renderDesignImage, renderDesignVideo, renderLandingImages } from "./engine-render.ts";
import { errorMessage, ServerError } from "./errors.ts";
import type { StudioStateStore } from "./state-store.ts";

export {
  type CaptureFn,
  type DitheredEngineOptions,
  LANDING_DEVICES,
  type LandingDevice,
  type LoadImageInput,
  type LoadLogoInput,
  type MediaDesignResult,
  type MediaSourceSpec,
  type RenderedLandingImage,
  type RenderImageInput,
  type RenderLandingInput,
  type RenderVideoInput,
  type SamplePixelsFn,
  type StateResult,
  type StatusResult,
};

export class DitheredEngine {
  readonly store: StudioStateStore;
  private bridge: StudioBridge | undefined;
  private baseUrl: string;
  private readonly version: string;
  private readonly capture: CaptureFn;
  private readonly samplePixels: SamplePixelsFn;
  private readonly fetchOptions: FetchImageOptions;

  constructor(options: DitheredEngineOptions) {
    this.store = options.store;
    this.bridge = options.bridge;
    this.baseUrl = options.baseUrl ?? "http://127.0.0.1:5199";
    this.version = options.version ?? "0.1.0";
    this.capture = options.capture ?? screenshot;
    this.samplePixels = options.samplePixels ?? sampleImageRgba;
    this.fetchOptions = options.fetchOptions ?? {};

    this.store.subscribe((event) => {
      if (event.source === "ui") {
        return;
      }
      this.bridge?.broadcastState(
        event.state,
        event.note !== undefined ? { note: event.note } : {},
      );
    });
  }

  attachBridge(bridge: StudioBridge): void {
    this.bridge = bridge;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  notify(message: string, level: "ok" | "error" = "ok"): void {
    this.bridge?.notify(message, level);
  }

  getStatus(): StatusResult {
    const state = this.store.getState();

    return {
      app: "dithered",
      ok: true,
      version: this.version,
      tabs: this.bridge?.tabCount() ?? 0,
      revision: state.revision,
      stateFile: this.store.filePath,
      url: this.baseUrl,
    };
  }

  getState(): StateResult {
    const state = this.store.getState();

    return {
      design: state.design,
      landing: state.landing,
      media: state.media,
      revision: state.revision,
    };
  }

  describeOptions(): StudioOptions {
    return buildStudioOptions({
      appConnected: (this.bridge?.tabCount() ?? 0) > 0,
      appUrl: this.baseUrl,
    });
  }

  getDesign(): DesignResult {
    return readDesign(this.store.getState(), { baseUrl: this.baseUrl });
  }

  async setDesign(input: SetDesignInput & { note?: string }): Promise<DesignResult> {
    const { note, ...designInput } = input;
    return await this.store.mutate(
      (state) => applySetDesign(state, designInput, { baseUrl: this.baseUrl }),
      note !== undefined ? { note } : {},
    );
  }

  async randomize(input: RandomizeDesignInput & { note?: string } = {}): Promise<DesignResult> {
    const { note, ...randomizeInput } = input;
    return await this.store.mutate(
      (state) => applyRandomizeDesign(state, randomizeInput, { baseUrl: this.baseUrl }),
      note !== undefined ? { note } : {},
    );
  }

  private async resolveMediaAsset(source: MediaSourceSpec, maxBytes: number): Promise<MediaAsset> {
    try {
      if (typeof source.path === "string") {
        const loaded = await loadImageAsset(source.path, maxBytes, this.fetchOptions);
        return normalizeMediaAsset(loaded);
      }

      if (typeof source.dataUrl === "string") {
        return normalizeMediaAsset({ dataUrl: source.dataUrl, name: source.name ?? "image" });
      }

      return normalizeMediaAsset({
        data: source.data,
        mime: source.mime,
        name: source.name ?? "image",
      });
    } catch (error) {
      this.notify(`Could not load image: ${errorMessage(error)}`, "error");
      throw error;
    }
  }

  async loadImage(input: LoadImageInput): Promise<MediaDesignResult> {
    const asset = await this.resolveMediaAsset(input, MAX_IMAGE_BYTES);
    let palette: string[] | undefined;

    if (input.extractPalette !== undefined) {
      const count = Math.round(input.extractPalette);
      if (count < 2 || count > 8) {
        throw new ServerError(
          400,
          "invalid-palette-count",
          "extractPalette must be between 2 and 8.",
        );
      }

      const rgba = await this.samplePixels(asset.dataUrl, 64);
      const extracted = extractPalette(rgba, count);
      if (extracted.length >= 2) {
        palette = extracted;
      }
    }

    const result = await this.store.mutate(
      (state) =>
        applySetMedia(
          state,
          {
            kind: "image",
            data: asset.data,
            mime: asset.mime,
            name: asset.name,
            ...(input.mode !== undefined ? { mode: input.mode } : {}),
            ...(input.fit !== undefined ? { fit: input.fit } : {}),
            ...(input.colorMap !== undefined ? { colorMap: input.colorMap } : {}),
            ...(palette !== undefined ? { palette } : {}),
          },
          { baseUrl: this.baseUrl },
        ),
      input.note !== undefined ? { note: input.note } : {},
    );

    return { ...result, name: asset.name };
  }

  async loadLogo(input: LoadLogoInput): Promise<MediaDesignResult> {
    const asset = await this.resolveMediaAsset(input, MAX_LOGO_BYTES);
    const patch: Partial<Params> = {
      ...(input.patch ?? {}),
      ...(input.size !== undefined ? { logoSize: input.size } : {}),
      ...(input.tone !== undefined ? { logoTone: input.tone } : {}),
    };

    const result = await this.store.mutate(
      (state) =>
        applySetMedia(
          state,
          {
            kind: "logo",
            data: asset.data,
            mime: asset.mime,
            name: asset.name,
            ...(input.mode !== undefined ? { mode: input.mode } : {}),
            patch,
          },
          { baseUrl: this.baseUrl },
        ),
      input.note !== undefined ? { note: input.note } : {},
    );

    return { ...result, name: asset.name };
  }

  async clearMedia(what: MediaKind, note?: string): Promise<DesignResult> {
    return await this.store.mutate(
      (state) => applyClearMedia(state, what, { baseUrl: this.baseUrl }),
      note !== undefined ? { note } : {},
    );
  }

  getLanding(input: GetLandingInput = {}): LandingResult | LandingRootResult {
    return readLanding(this.store.getState(), input);
  }

  async setLanding(input: SetLandingInput & { note?: string }): Promise<LandingResult> {
    const { note, ...rawLandingInput } = input;
    const inlined = await inlineLandingUpdateInput(rawLandingInput);

    return await this.store.mutate(
      (state) => applySetLanding(state, inlined),
      note !== undefined ? { note } : {},
    );
  }

  async undo(input: UndoInput & { note?: string }): Promise<DesignResult | LandingResult> {
    const { note, ...undoInput } = input;
    return await this.store.mutate(
      (state) => applyUndo(state, undoInput, { baseUrl: this.baseUrl }),
      note !== undefined ? { note } : {},
    );
  }

  exportHtml(input: ExportHtmlInput = {}): HtmlResult {
    return buildExportHtml(this.store.getState(), input);
  }

  exportLanding(input: { editor?: boolean } = {}): LandingResult {
    return buildExportLanding(this.store.getState(), input);
  }

  async renderImage(input: RenderImageInput = {}): Promise<FileResult> {
    return await renderDesignImage(this.store.getState(), this.capture, input);
  }

  async renderVideo(input: RenderVideoInput = {}): Promise<FileResult> {
    return await renderDesignVideo(this.store.getState(), this.bridge, this.baseUrl, input);
  }

  async renderLanding(input: RenderLandingInput = {}): Promise<RenderedLandingImage[]> {
    return await renderLandingImages(this.exportLanding(), this.capture, input);
  }

  async applyUiStatePush(message: StatePushMessage, sender?: WebSocket): Promise<StudioState> {
    const saved = await this.store.mutate(
      (current) => {
        const nextDesign =
          message.design !== undefined
            ? sanitizePushedDesign(current.design, message.design)
            : current.design;
        const nextLanding =
          message.landing !== undefined
            ? patchLanding(LANDING_DEFAULTS, message.landing)
            : current.landing;
        const nextMedia = {
          image:
            message.media?.image !== undefined
              ? message.media.image === null
                ? null
                : normalizeMediaAsset({
                    dataUrl: message.media.image.dataUrl,
                    name: message.media.image.name,
                  })
              : current.media.image,
          logo:
            message.media?.logo !== undefined
              ? message.media.logo === null
                ? null
                : normalizeMediaAsset({
                    dataUrl: message.media.logo.dataUrl,
                    name: message.media.logo.name,
                  })
              : current.media.logo,
        };

        const nextState: StudioState = {
          design: nextDesign,
          landing: nextLanding,
          media: nextMedia,
          history: {
            design:
              message.design !== undefined
                ? pushHistory(current.history.design, current.design)
                : current.history.design,
            landing:
              message.landing !== undefined
                ? pushHistory(current.history.landing, current.landing)
                : current.history.landing,
          },
          revision: current.revision + 1,
        };

        return { state: nextState, result: nextState };
      },
      { source: "ui" },
    );

    this.bridge?.broadcastState(saved, sender ? { exclude: sender } : {});
    return saved;
  }
}
