import * as Data from "effect/Data";

type Failure = { readonly message: string; readonly cause?: unknown };

export class InvalidInput extends Data.TaggedError("InvalidInput")<Failure> {}

export class MediaError extends Data.TaggedError("MediaError")<Failure> {}

export class RenderError extends Data.TaggedError("RenderError")<Failure> {}

export class EncodeError extends Data.TaggedError("EncodeError")<Failure> {}

export class FileError extends Data.TaggedError("FileError")<
  Failure & { readonly code?: string | undefined }
> {}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
