import * as csstree from "css-tree";
import { parseFragment, serialize } from "parse5";
import {
  animationNames,
  cssOutput,
  declarations,
  parseCss,
  rewriteCssReferences,
} from "./css-values.ts";
import { cleanComposition, rewriteMarkupReferences } from "./markup-sanitize.ts";
import { elements, getAttr, HTML_NS, setAttr } from "./markup-tree.ts";
import type { Composition, Landing, SectionVariant, VariantOperation } from "./schema.ts";
import { originalName } from "./scope-identity.ts";
import { SECTION_ID } from "./validators.ts";

export function instantiateComposition(
  composition: Composition,
  instanceId: string,
  scopeId: string,
): Composition {
  if (typeof instanceId !== "string" || !instanceId || instanceId.length > 512) {
    throw new Error("A component instance requires a nonempty unique ID.");
  }

  const clean = cleanComposition(composition, scopeId);
  const fragment = parseFragment(clean.html);
  const all = elements(fragment);
  const ids = new Map<string, string>();
  const authoredIds = new Map<string, string>();

  for (const element of all) {
    if (element.namespaceURI === HTML_NS && element.tagName === "details") {
      const name = getAttr(element, "name");
      if (name) {
        setAttr(element, "name", `${instanceId}--${originalName(name, "disclosure")}`);
      }
    }

    const id = getAttr(element, "id");
    if (id === undefined) {
      continue;
    }

    const original = originalName(id, "id");
    const replacement = `${instanceId}--${original}`;
    authoredIds.set(original, replacement);
    ids.set(id, replacement);
    setAttr(element, "id", replacement);
  }

  rewriteMarkupReferences(
    all,
    (target, required) =>
      ids.get(target) ??
      (required
        ? (authoredIds.get(originalName(target, "id")) ??
          `${instanceId}--${originalName(target, "id")}`)
        : target),
  );

  const renameAnimation = (name: string): string =>
    `${instanceId}--${originalName(name, "animation")}`;

  for (const element of all) {
    const style = getAttr(element, "style");
    if (!style) {
      continue;
    }

    const ast = declarations(style);
    ast.children.forEach((node) => {
      if (node.type === "Declaration") {
        animationNames(node, renameAnimation);
      }
    });
    setAttr(element, "style", cssOutput(ast));
  }

  const css = parseCss(clean.css);
  rewriteCssReferences(
    css,
    (target) =>
      ids.get(target) ??
      authoredIds.get(originalName(target, "id")) ??
      `${instanceId}--${originalName(target, "id")}`,
  );

  csstree.walk(css, (node) => {
    if (node.type === "Declaration") {
      animationNames(node, renameAnimation);
    }

    if (
      node.type === "Atrule" &&
      ["keyframes", "-webkit-keyframes"].includes(csstree.ident.decode(node.name).toLowerCase()) &&
      node.prelude?.type === "AtrulePrelude"
    ) {
      const name = node.prelude.children.first;
      if (name?.type === "Identifier") {
        name.name = csstree.ident.encode(renameAnimation(csstree.ident.decode(name.name)));
      } else if (name?.type === "String") {
        name.value = renameAnimation(name.value);
      }
    }
  });

  return cleanComposition({ html: serialize(fragment), css: cssOutput(css) }, scopeId);
}

export function cleanVariant(value: SectionVariant): SectionVariant {
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.id !== "string" ||
    !SECTION_ID.test(value.id) ||
    typeof value.name !== "string" ||
    !value.name.trim()
  ) {
    throw new Error("A variant needs an id and a name");
  }

  if (value.html !== undefined && typeof value.html !== "string") {
    throw new Error("Variant HTML must be text");
  }

  const composition = cleanComposition(
    { html: value.html ?? "", css: value.css },
    `variant:${value.id}`,
  );

  return {
    id: value.id,
    name: value.name.slice(0, 120),
    css: composition.css,
    ...(value.html !== undefined ? { html: composition.html } : {}),
  };
}

export function cleanVariants(value: unknown, fallback: SectionVariant[]): SectionVariant[] {
  if (value === undefined) {
    return fallback;
  }

  if (!Array.isArray(value) || value.length > 128) {
    throw new Error("A page can contain up to 128 section variants");
  }

  const seen = new Set<string>();

  return value.map((entry) => {
    const variant = cleanVariant(entry as SectionVariant);
    if (seen.has(variant.id)) {
      throw new Error(`Duplicate variant: ${variant.id}`);
    }
    seen.add(variant.id);
    return variant;
  });
}

export function applyVariantOperation(landing: Landing, operation: VariantOperation): Landing {
  const variants = landing.sectionVariants ?? [];

  if (operation.op === "remove") {
    return {
      ...landing,
      sectionVariants: variants.filter((variant) => variant.id !== operation.id),
    };
  }

  const variant = cleanVariant(operation.variant);
  const index = variants.findIndex((entry) => entry.id === variant.id);

  if (index < 0 && variants.length >= 128) {
    throw new Error("A page can contain up to 128 section variants");
  }

  return {
    ...landing,
    sectionVariants:
      index < 0
        ? [...variants, variant]
        : variants.map((entry, current) => (current === index ? variant : entry)),
  };
}
