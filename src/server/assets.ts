import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, resolve } from "node:path";
import { generate, parse, walk } from "css-tree";
import {
  type Composition,
  type ElementChange,
  type LandingPatch,
  mapCssAssets,
  mapMarkupAssets,
  type SectionOperation,
  type SectionVariant,
  type VariantOperation,
} from "../core/landing/index.ts";
import { type FetchImageOptions, fetchImageSource } from "../core/media.ts";
import { ValidationError } from "../core/safety.ts";
import type { SetLandingInput } from "../core/studio-model.ts";
import { isPlainRecord, validateSetLandingInput } from "../core/studio-validation.ts";
import { withNodeSsrfGuard } from "./net-fetch.ts";

export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

export const MAX_LOGO_BYTES = 20 * 1024 * 1024;

export const MAX_LANDING_ASSET_BYTES = Math.round(2.5 * 1024 * 1024);

export type LoadedAsset = {
  readonly data: string;
  readonly mime: string;
  readonly name: string;
};

const IMAGE_MIME: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
};

export function resolveLocalSourcePath(source: string, cwd = process.cwd()): string {
  const expanded = source.replace(/^~(?=\/)/, homedir());
  return isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
}

export async function loadImageAsset(
  source: string,
  maxBytes: number,
  options: FetchImageOptions = {},
): Promise<LoadedAsset> {
  if (/^https?:/i.test(source)) {
    const { blob, name } = await fetchImageSource(source, maxBytes, withNodeSsrfGuard(options));
    const data = Buffer.from(await blob.arrayBuffer()).toString("base64");
    return { data, mime: blob.type, name };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(source)) {
    throw new Error("Use an HTTP(S) URL or a local image file path.");
  }

  const file = resolveLocalSourcePath(source);
  const mime = IMAGE_MIME[extname(file).toLowerCase()];

  if (!mime) {
    throw new Error(`Unsupported image type: ${extname(file) || "no extension"}.`);
  }

  const info = await stat(file);
  if (info.size > maxBytes) {
    throw new Error(`Image is over ${maxBytes / (1024 * 1024)} MB.`);
  }

  const bytes = await readFile(file);
  if (bytes.byteLength > maxBytes) {
    throw new Error(`Image is over ${maxBytes / (1024 * 1024)} MB.`);
  }

  return { data: bytes.toString("base64"), mime, name: basename(file) };
}

async function inlineLocalFile(source: string | undefined): Promise<string | undefined> {
  if (!source || /^(data:|https?:\/\/)/i.test(source)) {
    return source;
  }

  const file = resolveLocalSourcePath(source);
  const mime = IMAGE_MIME[extname(file).toLowerCase()];

  if (!mime) {
    throw new Error(`Unsupported image type for ${source}.`);
  }

  const info = await stat(file);
  if (info.size > MAX_LANDING_ASSET_BYTES) {
    throw new Error(`${basename(file)} is over 2.5 MB; resize it first.`);
  }

  const bytes = await readFile(file);
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

async function inlineAsset(source: string): Promise<string> {
  return (await inlineLocalFile(source)) ?? source;
}

async function inlineComposition(value: Composition): Promise<Composition> {
  const [html, css] = await Promise.all([
    mapMarkupAssets(value.html, inlineAsset),
    mapCssAssets(value.css, inlineAsset),
  ]);
  return { html, css };
}

async function inlineVariant(value: SectionVariant): Promise<SectionVariant> {
  const [html, css] = await Promise.all([
    value.html === undefined ? undefined : mapMarkupAssets(value.html, inlineAsset),
    mapCssAssets(value.css, inlineAsset),
  ]);

  return { ...value, ...(html === undefined ? {} : { html }), css };
}

async function inlineStyle(style: string): Promise<string> {
  const declarations = parse(style, { context: "declarationList" });
  const mapped = await mapCssAssets(`:scope{${generate(declarations)}}`, inlineAsset);
  const result: string[] = [];

  walk(parse(mapped), {
    visit: "Declaration",
    enter(node) {
      result.push(generate(node));
    },
  });

  return result.join(";");
}

async function inlineElementChange(change: ElementChange): Promise<ElementChange> {
  if (change.kind === "html" || change.kind === "insert") {
    return { ...change, html: await mapMarkupAssets(change.html, inlineAsset) };
  }

  if (change.kind === "attributes") {
    const entries = await Promise.all(
      Object.entries(change.values).map(async ([key, value]) => {
        if (value === null) {
          return [key, value] as const;
        }
        if (key.toLowerCase() === "src") {
          return [key, await inlineAsset(value)] as const;
        }
        if (key.toLowerCase() === "style") {
          return [key, await inlineStyle(value)] as const;
        }
        return [key, value] as const;
      }),
    );

    return { ...change, values: Object.fromEntries(entries) };
  }

  if (change.kind === "style") {
    const entries = await Promise.all(
      Object.entries(change.values).map(async ([key, value]) => {
        if (value === null) {
          return [key, value] as const;
        }
        const mapped = await mapCssAssets(`:scope{${key}:${value}}`, inlineAsset);
        let result = value;

        walk(parse(mapped), {
          visit: "Declaration",
          enter(node) {
            if (node.property === key) {
              result = `${generate(node.value)}${node.important ? " !important" : ""}`;
            }
          },
        });

        return [key, result] as const;
      }),
    );

    return { ...change, values: Object.fromEntries(entries) };
  }

  return change;
}

async function inlineSection<T extends { image?: string; composition?: Composition }>(
  section: T,
): Promise<T> {
  return {
    ...section,
    ...(section.image === undefined ? {} : { image: await inlineLocalFile(section.image) }),
    ...(section.composition === undefined
      ? {}
      : { composition: await inlineComposition(section.composition) }),
  };
}

async function inlineSectionOperation(operation: SectionOperation): Promise<SectionOperation> {
  if ((operation.op === "add" || operation.op === "edit") && operation.patch) {
    return { ...operation, patch: await inlineSection(operation.patch) };
  }

  if (operation.op === "compose") {
    const [html, css] = await Promise.all([
      mapMarkupAssets(operation.html, inlineAsset),
      operation.css === undefined ? undefined : mapCssAssets(operation.css, inlineAsset),
    ]);
    return { ...operation, html, ...(css === undefined ? {} : { css }) };
  }

  if (operation.op === "element") {
    return { ...operation, change: await inlineElementChange(operation.change) };
  }

  return operation;
}

async function inlineLandingPatch(patch: LandingPatch): Promise<LandingPatch> {
  if (patch.sections !== undefined && !Array.isArray(patch.sections)) {
    throw new ValidationError("patch.sections must be an array.");
  }

  if (patch.regions !== undefined && !isPlainRecord(patch.regions)) {
    throw new ValidationError("patch.regions must be an object.");
  }

  if (patch.sectionVariants !== undefined && !Array.isArray(patch.sectionVariants)) {
    throw new ValidationError("patch.sectionVariants must be an array.");
  }

  const [sections, regions, sectionVariants] = await Promise.all([
    patch.sections === undefined ? undefined : Promise.all(patch.sections.map(inlineSection)),
    patch.regions === undefined
      ? undefined
      : Promise.all(
          Object.entries(patch.regions).map(async ([id, value]) => {
            return [id, value === undefined ? undefined : await inlineComposition(value)] as const;
          }),
        ),
    patch.sectionVariants === undefined
      ? undefined
      : Promise.all(patch.sectionVariants.map(inlineVariant)),
  ]);

  return {
    ...patch,
    ...(sections === undefined ? {} : { sections }),
    ...(regions === undefined ? {} : { regions: Object.fromEntries(regions) }),
    ...(sectionVariants === undefined ? {} : { sectionVariants }),
  };
}

async function inlineVariantOperation(operation: VariantOperation): Promise<VariantOperation> {
  if (operation.op === "save") {
    if (!isPlainRecord(operation.variant)) {
      throw new ValidationError("Variant save operation requires a variant object.");
    }

    return { ...operation, variant: await inlineVariant(operation.variant) };
  }

  return operation;
}

export async function inlineLandingUpdateInput(input: SetLandingInput): Promise<SetLandingInput> {
  validateSetLandingInput(input);

  const [patch, sections, variants] = await Promise.all([
    input.patch === undefined ? undefined : inlineLandingPatch(input.patch),
    input.sections === undefined
      ? undefined
      : Promise.all(input.sections.map(inlineSectionOperation)),
    input.variants === undefined
      ? undefined
      : Promise.all(input.variants.map(inlineVariantOperation)),
  ]);

  return {
    ...input,
    ...(patch === undefined ? {} : { patch }),
    ...(sections === undefined ? {} : { sections }),
    ...(variants === undefined ? {} : { variants }),
  };
}
