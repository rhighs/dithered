import { bestEffort, defined } from "../safety.ts";

export const MAX_HTML = 16_000_000;

export const MAX_CSS = 40_000;

export const IMAGE_MEDIA: Record<string, true> = Object.fromEntries(
  "image/png image/jpeg image/gif image/webp image/avif image/bmp image/x-icon image/svg+xml"
    .split(" ")
    .map((name) => [name, true]),
);

export const SVG_STYLE_ATTRS: Record<string, true> = Object.fromEntries(
  "fill stroke filter clip-path mask marker marker-start marker-mid marker-end cursor"
    .split(" ")
    .map((name) => [name, true]),
);

export function assertMarkup(html: unknown): asserts html is string {
  if (typeof html !== "string") {
    throw new Error("Composition HTML must be a string.");
  }

  if (html.length > MAX_HTML) {
    throw new Error("Composition HTML exceeds the 16 million character limit.");
  }
}

export function assertCss(css: unknown): asserts css is string {
  if (typeof css !== "string") {
    throw new Error("Composition CSS must be a string.");
  }

  if (css.length > MAX_CSS) {
    throw new Error("Composition CSS exceeds the 40,000 character limit.");
  }
}

export function validateScope(scopeId: string): void {
  if (typeof scopeId !== "string" || !scopeId || scopeId.length > 512) {
    throw new Error("A nonempty section scope ID is required.");
  }
}

export function encodeScopeHex(value: string): string {
  return Array.from(value, (char) =>
    defined(char.codePointAt(0), "unicode code point").toString(16),
  ).join("_");
}

function decodeScopeHex(value: string): string | null {
  if (!value || !/^[0-9a-f]+(?:_[0-9a-f]+)*$/.test(value)) {
    return null;
  }

  const codes = value.split("_").map((part) => Number.parseInt(part, 16));
  if (codes.some((code) => code > 0x10ffff)) {
    return null;
  }

  return codes.map((code) => String.fromCodePoint(code)).join("");
}

export function originalName(value: string, kind: "id" | "animation" | "disclosure"): string {
  const marker = `--${kind}-`;

  if (!value.startsWith("dth-")) {
    return value;
  }

  const index = value.indexOf(marker, 4);
  if (index === -1 || decodeScopeHex(value.slice(4, index)) === null) {
    return value;
  }

  return decodeScopeHex(value.slice(index + marker.length)) ?? value;
}

export function namespaced(
  value: string,
  scopeId: string,
  kind: "id" | "animation" | "disclosure" = "id",
): string {
  return `dth-${encodeScopeHex(scopeId)}--${kind}-${encodeScopeHex(originalName(value, kind))}`;
}

export function fragmentTarget(value: string): string {
  return bestEffort("decode URI fragment identifier", () => decodeURIComponent(value)) ?? value;
}

export function safeUrl(value: string, asset: boolean): boolean {
  let compact = "";

  for (const char of value.trim()) {
    const code = char.charCodeAt(0);
    if (code > 32 && code !== 127) {
      compact += char;
    }
  }

  if (!compact) {
    return true;
  }

  const parsed = bestEffort(
    "parse composition URL",
    () => new URL(compact, "https://dithered.invalid/"),
  );
  if (!parsed) {
    return false;
  }

  if (parsed.protocol === "https:" || parsed.protocol === "http:") {
    return true;
  }

  if (!asset) {
    return parsed.protocol === "mailto:" || parsed.protocol === "tel:";
  }

  if (parsed.protocol === "file:") {
    return true;
  }

  if (parsed.protocol !== "data:") {
    return false;
  }

  const comma = compact.indexOf(",");
  const header = compact.slice(5, comma === -1 ? undefined : comma);
  const media = (header.split(";")[0] ?? "").toLowerCase();
  return Object.hasOwn(IMAGE_MEDIA, media);
}
