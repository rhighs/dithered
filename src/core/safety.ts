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
