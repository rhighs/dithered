const VALIDATION_ERROR_PATTERN =
  /unknown|invalid|must be|unsupported|required|nothing to undo|out of range|not found|cannot/i;

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export function isValidationError(error: unknown): boolean {
  if (error instanceof ValidationError) {
    return true;
  }

  return error instanceof Error && VALIDATION_ERROR_PATTERN.test(error.message);
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function defined<T>(value: T | null | undefined, reason: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected defined value: ${reason}`);
  }

  return value;
}

export function bestEffort<T>(reason: string, fn: () => T): T | undefined {
  if (reason.trim().length === 0) {
    throw new Error("bestEffort requires a non-empty reason.");
  }

  try {
    return fn();
  } catch {
    return undefined;
  }
}
