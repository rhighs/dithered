import {
  type DitheredBackend,
  EngineBackend,
  HttpBackend,
  probeServerHealth,
} from "../server/backend.ts";
import { type CaptureFn, DitheredEngine, type SamplePixelsFn } from "../server/engine.ts";
import { errorMessage, ServerError } from "../server/errors.ts";
import { readPackageVersion } from "../server/http-server.ts";
import { StudioStateStore } from "../server/state-store.ts";
import { type CliConfig, CliError, EXIT_ERROR, EXIT_SERVER, EXIT_USAGE } from "./config.ts";

export type ResolvedCliBackend = {
  readonly backend: DitheredBackend;
  readonly mode: "server" | "headless";
  readonly url: string;
  readonly stateFile: string;
};

export type CliBackendOverrides = {
  capture?: CaptureFn;
  samplePixels?: SamplePixelsFn;
  backend?: DitheredBackend;
};

export async function resolveCliBackend(
  config: CliConfig,
  overrides: CliBackendOverrides = {},
): Promise<ResolvedCliBackend> {
  if (overrides.backend) {
    return {
      backend: overrides.backend,
      mode: "headless",
      url: config.url,
      stateFile: config.stateFile,
    };
  }

  if (config.explicitUrl) {
    return {
      backend: new HttpBackend(config.url),
      mode: "server",
      url: config.url,
      stateFile: config.stateFile,
    };
  }

  if (!config.explicitState) {
    const health = await probeServerHealth(config.url, 300);
    if (health) {
      return {
        backend: new HttpBackend(config.url),
        mode: "server",
        url: config.url,
        stateFile: health.stateFile ?? config.stateFile,
      };
    }
  }

  const store = await StudioStateStore.open(config.stateFile);
  const engine = new DitheredEngine({
    store,
    baseUrl: config.url,
    version: readPackageVersion(),
    ...(overrides.capture !== undefined ? { capture: overrides.capture } : {}),
    ...(overrides.samplePixels !== undefined ? { samplePixels: overrides.samplePixels } : {}),
  });

  return {
    backend: new EngineBackend(engine),
    mode: "headless",
    url: config.url,
    stateFile: store.filePath,
  };
}

export function mapErrorToCliError(error: unknown): CliError {
  if (error instanceof CliError) {
    return error;
  }

  if (error instanceof ServerError) {
    if (error.statusCode === 400 || error.statusCode === 422) {
      return new CliError(EXIT_USAGE, error.code, error.message);
    }

    if (
      error.statusCode === 409 ||
      error.statusCode === 502 ||
      error.statusCode === 503 ||
      error.statusCode === 504
    ) {
      return new CliError(EXIT_SERVER, error.code, error.message);
    }

    return new CliError(EXIT_ERROR, error.code, error.message);
  }

  const message = errorMessage(error);
  if (
    /unknown preset|unknown landing preset|unknown section|must be between|invalid/i.test(message)
  ) {
    return new CliError(EXIT_USAGE, "validation-error", message);
  }

  return new CliError(EXIT_ERROR, "error", message);
}
