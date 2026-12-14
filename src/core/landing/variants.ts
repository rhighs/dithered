import * as csstree from "css-tree";
import { parseFragment, serialize } from "parse5";
import { defined } from "../safety.ts";
import { scopeCss } from "./css-scope.ts";
import { declarations } from "./css-values.ts";
import { assignIdentities, normalizeMarkup, rewriteMarkupReferences } from "./markup-sanitize.ts";
import {
  attrName,
  type ChildNode,
  type ElementNode,
  elements,
  type FragmentNode,
  getAttr,
  HTML_NS,
  IDREF_ATTRS,
  isElement,
  SVG_NS,
  setAttr,
  setChildren,
  VOID_TAGS,
} from "./markup-tree.ts";
import type { Composition, SectionVariant } from "./schema.ts";
import { assertCss, assertMarkup, namespaced, originalName } from "./scope-identity.ts";
import {
  applyVariantOperation,
  cleanVariant,
  cleanVariants,
  instantiateComposition,
} from "./variant-library.ts";

export { applyVariantOperation, cleanVariant, cleanVariants, instantiateComposition };

function contentSlots(fragment: FragmentNode): Map<string, ElementNode> {
  const slots = new Map<string, ElementNode>();

  for (const element of elements(fragment)) {
    const key = getAttr(element, "data-content-key");
    if (key === undefined) {
      continue;
    }

    if (!key.trim()) {
      throw new Error("Variant content keys cannot be empty.");
    }

    if (slots.has(key)) {
      throw new Error(`Content key '${key}' is duplicated; each slot must be unique.`);
    }

    let parent = element.parentNode;
    while (parent && isElement(parent)) {
      if (getAttr(parent, "data-content-key") !== undefined) {
        throw new Error(
          `Content key '${key}' overlaps another content slot. Keep slot hosts separate.`,
        );
      }
      parent = parent.parentNode;
    }

    slots.set(key, element);
  }

  return slots;
}

function hasUnownedContent(fragment: FragmentNode, slots: Map<string, ElementNode>): boolean {
  const hosts = new Set(slots.values());
  const stack: ChildNode[] = [...fragment.childNodes];

  while (stack.length > 0) {
    const node = defined(stack.pop(), "unowned content traversal node");
    if (!isElement(node)) {
      if (node.nodeName === "#text" && "value" in node && node.value.trim()) {
        return true;
      }
      continue;
    }

    if (hosts.has(node)) {
      continue;
    }

    const mediaOrInteractive =
      ["img", "svg", "video", "audio", "source", "track", "meter", "progress"].includes(
        node.tagName,
      ) ||
      ["href", "title", "alt", "aria-label", "aria-description", "datetime", "value"].some((name) =>
        Boolean(getAttr(node, name)),
      );

    if (mediaOrInteractive || node.namespaceURI === SVG_NS) {
      return true;
    }

    const style = getAttr(node, "style");
    if (style) {
      let hasImage = false;
      csstree.walk(declarations(style), (child) => {
        if (child.type === "Url") {
          hasImage = true;
        }
      });
      if (hasImage) {
        return true;
      }
    }

    for (const child of node.childNodes) {
      stack.push(child);
    }
  }

  return false;
}

export function applyCompositionVariant(
  current: Composition,
  variant: SectionVariant,
  scopeId: string,
): Composition {
  assertMarkup(current.html);
  assertCss(variant.css);
  scopeCss(variant.css, scopeId);

  if (variant.html === undefined) {
    return { html: current.html, css: variant.css };
  }

  const source = parseFragment(normalizeMarkup(current.html, scopeId));
  const template = parseFragment(normalizeMarkup(variant.html, scopeId));
  const sourceSlots = contentSlots(source);
  const templateSlots = contentSlots(template);

  if (!hasUnownedContent(source, new Map())) {
    return { html: serialize(template), css: variant.css };
  }

  if (hasUnownedContent(source, sourceSlots)) {
    throw new Error(
      "This variant would discard unkeyed content. Add unique data-content-key hosts, or save/apply a CSS-only layout to preserve everything.",
    );
  }

  const sourceElements = elements(source);
  const sourceSet = new Set(sourceElements);
  const sourceTargets = new Map(
    sourceElements.flatMap((element) => {
      const id = getAttr(element, "id");
      return id === undefined ? [] : ([[id, element]] as const);
    }),
  );
  const inheritedIds = new Set<ElementNode>();
  const attributeCopies: { source: ElementNode; destination: ElementNode; names: string[] }[] = [];

  for (const [key, sourceHost] of sourceSlots) {
    const destination = templateSlots.get(key);
    if (!destination) {
      throw new Error(
        `The variant has no '${key}' content slot. Choose a compatible variant or a CSS-only layout.`,
      );
    }

    const sourceMedia =
      sourceHost.namespaceURI === SVG_NS ||
      ["img", "video", "audio", "source", "track"].includes(sourceHost.tagName);
    const destinationMedia =
      destination.namespaceURI === SVG_NS ||
      ["img", "video", "audio", "source", "track"].includes(destination.tagName);
    const linked =
      getAttr(sourceHost, "href") !== undefined || getAttr(sourceHost, "xlink:href") !== undefined;

    if (
      destination.namespaceURI === HTML_NS &&
      Object.hasOwn(VOID_TAGS, destination.tagName) &&
      sourceHost.childNodes.length > 0
    ) {
      throw new Error(`Content slot '${key}' needs a container that can preserve its content.`);
    }

    if (
      destinationMedia &&
      (sourceHost.tagName !== destination.tagName ||
        sourceHost.namespaceURI !== destination.namespaceURI)
    ) {
      throw new Error(`Content slot '${key}' changes media type and cannot preserve its content.`);
    }

    if ((sourceMedia && !destinationMedia) || (linked && destination.tagName !== "a")) {
      if (destination.namespaceURI !== HTML_NS || Object.hasOwn(VOID_TAGS, destination.tagName)) {
        throw new Error(
          `Content slot '${key}' needs a container that can preserve its media or link.`,
        );
      }

      setAttr(sourceHost, "data-content-key", null);
      setChildren(destination, [sourceHost]);
      continue;
    }

    setChildren(destination, sourceHost.childNodes);

    const sourceId = getAttr(sourceHost, "id");
    if (sourceId !== undefined) {
      sourceTargets.set(sourceId, destination);
      if (getAttr(destination, "id") === undefined) {
        setAttr(destination, "id", sourceId);
        inheritedIds.add(destination);
      }
    }

    const contentAttributes =
      sourceHost.namespaceURI === SVG_NS
        ? sourceHost.attrs
            .map(attrName)
            .filter((name) => !["id", "class", "data-node-id", "data-content-key"].includes(name))
        : [
            "src",
            "alt",
            "href",
            "xlink:href",
            "poster",
            "title",
            "aria-label",
            "aria-description",
            ...Object.keys(IDREF_ATTRS),
            "width",
            "height",
            "controls",
            "loop",
            "muted",
            "autoplay",
            "preload",
            "datetime",
            "value",
          ];

    attributeCopies.push({ source: sourceHost, destination, names: contentAttributes });
  }

  const finalElements = elements(template);
  const survivingSource = finalElements.filter((element) => sourceSet.has(element));
  const copiedIds = new Set([...survivingSource, ...inheritedIds]);
  const existing = new Set(
    finalElements
      .filter((element) => !copiedIds.has(element))
      .map((element) => getAttr(element, "id"))
      .filter((id): id is string => id !== undefined),
  );
  const reserved = new Set(
    finalElements
      .map((element) => getAttr(element, "id"))
      .filter((id): id is string => id !== undefined),
  );

  for (const element of finalElements) {
    if (!copiedIds.has(element)) {
      continue;
    }

    const id = getAttr(element, "id");
    if (id === undefined) {
      continue;
    }

    if (existing.has(id)) {
      const original = originalName(id, "id");
      let suffix = 2;
      let replacementId: string;

      do {
        replacementId = namespaced(`${original}--copy${suffix++}`, scopeId);
      } while (reserved.has(replacementId));

      reserved.add(replacementId);
      setAttr(element, "id", replacementId);
    }

    existing.add(defined(getAttr(element, "id"), "resolved element id"));
  }

  const nodeIds = new Set(
    finalElements
      .filter((element) => !sourceSet.has(element))
      .map((element) => getAttr(element, "data-node-id"))
      .filter((id): id is string => id !== undefined),
  );
  assignIdentities(survivingSource, scopeId, nodeIds);

  const finalSet = new Set(finalElements);
  const references = new Map(
    [...sourceTargets]
      .filter(([, target]) => finalSet.has(target))
      .map(([id, target]) => [id, defined(getAttr(target, "id"), "variant reference id")] as const),
  );

  rewriteMarkupReferences(
    sourceElements,
    (target, required) =>
      references.get(target) ??
      (required ? references.get(namespaced(target, scopeId)) : undefined) ??
      target,
  );

  for (const { source: sourceHost, destination, names } of attributeCopies) {
    for (const name of names) {
      const sourceValue = getAttr(sourceHost, name);
      if (sourceValue !== undefined) {
        setAttr(destination, name, sourceValue);
      } else if (["src", "alt", "href", "xlink:href", "poster", "title"].includes(name)) {
        setAttr(destination, name, null);
      }
    }
  }

  return { html: normalizeMarkup(serialize(template), scopeId), css: variant.css };
}
