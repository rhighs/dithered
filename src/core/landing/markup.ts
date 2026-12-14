import * as csstree from "css-tree";
import { defaultTreeAdapter, parseFragment, serialize, serializeOuter } from "parse5";
import { defined } from "../safety.ts";
import { styleDeclaration, styleProperty } from "./css-scope.ts";
import { cssOutput, declarations } from "./css-values.ts";
import { cleanComposition, normalizeMarkup, prepareReplacement } from "./markup-sanitize.ts";
import {
  attrName,
  findElement,
  fragmentFor,
  getAttr,
  HTML_NS,
  isElement,
  reservedAttribute,
  setAttr,
  setChildren,
  textContent,
  URL_ATTRS,
  VOID_TAGS,
} from "./markup-tree.ts";
import type { ElementChange, ElementInfo } from "./schema.ts";
import { safeUrl } from "./scope-identity.ts";

export { cleanComposition, normalizeMarkup };

export function editMarkup(
  html: string,
  scopeId: string,
  node: string,
  change: ElementChange,
): string {
  const fragment = parseFragment(normalizeMarkup(html, scopeId));
  const target = node === "root" ? fragment : findElement(fragment, node);

  if (!target) {
    throw new Error(`Element '${node}' no longer exists in this section.`);
  }

  const element = isElement(target) ? target : null;

  switch (change.kind) {
    case "text": {
      if (element?.namespaceURI === HTML_NS && Object.hasOwn(VOID_TAGS, element.tagName)) {
        throw new Error(
          `The ${element.tagName} element has no text content. Edit its attributes or replace its HTML instead.`,
        );
      }

      if (typeof change.value !== "string") {
        throw new Error("Element text must be a string.");
      }

      setChildren(target, [defaultTreeAdapter.createTextNode(change.value)]);
      break;
    }

    case "html": {
      const replacement = fragmentFor(change.html, element?.parentNode ?? undefined);
      prepareReplacement(replacement, fragment, scopeId, target);

      if (!element) {
        setChildren(fragment, replacement.childNodes);
      } else {
        const parent = defined(element.parentNode, "element parent node");
        const index = parent.childNodes.indexOf(element);
        setChildren(parent, [
          ...parent.childNodes.slice(0, index),
          ...replacement.childNodes,
          ...parent.childNodes.slice(index + 1),
        ]);
      }
      break;
    }

    case "remove": {
      if (!element) {
        setChildren(fragment, []);
      } else {
        defaultTreeAdapter.detachNode(element);
      }
      break;
    }

    case "insert": {
      if (!["before", "after", "start", "end"].includes(change.where)) {
        throw new Error("Insert location must be before, after, start, or end.");
      }

      const outside = change.where === "before" || change.where === "after";
      if (outside && !element) {
        throw new Error("The section root only supports insertion at start or end.");
      }

      if (
        !outside &&
        element?.namespaceURI === HTML_NS &&
        Object.hasOwn(VOID_TAGS, element.tagName)
      ) {
        throw new Error(
          `The ${element.tagName} element cannot contain children. Insert before or after it instead.`,
        );
      }

      const parent = outside
        ? defined(defined(element, "sibling insert target").parentNode, "sibling insert parent")
        : target;
      const replacement = fragmentFor(change.html, parent);
      prepareReplacement(replacement, fragment, scopeId);
      const index = outside
        ? parent.childNodes.indexOf(defined(element, "sibling insert index target")) +
          (change.where === "after" ? 1 : 0)
        : change.where === "start"
          ? 0
          : parent.childNodes.length;

      setChildren(parent, [
        ...parent.childNodes.slice(0, index),
        ...replacement.childNodes,
        ...parent.childNodes.slice(index),
      ]);
      break;
    }

    case "attributes": {
      if (!element) {
        throw new Error("The section wrapper is owned by the page; edit its local CSS instead.");
      }

      for (const [authoredName, value] of Object.entries(change.values)) {
        const name = authoredName.toLowerCase();
        const disallowed =
          !/^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/.test(name) ||
          name === "data-node-id" ||
          name === "data-content-key" ||
          reservedAttribute(name) ||
          name.startsWith("on") ||
          name === "xml:base" ||
          name === "xmlns" ||
          (name.includes(":") && !["xlink:href", "xml:lang", "xml:space"].includes(name));

        if (disallowed) {
          throw new Error(`Attribute '${authoredName}' is reserved or invalid.`);
        }

        if (value !== null && typeof value !== "string") {
          throw new Error("Attribute values must be strings or null.");
        }

        if (
          value !== null &&
          Object.hasOwn(URL_ATTRS, name === "xlink:href" ? "href" : name) &&
          !safeUrl(
            value,
            name !== "href" || element.tagName === "image" || element.tagName === "feImage",
          )
        ) {
          throw new Error(`Attribute '${authoredName}' contains an unsafe URL.`);
        }

        setAttr(
          element,
          name,
          name === "style" && value !== null ? cssOutput(declarations(value, scopeId)) : value,
        );
      }
      break;
    }

    case "style": {
      if (!element) {
        throw new Error("Use section CSS with :scope to style the section root.");
      }

      const ast = declarations(getAttr(element, "style") ?? "");
      for (const [property, value] of Object.entries(change.values)) {
        const key = styleProperty(property);
        ast.children.forEach((declaration, item, list) => {
          if (declaration.type === "Declaration" && styleProperty(declaration.property) === key) {
            list.remove(item);
          }
        });

        if (value === null) {
          continue;
        }

        ast.children.appendData(styleDeclaration(property, value, scopeId));
      }

      setAttr(element, "style", ast.children.isEmpty ? null : cssOutput(ast));
      break;
    }

    default:
      throw new Error("Unknown element change.");
  }

  return normalizeMarkup(serialize(fragment), scopeId);
}

export function inspectMarkup(html: string, scopeId: string, node: string): ElementInfo | null {
  const fragment = parseFragment(normalizeMarkup(html, scopeId));
  const target = node === "root" ? fragment : findElement(fragment, node);

  if (!target) {
    return null;
  }

  const attributes: Record<string, string> = Object.create(null);
  const style: Record<string, string> = Object.create(null);
  const ancestors: ElementInfo["ancestors"] = [];

  if (isElement(target)) {
    for (const attr of target.attrs) {
      attributes[attrName(attr)] = attr.value;
    }

    declarations(getAttr(target, "style") ?? "").children.forEach((declaration) => {
      if (declaration.type === "Declaration") {
        style[declaration.property] =
          `${csstree.generate(declaration.value)}${declaration.important ? " !important" : ""}`;
      }
    });

    let parent = target.parentNode;
    while (parent && isElement(parent)) {
      const parentClass = getAttr(parent, "class");
      const firstClass = parentClass ? parentClass.split(/\s+/)[0] : undefined;
      ancestors.unshift({
        node: defined(getAttr(parent, "data-node-id"), "ancestor data-node-id"),
        tag: parent.tagName,
        label: `${parent.tagName}${firstClass ? `.${firstClass}` : ""}`,
      });
      parent = parent.parentNode;
    }

    ancestors.unshift({ node: "root", tag: "root", label: "Section" });
  }

  return {
    node,
    tag: isElement(target) ? target.tagName : "root",
    text: textContent(target),
    html: isElement(target) ? serializeOuter(target) : serialize(target),
    attributes,
    style,
    ancestors,
  };
}
