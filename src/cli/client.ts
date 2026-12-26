import {
  type DitheredBackend,
  EngineBackend,
  HttpBackend,
  probeServerHealth,
} from "../server/backend.ts";
import { type CaptureFn, DitheredEngine, type SamplePixelsFn } from "../server/engine.ts";
import { toServerError } from "../server/errors.ts";
import { readPackageVersion } from "../server/http.ts";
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

  const { statusCode, code, message } = toServerError(error);
  if (statusCode === 400 || statusCode === 422) {
    return new CliError(EXIT_USAGE, code, message);
  }

  if ([409, 502, 503, 504].includes(statusCode)) {
    return new CliError(EXIT_SERVER, code, message);
  }

  return new CliError(EXIT_ERROR, code, message);
}
