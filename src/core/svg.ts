type Size = { readonly width: number; readonly height: number };

const LONG_SIDE = 1024;

const DEFAULT_SIZE: Size = { width: 300, height: 150 };

const PIXELS_PER_UNIT: Readonly<Record<string, number>> = {
  px: 1,
  pt: 96 / 72,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
};

const PROLOG_OR_ROOT =
  /\s+|\xEF\xBB\xBF|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\]\s*)?>|(<(?:[\w.-]+:)?svg(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>)/gy;

const ATTRIBUTE = /\s([^\s=/>"']+)\s*=\s*("[^"]*"|'[^']*')/g;

const LENGTH = /^\s*\+?((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|pt|pc|mm|cm|in)?\s*$/i;

function rootTag(source: string): { tag: string; start: number } | null {
  for (const match of source.matchAll(PROLOG_OR_ROOT)) {
    if (match[1]) {
      return { tag: match[1], start: match.index };
    }
  }

  return null;
}

function absolutePixels(length: string | undefined): number | null {
  const match = LENGTH.exec(length ?? "");
  const pixels = Number(match?.[1]) * (PIXELS_PER_UNIT[match?.[2]?.toLowerCase() ?? "px"] ?? 1);
  return Number.isFinite(pixels) && pixels > 0 ? pixels : null;
}

function viewBoxSize(viewBox: string | undefined): Size | null {
  const numbers = (viewBox ?? "")
    .trim()
    .split(/\s*,\s*|\s+/)
    .map(Number);
  const [, , width = 0, height = 0] = numbers;
  return numbers.length === 4 && numbers.every(Number.isFinite) && width > 0 && height > 0
    ? { width, height }
    : null;
}

export function sizeSvg(source: string): string {
  const root = rootTag(source);
  if (!root) {
    return source;
  }

  const { tag, start } = root;
  const attributes = new Map(
    Array.from(tag.matchAll(ATTRIBUTE), ([, name, quoted = ""]) => [name, quoted.slice(1, -1)]),
  );
  const width = absolutePixels(attributes.get("width"));
  const height = absolutePixels(attributes.get("height"));
  const explicit = width && height ? { width, height } : null;
  const viewBox = viewBoxSize(attributes.get("viewBox"));
  const natural = explicit ?? viewBox ?? DEFAULT_SIZE;
  const enlarge = LONG_SIDE / Math.max(natural.width, natural.height);

  if (explicit && enlarge <= 1 && Math.min(explicit.width, explicit.height) >= 1) {
    return source;
  }

  const scale = explicit ? Math.max(1, enlarge) : enlarge;
  const side = (length: number): string => String(Math.max(1, Math.round(length * scale)));
  const written: Record<string, string> = {
    width: side(natural.width),
    height: side(natural.height),
    ...(viewBox ? {} : { viewBox: `0 0 ${natural.width} ${natural.height}` }),
  };
  const added = Object.entries(written).map(([name, value]) => ` ${name}="${value}"`);
  const sized = tag
    .replace(ATTRIBUTE, (attribute, name: string) =>
      Object.hasOwn(written, name) ? "" : attribute,
    )
    .replace(/^<[^\s/>]+/, (opening) => opening + added.join(""));

  return source.slice(0, start) + sized + source.slice(start + tag.length);
}
