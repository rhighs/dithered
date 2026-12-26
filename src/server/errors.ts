import * as Data from "effect/Data";
import { errorMessage, FileError, InvalidInput, MediaError, RenderError } from "../core/errors.ts";

export class ServerError extends Data.TaggedError("ServerError")<{
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly cause?: unknown;
}> {
  constructor(statusCode: number, code: string, message: string, cause?: unknown) {
    super({ statusCode, code, message, cause });
  }
}

const RESPONSES = [
  [InvalidInput, 400, "bad-request"],
  [MediaError, 400, "media-error"],
  [FileError, 500, "file-error"],
  [RenderError, 500, "render-failed"],
] as const;

export function toServerError(error: unknown): ServerError {
  if (error instanceof ServerError) {
    return error;
  }

  const [, statusCode = 500, code = "internal-error"] =
    RESPONSES.find(([type]) => error instanceof type) ?? [];
  return new ServerError(statusCode, code, errorMessage(error), error);
}

export function errnoCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    return typeof error.code === "string" ? error.code : undefined;
  }

  return undefined;
}
