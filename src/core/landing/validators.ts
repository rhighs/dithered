import { COMPONENTS, type ComponentId, REGION_IDS, type RegionId } from "./schema.ts";

export const HEX = /^#[0-9a-fA-F]{6}$/;

export const SECTION_ID = /^[a-zA-Z0-9_-]{1,80}$/;

export function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

export function oneOf<T extends string>(
  list: readonly { id: T }[],
  value: unknown,
  fallback: T,
): T {
  return list.some((entry) => entry.id === value) ? (value as T) : fallback;
}

export function str(value: unknown, fallback: string, max = 2000): string {
  return typeof value === "string" ? value.slice(0, max) : fallback;
}

export function hex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value) ? value : fallback;
}

export function isComponent(value: unknown): value is ComponentId {
  return COMPONENTS.some((component) => component.id === value);
}

export function regionFor(id: string): RegionId | undefined {
  return REGION_IDS.find((region) => id === `page:${region}`);
}

export function isRootId(id: unknown): id is string {
  return typeof id === "string" && (SECTION_ID.test(id) || regionFor(id) !== undefined);
}

export function sectionImage(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }

  if (!value || value.length > 4_000_000) {
    return "";
  }

  if (/^data:image\/[a-zA-Z0-9.+-]+(?:;[^,]*)?,/i.test(value)) {
    return value;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}
