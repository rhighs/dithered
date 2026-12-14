import { type DefaultTreeAdapterTypes, parseFragment, serialize } from "parse5";
import { defined } from "../safety.ts";
import { scopeCss } from "./css-scope.ts";
import {
  cssOutput,
  declarations,
  parseCss,
  rewriteCssReferences,
  validateValue,
} from "./css-values.ts";
import {
  attrName,
  EDITOR_CLASSES,
  type ElementNode,
  elements,
  type FragmentNode,
  getAttr,
  HTML_NS,
  HTML_TAGS,
  IDREF_ATTRS,
  isElement,
  type ParentNode,
  reservedAttribute,
  SVG_NS,
  SVG_TAGS,
  setAttr,
  setChildren,
  URL_ATTRS,
} from "./markup-tree.ts";
import type { Composition } from "./schema.ts";
import {
  assertCss,
  assertMarkup,
  fragmentTarget,
  namespaced,
  originalName,
  SVG_STYLE_ATTRS,
  safeUrl,
  validateScope,
} from "./scope-identity.ts";

function cleanAttributes(element: ElementNode, scopeId: string): void {
  element.attrs = element.attrs.filter((attr) => {
    const name = attrName(attr).toLowerCase();

    if (
      name.startsWith("on") ||
      reservedAttribute(name) ||
      name === "xml:base" ||
      name === "xmlns" ||
      name.startsWith("xmlns:")
    ) {
      return false;
    }

    if (attr.namespace && attr.prefix !== "xlink" && attr.prefix !== "xml") {
      return false;
    }

    if (attr.prefix === "xlink" && attr.name !== "href") {
      return false;
    }

    if (name === "class") {
      attr.value = attr.value
        .split(/\s+/)
        .filter(
          (value) =>
            value &&
            !Object.hasOwn(EDITOR_CLASSES, value) &&
            !value.startsWith("dither-editor") &&
            !value.startsWith("dither-element"),
        )
        .join(" ");
      return Boolean(attr.value);
    }

    if (name === "style") {
      attr.value = cssOutput(declarations(attr.value, scopeId, true));
      return Boolean(attr.value);
    }

    if (Object.hasOwn(URL_ATTRS, attr.name.toLowerCase())) {
      attr.value = attr.value.trim();
      const asset =
        attr.name.toLowerCase() !== "href" ||
        element.tagName === "image" ||
        element.tagName === "feImage";

      if (!safeUrl(attr.value, asset)) {
        return false;
      }

      if (
        element.namespaceURI === SVG_NS &&
        element.tagName === "use" &&
        !attr.value.startsWith("#")
      ) {
        return false;
      }
    }

    if (element.namespaceURI === SVG_NS && Object.hasOwn(SVG_STYLE_ATTRS, name)) {
      try {
        const value = parseCss(attr.value, "value");
        validateValue(value, scopeId);
        attr.value = cssOutput(value);
      } catch {
        return false;
      }
    }

    return true;
  });

  if (element.namespaceURI === HTML_NS && element.tagName === "details") {
    const name = getAttr(element, "name");
    if (name) {
      setAttr(element, "name", namespaced(name, scopeId, "disclosure"));
    }
  }

  if (getAttr(element, "target") === "_blank") {
    const rel = new Set((getAttr(element, "rel") ?? "").split(/\s+/).filter(Boolean));
    rel.add("noopener");
    rel.add("noreferrer");
    setAttr(element, "rel", [...rel].join(" "));
  }
}

export function sanitizeFragment(fragment: FragmentNode, scopeId: string): ElementNode[] {
  const parents: ParentNode[] = [fragment];

  while (parents.length > 0) {
    const parent = defined(parents.pop(), "sanitize traversal parent");
    setChildren(
      parent,
      parent.childNodes.filter((child) => {
        if (!isElement(child)) {
          return child.nodeName === "#text";
        }

        const allowed =
          child.namespaceURI === HTML_NS
            ? Object.hasOwn(HTML_TAGS, child.tagName)
            : child.namespaceURI === SVG_NS && Object.hasOwn(SVG_TAGS, child.tagName);

        if (!allowed) {
          return false;
        }

        cleanAttributes(child, scopeId);
        parents.push(child);
        return true;
      }),
    );
  }

  return elements(fragment);
}

export function rewriteMarkupReferences(
  all: ElementNode[],
  rename: (id: string, required: boolean) => string,
): void {
  for (const element of all) {
    for (const attr of element.attrs) {
      const name = attrName(attr).toLowerCase();

      if (attr.name.toLowerCase() === "href" && attr.value.startsWith("#")) {
        const target = fragmentTarget(attr.value.slice(1));
        const replacement = rename(target, element.namespaceURI === SVG_NS);
        if (replacement !== target || element.namespaceURI === SVG_NS) {
          attr.value = `#${replacement}`;
        }
      } else if (Object.hasOwn(IDREF_ATTRS, name)) {
        attr.value = attr.value
          .split(/\s+/)
          .filter(Boolean)
          .map((target) => rename(target, true))
          .join(" ");
      } else if (
        name === "style" ||
        (element.namespaceURI === SVG_NS && Object.hasOwn(SVG_STYLE_ATTRS, name))
      ) {
        const ast = name === "style" ? declarations(attr.value) : parseCss(attr.value, "value");
        rewriteCssReferences(ast, (target) => rename(target, true));
        attr.value = cssOutput(ast);
      }
    }
  }
}

export function assignIdentities(
  all: ElementNode[],
  scopeId: string,
  survivingIds: ReadonlySet<string> = new Set(),
): void {
  const reserved = new Set([
    ...survivingIds,
    ...all
      .map((element) => getAttr(element, "data-node-id"))
      .filter(
        (value): value is string =>
          value !== undefined &&
          value.length > 0 &&
          value !== "root" &&
          /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value),
      ),
  ]);
  const used = new Set(survivingIds);
  const ids = new Map<string, string>();
  const scopedIds = new Set<string>();
  let next = 1;

  for (const element of all) {
    let node = getAttr(element, "data-node-id");
    if (!node || !reserved.has(node) || used.has(node)) {
      do {
        node = `n${next++}`;
      } while (reserved.has(node) || used.has(node));
    }

    used.add(node);
    setAttr(element, "data-node-id", node);

    const id = getAttr(element, "id");
    if (id !== undefined) {
      const original = originalName(id, "id");
      let unique = original;
      let suffix = 2;

      while (scopedIds.has(namespaced(unique, scopeId))) {
        unique = `${original}--${suffix++}`;
      }

      const scoped = namespaced(unique, scopeId);
      if (!ids.has(id)) {
        ids.set(id, scoped);
      }
      if (!ids.has(scoped)) {
        ids.set(scoped, scoped);
      }

      scopedIds.add(scoped);
      setAttr(element, "id", scoped);
    }
  }

  rewriteMarkupReferences(
    all,
    (target, required) => ids.get(target) ?? (required ? namespaced(target, scopeId) : target),
  );
}

export function prepareReplacement(
  replacement: FragmentNode,
  current: FragmentNode,
  scopeId: string,
  replaced?: ParentNode,
): void {
  const all = sanitizeFragment(replacement, scopeId);
  const excluded = new Set<DefaultTreeAdapterTypes.Node>(replaced ? elements(replaced) : []);
  if (replaced) {
    excluded.add(replaced);
  }

  const surviving = elements(current).filter((element) => !excluded.has(element));
  const nodeIds = new Set(
    surviving
      .map((element) => getAttr(element, "data-node-id"))
      .filter((id): id is string => id !== undefined),
  );
  assignIdentities(all, scopeId, nodeIds);

  const existing = new Set(
    surviving
      .map((element) => getAttr(element, "id"))
      .filter((id): id is string => id !== undefined),
  );
  const reserved = new Set([
    ...existing,
    ...all.map((element) => getAttr(element, "id")).filter((id): id is string => id !== undefined),
  ]);
  const renames = new Map<string, string>();

  for (const element of all) {
    const id = getAttr(element, "id");
    if (!id || !existing.has(id)) {
      continue;
    }

    const original = originalName(id, "id");
    let suffix = 2;
    let replacementId: string;

    do {
      replacementId = namespaced(`${original}--copy${suffix++}`, scopeId);
    } while (reserved.has(replacementId));

    reserved.add(replacementId);
    renames.set(id, replacementId);
    setAttr(element, "id", replacementId);
  }

  if (renames.size > 0) {
    rewriteMarkupReferences(
      all,
      (target, required) =>
        renames.get(target) ??
        (required ? renames.get(namespaced(target, scopeId)) : undefined) ??
        target,
    );
  }
}

export function normalizeMarkup(html: string, scopeId: string): string {
  assertMarkup(html);
  validateScope(scopeId);
  const fragment = parseFragment(html);
  const all = sanitizeFragment(fragment, scopeId);
  assignIdentities(all, scopeId);
  return serialize(fragment);
}

export function cleanComposition(value: unknown, scopeId: string): Composition {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("A composition must contain HTML and CSS strings.");
  }

  const composition = value as Partial<Composition>;
  assertMarkup(composition.html);
  assertCss(composition.css);
  scopeCss(composition.css, scopeId);
  return { html: normalizeMarkup(composition.html, scopeId), css: composition.css };
}
