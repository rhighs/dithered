import * as Schema from "effect/Schema";
import { decodeInput, decodeOrNull, tolerant } from "../core/decode.ts";
import { errorMessage } from "../core/errors.ts";
import { StudioOptionsSchema } from "../core/options.ts";
import {
  type DesignResult,
  DesignResultSchema,
  type FileResult,
  FileResultSchema,
  HealthSchema,
  type HtmlResult,
  HtmlResultSchema,
  type MediaKind,
} from "../core/protocol.ts";
import type {
  ExportHtmlInput,
  LoadImageInput,
  LoadLogoInput,
  RandomizeInput,
  RenderImageInput,
  RenderVideoInput,
  SetDesignInput,
  UndoInput,
} from "../core/studio-inputs.ts";
import type { StudioOptions } from "../core/studio-state.ts";
import { resolveLocalSourcePath } from "./assets.ts";
import type { DitheredBackend } from "./backend.ts";
import {
  type MediaDesignResult,
  MediaDesignResultSchema,
  type StateResult,
  StateResultSchema,
  type StatusResult,
} from "./engine-contract.ts";
import { ServerError } from "./errors.ts";

export const DEFAULT_SERVER_URL = "http://127.0.0.1:5199";

const HealthResponseSchema = Schema.Struct({
  ...HealthSchema.fields,
  tabs: Schema.Finite,
  version: Schema.String,
  revision: Schema.optionalKey(Schema.Finite),
  stateFile: Schema.optionalKey(Schema.String),
});

export type HealthResponse = typeof HealthResponseSchema.Type;

const ErrorResponseSchema = Schema.fromJsonString(
  Schema.Struct({
    error: Schema.Struct({ code: tolerant(Schema.String), message: tolerant(Schema.String) }),
  }),
);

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

    return response.ok ? decodeOrNull(HealthResponseSchema, await response.json()) : null;
  } catch {
    return null;
  }
}

function resolveRemoteMediaPath<T extends { readonly path?: string }>(input: T): T {
  if (input.path === undefined || /^[a-z][a-z0-9+.-]*:/i.test(input.path)) {
    return input;
  }
  return { ...input, path: resolveLocalSourcePath(input.path) };
}

export class HttpBackend implements DitheredBackend {
  readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<S extends Schema.ConstraintDecoder<unknown>>(
    schema: S,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<S["Type"]> {
    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: body !== undefined ? { "content-type": "application/json" } : {},
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      throw new ServerError(
        503,
        "server-unreachable",
        `Could not reach ${this.baseUrl}: ${errorMessage(error)}`,
        error,
      );
    }

    const text = await response.text();

    if (!response.ok) {
      const failure = decodeOrNull(ErrorResponseSchema, text)?.error;
      throw new ServerError(
        response.status,
        failure?.code ?? "http-error",
        failure?.message ?? `Request ${method} ${path} failed with HTTP ${response.status}.`,
      );
    }

    try {
      return decodeInput(Schema.fromJsonString(schema), text);
    } catch (error) {
      throw new ServerError(
        502,
        "invalid-response",
        `${this.baseUrl}${path} sent an invalid response: ${errorMessage(error)}`,
        error,
      );
    }
  }

  async getStatus(): Promise<StatusResult> {
    const health = await this.request(HealthResponseSchema, "GET", "/__health");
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
    return await this.request(StateResultSchema, "GET", "/api/v1/state");
  }

  async describeOptions(): Promise<StudioOptions> {
    return await this.request(StudioOptionsSchema, "GET", "/api/v1/options");
  }

  async getDesign(): Promise<DesignResult> {
    return await this.request(DesignResultSchema, "GET", "/api/v1/design");
  }

  async setDesign(input: SetDesignInput): Promise<DesignResult> {
    return await this.request(DesignResultSchema, "POST", "/api/v1/design", input);
  }

  async randomize(input: RandomizeInput = {}): Promise<DesignResult> {
    return await this.request(DesignResultSchema, "POST", "/api/v1/design/randomize", input);
  }

  async loadImage(input: LoadImageInput): Promise<MediaDesignResult> {
    return await this.request(
      MediaDesignResultSchema,
      "POST",
      "/api/v1/media/image",
      resolveRemoteMediaPath(input),
    );
  }

  async loadLogo(input: LoadLogoInput): Promise<MediaDesignResult> {
    return await this.request(
      MediaDesignResultSchema,
      "POST",
      "/api/v1/media/logo",
      resolveRemoteMediaPath(input),
    );
  }

  async clearMedia(what: MediaKind, note?: string): Promise<DesignResult> {
    const query = note ? `?note=${encodeURIComponent(note)}` : "";
    return await this.request(DesignResultSchema, "DELETE", `/api/v1/media/${what}${query}`);
  }

  async undo(input: UndoInput = {}): Promise<DesignResult> {
    return await this.request(DesignResultSchema, "POST", "/api/v1/undo", input);
  }

  async exportHtml(input: ExportHtmlInput = {}): Promise<HtmlResult> {
    return await this.request(HtmlResultSchema, "POST", "/api/v1/export/html", input);
  }

  async renderImage(input: RenderImageInput = {}): Promise<FileResult> {
    return await this.request(FileResultSchema, "POST", "/api/v1/render/image", input);
  }

  async renderVideo(input: RenderVideoInput = {}): Promise<FileResult> {
    return await this.request(FileResultSchema, "POST", "/api/v1/render/video", input);
  }

  notify(message: string, level: "ok" | "error" = "ok"): void {
    void this.request(Schema.Unknown, "POST", "/api/v1/notify", { message, level }).catch(
      () => undefined,
    );
  }
}
