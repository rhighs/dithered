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
import { inlineLandingUpdateInput, resolveLocalSourcePath } from "./assets.ts";
import type { DitheredBackend } from "./backend.ts";
import type {
  LoadImageInput,
  LoadLogoInput,
  MediaDesignResult,
  RenderedLandingImage,
  RenderImageInput,
  RenderLandingInput,
  RenderVideoInput,
  StateResult,
  StatusResult,
} from "./engine-contract.ts";
import { ServerError } from "./errors.ts";

export const DEFAULT_SERVER_URL = "http://127.0.0.1:5199";

export type HealthResponse = {
  readonly app: "dithered";
  readonly ok: true;
  readonly tabs: number;
  readonly version: string;
  readonly revision?: number;
  readonly stateFile?: string;
};

export function resolveServerUrl(override?: string): string {
  const raw = override?.trim() || process.env["DITHERED_URL"]?.trim() || DEFAULT_SERVER_URL;
  return raw.replace(/\/+$/, "");
}

export async function probeServerHealth(
  baseUrl: string,
  timeoutMs = 500,
): Promise<HealthResponse | null> {
  try {
    const response = await fetch(`${baseUrl}/__health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return null;
    }
    const data: unknown = await response.json();

    if (
      typeof data === "object" &&
      data !== null &&
      (data as { app?: unknown }).app === "dithered" &&
      (data as { ok?: unknown }).ok === true
    ) {
      return data as HealthResponse;
    }

    return null;
  } catch {
    return null;
  }
}

function resolveRemoteMediaPath<T extends { path?: string | undefined }>(input: T): T {
  if (typeof input.path !== "string") {
    return input;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(input.path)) {
    return input;
  }
  return { ...input, path: resolveLocalSourcePath(input.path) };
}

export class HttpBackend implements DitheredBackend {
  readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: body !== undefined ? { "content-type": "application/json" } : {},
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new ServerError(
        503,
        "server-unreachable",
        `Could not reach ${this.baseUrl}: ${detail}`,
      );
    }

    const text = await response.text();
    let parsed: unknown = null;

    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errorObj =
        typeof parsed === "object" && parsed !== null && "error" in parsed
          ? (parsed as { error?: { code?: unknown; message?: unknown } }).error
          : undefined;
      const code = typeof errorObj?.code === "string" ? errorObj.code : "http-error";
      const message =
        typeof errorObj?.message === "string"
          ? errorObj.message
          : `Request ${method} ${path} failed with HTTP ${response.status}.`;
      throw new ServerError(response.status, code, message);
    }

    return parsed as T;
  }

  async getStatus(): Promise<StatusResult> {
    const health = await this.request<HealthResponse>("GET", "/__health");
    const state = await this.getState();

    return {
      app: "dithered",
      ok: true,
      version: health.version,
      tabs: health.tabs,
      revision: state.revision,
      stateFile: health.stateFile ?? "",
      url: this.baseUrl,
    };
  }

  async getState(): Promise<StateResult> {
    return await this.request<StateResult>("GET", "/api/v1/state");
  }

  async describeOptions(): Promise<StudioOptions> {
    return await this.request<StudioOptions>("GET", "/api/v1/options");
  }

  async getDesign(): Promise<DesignResult> {
    return await this.request<DesignResult>("GET", "/api/v1/design");
  }

  async setDesign(input: SetDesignInput & { note?: string }): Promise<DesignResult> {
    return await this.request<DesignResult>("POST", "/api/v1/design", input);
  }

  async randomize(input: RandomizeDesignInput & { note?: string } = {}): Promise<DesignResult> {
    return await this.request<DesignResult>("POST", "/api/v1/design/randomize", input);
  }

  async loadImage(input: LoadImageInput): Promise<MediaDesignResult> {
    return await this.request<MediaDesignResult>(
      "POST",
      "/api/v1/media/image",
      resolveRemoteMediaPath(input),
    );
  }

  async loadLogo(input: LoadLogoInput): Promise<MediaDesignResult> {
    return await this.request<MediaDesignResult>(
      "POST",
      "/api/v1/media/logo",
      resolveRemoteMediaPath(input),
    );
  }

  async clearMedia(what: MediaKind, note?: string): Promise<DesignResult> {
    const query = note ? `?note=${encodeURIComponent(note)}` : "";
    return await this.request<DesignResult>("DELETE", `/api/v1/media/${what}${query}`);
  }

  async getLanding(input: GetLandingInput = {}): Promise<LandingResult | LandingRootResult> {
    const query = new URLSearchParams();
    if (input.section !== undefined) {
      query.set("section", input.section);
    }
    if (input.editor) {
      query.set("editor", "true");
    }
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    return await this.request<LandingResult | LandingRootResult>("GET", `/api/v1/landing${suffix}`);
  }

  async setLanding(input: SetLandingInput & { note?: string }): Promise<LandingResult> {
    const { note, ...rawLandingInput } = input;
    const inlined = await inlineLandingUpdateInput(rawLandingInput);
    return await this.request<LandingResult>("POST", "/api/v1/landing", {
      ...inlined,
      ...(note !== undefined ? { note } : {}),
    });
  }

  async undo(input: UndoInput & { note?: string }): Promise<DesignResult | LandingResult> {
    return await this.request<DesignResult | LandingResult>("POST", "/api/v1/undo", input);
  }

  async exportHtml(input: ExportHtmlInput = {}): Promise<HtmlResult> {
    return await this.request<HtmlResult>("POST", "/api/v1/export/html", input);
  }

  async exportLanding(input: { editor?: boolean } = {}): Promise<LandingResult> {
    return await this.request<LandingResult>("POST", "/api/v1/export/landing", input);
  }

  async renderImage(input: RenderImageInput = {}): Promise<FileResult> {
    return await this.request<FileResult>("POST", "/api/v1/render/image", input);
  }

  async renderVideo(input: RenderVideoInput = {}): Promise<FileResult> {
    return await this.request<FileResult>("POST", "/api/v1/render/video", input);
  }

  async renderLanding(input: RenderLandingInput = {}): Promise<RenderedLandingImage[]> {
    const response = await this.request<{ images: RenderedLandingImage[] }>(
      "POST",
      "/api/v1/render/landing",
      input,
    );
    return response.images;
  }

  notify(message: string, level: "ok" | "error" = "ok"): void {
    void this.request("POST", "/api/v1/notify", { message, level }).catch(() => undefined);
  }
}
