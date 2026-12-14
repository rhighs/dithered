import type {
  DesignResult,
  FileResult,
  HtmlResult,
  LandingResult,
  LandingRootResult,
  MediaKind,
} from "../core/protocol.ts";
import type {
  ExportHtmlInput,
  GetLandingInput,
  RandomizeDesignInput,
  SetDesignInput,
  SetLandingInput,
  StudioOptions,
  UndoInput,
} from "../core/studio-state.ts";
import {
  DEFAULT_SERVER_URL,
  type HealthResponse,
  HttpBackend,
  probeServerHealth,
  resolveServerUrl,
} from "./backend-http.ts";
import {
  DitheredEngine,
  type LoadImageInput,
  type LoadLogoInput,
  type MediaDesignResult,
  type RenderedLandingImage,
  type RenderImageInput,
  type RenderLandingInput,
  type RenderVideoInput,
  type StateResult,
  type StatusResult,
} from "./engine.ts";
import { StudioStateStore } from "./state-store.ts";

export {
  DEFAULT_SERVER_URL,
  type HealthResponse,
  HttpBackend,
  probeServerHealth,
  resolveServerUrl,
};

export interface DitheredBackend {
  getStatus(): Promise<StatusResult>;
  getState(): Promise<StateResult>;
  describeOptions(): Promise<StudioOptions>;
  getDesign(): Promise<DesignResult>;
  setDesign(input: SetDesignInput & { note?: string }): Promise<DesignResult>;
  randomize(input?: RandomizeDesignInput & { note?: string }): Promise<DesignResult>;
  loadImage(input: LoadImageInput): Promise<MediaDesignResult>;
  loadLogo(input: LoadLogoInput): Promise<MediaDesignResult>;
  clearMedia(what: MediaKind, note?: string): Promise<DesignResult>;
  getLanding(input?: GetLandingInput): Promise<LandingResult | LandingRootResult>;
  setLanding(input: SetLandingInput & { note?: string }): Promise<LandingResult>;
  undo(input: UndoInput & { note?: string }): Promise<DesignResult | LandingResult>;
  exportHtml(input?: ExportHtmlInput): Promise<HtmlResult>;
  exportLanding(input?: { editor?: boolean }): Promise<LandingResult>;
  renderImage(input?: RenderImageInput): Promise<FileResult>;
  renderVideo(input?: RenderVideoInput): Promise<FileResult>;
  renderLanding(input?: RenderLandingInput): Promise<RenderedLandingImage[]>;
  notify(message: string, level?: "ok" | "error"): void;
}

export class EngineBackend implements DitheredBackend {
  private readonly engine: DitheredEngine;
  private readonly reloadBeforeOp: boolean;

  constructor(engine: DitheredEngine, options: { reloadBeforeOp?: boolean } = {}) {
    this.engine = engine;
    this.reloadBeforeOp = options.reloadBeforeOp ?? false;
  }

  private async syncIfNeeded(): Promise<void> {
    if (this.reloadBeforeOp) {
      await this.engine.store.reload();
    }
  }

  async getStatus(): Promise<StatusResult> {
    await this.syncIfNeeded();
    return this.engine.getStatus();
  }

  async getState(): Promise<StateResult> {
    await this.syncIfNeeded();
    return this.engine.getState();
  }

  async describeOptions(): Promise<StudioOptions> {
    await this.syncIfNeeded();
    return this.engine.describeOptions();
  }

  async getDesign(): Promise<DesignResult> {
    await this.syncIfNeeded();
    return this.engine.getDesign();
  }

  async setDesign(input: SetDesignInput & { note?: string }): Promise<DesignResult> {
    await this.syncIfNeeded();
    return await this.engine.setDesign(input);
  }

  async randomize(input?: RandomizeDesignInput & { note?: string }): Promise<DesignResult> {
    await this.syncIfNeeded();
    return await this.engine.randomize(input);
  }

  async loadImage(input: LoadImageInput): Promise<MediaDesignResult> {
    await this.syncIfNeeded();
    return await this.engine.loadImage(input);
  }

  async loadLogo(input: LoadLogoInput): Promise<MediaDesignResult> {
    await this.syncIfNeeded();
    return await this.engine.loadLogo(input);
  }

  async clearMedia(what: MediaKind, note?: string): Promise<DesignResult> {
    await this.syncIfNeeded();
    return await this.engine.clearMedia(what, note);
  }

  async getLanding(input?: GetLandingInput): Promise<LandingResult | LandingRootResult> {
    await this.syncIfNeeded();
    return this.engine.getLanding(input);
  }

  async setLanding(input: SetLandingInput & { note?: string }): Promise<LandingResult> {
    await this.syncIfNeeded();
    return await this.engine.setLanding(input);
  }

  async undo(input: UndoInput & { note?: string }): Promise<DesignResult | LandingResult> {
    await this.syncIfNeeded();
    return await this.engine.undo(input);
  }

  async exportHtml(input?: ExportHtmlInput): Promise<HtmlResult> {
    await this.syncIfNeeded();
    return this.engine.exportHtml(input);
  }

  async exportLanding(input?: { editor?: boolean }): Promise<LandingResult> {
    await this.syncIfNeeded();
    return this.engine.exportLanding(input);
  }

  async renderImage(input?: RenderImageInput): Promise<FileResult> {
    await this.syncIfNeeded();
    return await this.engine.renderImage(input);
  }

  async renderVideo(input?: RenderVideoInput): Promise<FileResult> {
    await this.syncIfNeeded();
    return await this.engine.renderVideo(input);
  }

  async renderLanding(input?: RenderLandingInput): Promise<RenderedLandingImage[]> {
    await this.syncIfNeeded();
    return await this.engine.renderLanding(input);
  }

  notify(message: string, level: "ok" | "error" = "ok"): void {
    this.engine.notify(message, level);
  }
}

export class AutoBackend implements DitheredBackend {
  private readonly baseUrl: string;
  private readonly stateFile: string | undefined;
  private readonly version: string | undefined;
  private readonly http: HttpBackend;
  private localPromise: Promise<EngineBackend> | null = null;

  constructor(options: { baseUrl?: string; stateFile?: string; version?: string } = {}) {
    this.baseUrl = resolveServerUrl(options.baseUrl);
    this.stateFile = options.stateFile;
    this.version = options.version;
    this.http = new HttpBackend(this.baseUrl);
  }

  private async local(): Promise<EngineBackend> {
    if (!this.localPromise) {
      this.localPromise = StudioStateStore.open(this.stateFile).then(
        (store) =>
          new EngineBackend(
            new DitheredEngine({
              store,
              baseUrl: this.baseUrl,
              ...(this.version !== undefined ? { version: this.version } : {}),
            }),
            { reloadBeforeOp: true },
          ),
      );
    }

    return await this.localPromise;
  }

  private async target(): Promise<DitheredBackend> {
    const healthy = await probeServerHealth(this.baseUrl, 300);
    if (healthy) {
      return this.http;
    }

    return await this.local();
  }

  async getStatus(): Promise<StatusResult> {
    return await (await this.target()).getStatus();
  }

  async getState(): Promise<StateResult> {
    return await (await this.target()).getState();
  }

  async describeOptions(): Promise<StudioOptions> {
    return await (await this.target()).describeOptions();
  }

  async getDesign(): Promise<DesignResult> {
    return await (await this.target()).getDesign();
  }

  async setDesign(input: SetDesignInput & { note?: string }): Promise<DesignResult> {
    return await (await this.target()).setDesign(input);
  }

  async randomize(input?: RandomizeDesignInput & { note?: string }): Promise<DesignResult> {
    return await (await this.target()).randomize(input);
  }

  async loadImage(input: LoadImageInput): Promise<MediaDesignResult> {
    return await (await this.target()).loadImage(input);
  }

  async loadLogo(input: LoadLogoInput): Promise<MediaDesignResult> {
    return await (await this.target()).loadLogo(input);
  }

  async clearMedia(what: MediaKind, note?: string): Promise<DesignResult> {
    return await (await this.target()).clearMedia(what, note);
  }

  async getLanding(input?: GetLandingInput): Promise<LandingResult | LandingRootResult> {
    return await (await this.target()).getLanding(input);
  }

  async setLanding(input: SetLandingInput & { note?: string }): Promise<LandingResult> {
    return await (await this.target()).setLanding(input);
  }

  async undo(input: UndoInput & { note?: string }): Promise<DesignResult | LandingResult> {
    return await (await this.target()).undo(input);
  }

  async exportHtml(input?: ExportHtmlInput): Promise<HtmlResult> {
    return await (await this.target()).exportHtml(input);
  }

  async exportLanding(input?: { editor?: boolean }): Promise<LandingResult> {
    return await (await this.target()).exportLanding(input);
  }

  async renderImage(input?: RenderImageInput): Promise<FileResult> {
    return await (await this.target()).renderImage(input);
  }

  async renderVideo(input?: RenderVideoInput): Promise<FileResult> {
    return await (await this.target()).renderVideo(input);
  }

  async renderLanding(input?: RenderLandingInput): Promise<RenderedLandingImage[]> {
    return await (await this.target()).renderLanding(input);
  }

  notify(message: string, level: "ok" | "error" = "ok"): void {
    void probeServerHealth(this.baseUrl, 250).then((healthy) => {
      if (healthy) {
        this.http.notify(message, level);
      }
    });
  }
}
