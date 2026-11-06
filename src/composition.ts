import { defaultTreeAdapter, parseFragment, serialize, serializeOuter, type DefaultTreeAdapterTypes } from "parse5";
import * as csstree from "css-tree";

export type Composition = { html: string; css: string };
export type SectionVariant = { id: string; name: string; html?: string; css: string };
export type ElementChange =
  | { kind: "text"; value: string }
  | { kind: "html"; html: string }
  | { kind: "attributes"; values: Record<string, string | null> }
  | { kind: "style"; values: Record<string, string | null> }
  | { kind: "remove" }
  | { kind: "insert"; where: "before" | "after" | "start" | "end"; html: string };
export type ElementInfo = {
  node: string;
  tag: string;
  text: string;
  html: string;
  attributes: Record<string, string>;
  style: Record<string, string>;
  ancestors: { node: string; tag: string; label: string }[];
};

type Element = DefaultTreeAdapterTypes.Element;
type Parent = DefaultTreeAdapterTypes.ParentNode;
type Child = DefaultTreeAdapterTypes.ChildNode;
type Fragment = DefaultTreeAdapterTypes.DocumentFragment;
type Attribute = Element["attrs"][number];
type AssetMapper = (src: string) => Promise<string>;
const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_HTML = 16_000_000;
const MAX_CSS = 40_000;
const HTML_TAGS: Record<string, true> = Object.fromEntries("a abbr address article aside b bdi bdo blockquote br button caption cite code col colgroup data dd del details dfn dialog div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i img ins kbd label li main mark menu meter nav ol p picture pre progress q rp rt ruby s samp section small source span strong sub summary sup table tbody td th thead time tr u ul var video audio track wbr".split(" ").map((name) => [name, true]));
const SVG_TAGS: Record<string, true> = Object.fromEntries("svg a circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter g image line linearGradient marker mask metadata path pattern polygon polyline radialGradient rect stop symbol text textPath title tspan use view".split(" ").map((name) => [name, true]));
const RESERVED_ATTRS: Record<string, true> = Object.fromEntries("contenteditable srcdoc is autofocus form formaction action ping srcset imagesrcset popover popovertarget popovertargetaction command commandfor data-section-id data-hero data-c data-edit data-item data-before data-fill data-section-field data-section-item".split(" ").map((name) => [name, true]));
const EDITOR_CLASSES: Record<string, true> = Object.fromEntries("hov drag section-selected element-selected element-hover ed-bar".split(" ").map((name) => [name, true]));
const URL_ATTRS: Record<string, true> = Object.fromEntries("href src poster cite background longdesc".split(" ").map((name) => [name, true]));
const SVG_STYLE_ATTRS: Record<string, true> = Object.fromEntries("fill stroke filter clip-path mask marker marker-start marker-mid marker-end cursor".split(" ").map((name) => [name, true]));
const IDREF_ATTRS: Record<string, true> = Object.fromEntries("for headers aria-labelledby aria-describedby aria-controls aria-owns aria-activedescendant aria-details aria-errormessage".split(" ").map((name) => [name, true]));
const ANIMATION_WORDS: Record<string, true> = Object.fromEntries("none initial inherit unset revert revert-layer linear ease ease-in ease-out ease-in-out step-start step-end infinite normal reverse alternate alternate-reverse forwards backwards both running paused auto replace add accumulate".split(" ").map((name) => [name, true]));
const CSS_WIDE_WORDS: Record<string, true> = { none: true, initial: true, inherit: true, unset: true, revert: true, "revert-layer": true };
const IMAGE_MEDIA: Record<string, true> = Object.fromEntries("image/png image/jpeg image/gif image/webp image/avif image/bmp image/x-icon image/svg+xml".split(" ").map((name) => [name, true]));
const WRAPPER_DISPLAYS: Record<string, true> = Object.fromEntries("block flow-root inline-block flex inline-flex grid inline-grid table inline-table list-item none".split(" ").map((name) => [name, true]));
const VOID_TAGS: Record<string, true> = Object.fromEntries("br col hr img source track wbr".split(" ").map((name) => [name, true]));

function isElement(node: DefaultTreeAdapterTypes.Node): node is Element {
  return "tagName" in node;
}

function elements(parent: Parent): Element[] {
  const result: Element[] = [];
  const stack: DefaultTreeAdapterTypes.Node[] = [...parent.childNodes].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if (!isElement(node)) continue;
    result.push(node);
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
  return result;
}

function getAttr(element: Element, name: string): string | undefined {
  return element.attrs.find((attr) => attrName(attr) === name)?.value;
}

function attrName(attr: Attribute): string {
  return attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
}

function setAttr(element: Element, name: string, value: string | null): void {
  const index = element.attrs.findIndex((attr) => attrName(attr).toLowerCase() === name.toLowerCase());
  if (value === null) {
    if (index !== -1) element.attrs.splice(index, 1);
  } else if (index !== -1) {
    element.attrs[index]!.value = value;
  } else if (name === "xlink:href") {
    element.attrs.push({ name: "href", prefix: "xlink", namespace: "http://www.w3.org/1999/xlink", value });
  } else {
    element.attrs.push({ name, value });
  }
}

function setChildren(parent: Parent, children: Child[]): void {
  parent.childNodes = children;
  for (const child of children) child.parentNode = parent;
}

function assertMarkup(html: unknown): asserts html is string {
  if (typeof html !== "string") throw new Error("Composition HTML must be a string.");
  if (html.length > MAX_HTML) throw new Error("Composition HTML exceeds the 16 million character limit.");
}

function assertCss(css: unknown): asserts css is string {
  if (typeof css !== "string") throw new Error("Composition CSS must be a string.");
  if (css.length > MAX_CSS) throw new Error("Composition CSS exceeds the 40,000 character limit.");
}

function hex(value: string): string {
  return Array.from(value, (char) => char.codePointAt(0)!.toString(16)).join("_");
}

function unhex(value: string): string | null {
  if (!value || !/^[0-9a-f]+(?:_[0-9a-f]+)*$/.test(value)) return null;
  const codes = value.split("_").map((part) => Number.parseInt(part, 16));
  if (codes.some((code) => code > 0x10ffff)) return null;
  return codes.map((code) => String.fromCodePoint(code)).join("");
}

function originalName(value: string, kind: "id" | "animation" | "disclosure"): string {
  const marker = `--${kind}-`;
  if (!value.startsWith("dth-")) return value;
  const index = value.indexOf(marker, 4);
  if (index === -1 || unhex(value.slice(4, index)) === null) return value;
  return unhex(value.slice(index + marker.length)) ?? value;
}

function namespaced(value: string, scopeId: string, kind: "id" | "animation" | "disclosure" = "id"): string {
  return `dth-${hex(scopeId)}--${kind}-${hex(originalName(value, kind))}`;
}

function validateScope(scopeId: string): void {
  if (typeof scopeId !== "string" || !scopeId || scopeId.length > 512) throw new Error("A nonempty section scope ID is required.");
}

function reservedAttribute(name: string): boolean {
  return Object.hasOwn(RESERVED_ATTRS, name) || name.startsWith("data-editor") || name.startsWith("data-dither") || name.startsWith("data-section-");
}

function safeUrl(value: string, asset: boolean): boolean {
  let compact = "";
  for (const char of value.trim()) {
    const code = char.charCodeAt(0);
    if (code > 32 && code !== 127) compact += char;
  }
  if (!compact) return true;
  try {
    const url = new URL(compact, "https://dithered.invalid/");
    if (url.protocol === "https:" || url.protocol === "http:") return true;
    if (!asset) return url.protocol === "mailto:" || url.protocol === "tel:";
    if (url.protocol === "file:") return true;
    if (url.protocol !== "data:") return false;
    const media = compact.slice(5, compact.indexOf(",") === -1 ? undefined : compact.indexOf(",")).split(";")[0]!.toLowerCase();
    return Object.hasOwn(IMAGE_MEDIA, media);
  } catch {
    return false;
  }
}

function parseCss(source: string, context = "stylesheet"): csstree.CssNode {
  try {
    return csstree.parse(source, { context, parseCustomProperty: true, onParseError(error) { throw error; } });
  } catch (error) {
    throw new Error(`Invalid CSS: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function cssOutput(ast: csstree.CssNode): string {
  // A style element is HTML raw text, including when the CSS token is a string.
  return csstree.generate(ast).replaceAll("</", "\\3c /");
}

function validateValue(ast: csstree.CssNode, scopeId?: string): void {
  csstree.walk(ast, function(node) {
    if (node.type === "Raw") throw new Error("Unsupported or malformed CSS; use parsed CSS declarations and selectors.");
    if (node.type === "Function") {
      const name = csstree.ident.decode(node.name).toLowerCase();
      if (name === "expression" || name === "-moz-binding") throw new Error(`Unsafe CSS function: ${name}.`);
      if (name === "url") throw new Error("CSS URLs must use a literal url() source.");
    }
    if (node.type === "Url") {
      node.value = node.value.trim();
      if (!safeUrl(node.value, true)) throw new Error("CSS contains an unsafe URL.");
      if (scopeId && node.value.startsWith("#")) node.value = `#${namespaced(fragmentTarget(node.value.slice(1)), scopeId)}`;
    }
    if (node.type === "String" && this.function?.type === "Function") {
      const name = csstree.ident.decode(this.function.name).toLowerCase();
      if ((name === "image-set" || name === "-webkit-image-set") && !safeUrl(node.value, true)) throw new Error("CSS image-set contains an unsafe URL.");
    }
  });
}

function animationNames(declaration: csstree.Declaration, rename: (name: string) => string): void {
  const property = csstree.ident.decode(declaration.property).toLowerCase();
  if (!["animation", "animation-name", "-webkit-animation", "-webkit-animation-name"].includes(property)) return;
  const nameOnly = property.endsWith("animation-name");
  csstree.walk(declaration.value, function(node) {
    if (node.type === "Function") {
      const name = csstree.ident.decode(node.name).toLowerCase();
      if (["var", "env", "attr"].includes(name)) throw new Error("Animation names must be literal so they can be isolated to this section.");
      return this.skip;
    }
    if (node.type === "Identifier") {
      const name = csstree.ident.decode(node.name);
      if (!Object.hasOwn(nameOnly ? CSS_WIDE_WORDS : ANIMATION_WORDS, name.toLowerCase())) node.name = csstree.ident.encode(rename(name));
    } else if (node.type === "String") {
      node.value = rename(node.value);
    }
  });
}

function validateDeclaration(declaration: csstree.Declaration, scopeId?: string): void {
  const property = csstree.ident.decode(declaration.property).toLowerCase();
  if ((property.startsWith("--") ? property.length === 2 : !/^-?[a-zA-Z][a-zA-Z0-9-]*$/.test(property)) || property === "behavior" || property === "-moz-binding") throw new Error(`Unsupported CSS property: ${declaration.property}.`);
  validateValue(declaration.value, scopeId);
  if (scopeId) animationNames(declaration, (name) => namespaced(name, scopeId, "animation"));
}

function declarations(source: string, scopeId?: string, sanitize = false): csstree.DeclarationList {
  let ast: csstree.CssNode;
  try {
    ast = parseCss(source, "declarationList");
  } catch (error) {
    if (sanitize) return { type: "DeclarationList", children: new csstree.List() };
    throw error;
  }
  if (ast.type !== "DeclarationList") throw new Error("Expected CSS declarations.");
  ast.children.forEach((node, item, list) => {
    try {
      if (node.type !== "Declaration") throw new Error("Inline styles must contain declarations only.");
      validateDeclaration(node, scopeId);
    } catch (error) {
      if (!sanitize) throw error;
      list.remove(item);
    }
  });
  return ast;
}

function cleanAttributes(element: Element, scopeId: string): void {
  element.attrs = element.attrs.filter((attr) => {
    const name = attrName(attr).toLowerCase();
    if (name.startsWith("on") || reservedAttribute(name) || name === "xml:base" || name === "xmlns" || name.startsWith("xmlns:")) return false;
    if (attr.namespace && attr.prefix !== "xlink" && attr.prefix !== "xml") return false;
    if (attr.prefix === "xlink" && attr.name !== "href") return false;
    if (name === "class") {
      attr.value = attr.value.split(/\s+/).filter((value) => value && !Object.hasOwn(EDITOR_CLASSES, value) && !value.startsWith("dither-editor") && !value.startsWith("dither-element")).join(" ");
      return !!attr.value;
    }
    if (name === "style") {
      attr.value = cssOutput(declarations(attr.value, scopeId, true));
      return !!attr.value;
    }
    if (Object.hasOwn(URL_ATTRS, attr.name.toLowerCase())) {
      attr.value = attr.value.trim();
      const asset = attr.name.toLowerCase() !== "href" || element.tagName === "image" || element.tagName === "feImage";
      if (!safeUrl(attr.value, asset)) return false;
      if (element.namespaceURI === SVG_NS && element.tagName === "use" && !attr.value.startsWith("#")) return false;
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
    if (name) setAttr(element, "name", namespaced(name, scopeId, "disclosure"));
  }
  if (getAttr(element, "target") === "_blank") {
    const rel = new Set((getAttr(element, "rel") ?? "").split(/\s+/).filter(Boolean));
    rel.add("noopener");
    rel.add("noreferrer");
    setAttr(element, "rel", [...rel].join(" "));
  }
}

function sanitizeFragment(fragment: Fragment, scopeId: string): Element[] {
  const parents: Parent[] = [fragment];
  while (parents.length) {
    const parent = parents.pop()!;
    setChildren(parent, parent.childNodes.filter((child) => {
      if (!isElement(child)) return child.nodeName === "#text";
      const allowed = child.namespaceURI === HTML_NS ? Object.hasOwn(HTML_TAGS, child.tagName) : child.namespaceURI === SVG_NS && Object.hasOwn(SVG_TAGS, child.tagName);
      if (!allowed) return false;
      cleanAttributes(child, scopeId);
      parents.push(child);
      return true;
    }));
  }
  return elements(fragment);
}

function fragmentTarget(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function rewriteCssReferences(ast: csstree.CssNode, rename: (id: string) => string): void {
  csstree.walk(ast, (node) => {
    if (node.type === "Url" && node.value.trim().startsWith("#")) node.value = `#${rename(fragmentTarget(node.value.trim().slice(1)))}`;
    if (node.type === "IdSelector") node.name = csstree.ident.encode(rename(csstree.ident.decode(node.name)));
    if (node.type === "AttributeSelector" && csstree.ident.decode(node.name.name).toLowerCase() === "id" && node.value) {
      if (node.matcher !== "=") throw new Error("Use #id, [id], or an exact [id=\"name\"] selector for namespaced element IDs.");
      node.value = { type: "String", value: rename(node.value.type === "String" ? node.value.value : csstree.ident.decode(node.value.name)) };
    }
  });
}

function rewriteMarkupReferences(all: Element[], rename: (id: string, required: boolean) => string): void {
  for (const element of all) {
    for (const attr of element.attrs) {
      const name = attrName(attr).toLowerCase();
      if (attr.name.toLowerCase() === "href" && attr.value.startsWith("#")) {
        const target = fragmentTarget(attr.value.slice(1));
        const replacement = rename(target, element.namespaceURI === SVG_NS);
        if (replacement !== target || element.namespaceURI === SVG_NS) attr.value = `#${replacement}`;
      } else if (Object.hasOwn(IDREF_ATTRS, name)) {
        attr.value = attr.value.split(/\s+/).filter(Boolean).map((target) => rename(target, true)).join(" ");
      } else if (name === "style" || (element.namespaceURI === SVG_NS && Object.hasOwn(SVG_STYLE_ATTRS, name))) {
        const ast = name === "style" ? declarations(attr.value) : parseCss(attr.value, "value");
        rewriteCssReferences(ast, (target) => rename(target, true));
        attr.value = cssOutput(ast);
      }
    }
  }
}

function prepareReplacement(replacement: Fragment, current: Fragment, scopeId: string, replaced?: Parent): void {
  const all = sanitizeFragment(replacement, scopeId);
  const excluded = new Set<DefaultTreeAdapterTypes.Node>(replaced ? elements(replaced) : []);
  if (replaced) excluded.add(replaced);
  const surviving = elements(current).filter((element) => !excluded.has(element));
  const nodeIds = new Set(surviving.map((element) => getAttr(element, "data-node-id")).filter((id): id is string => id !== undefined));
  assignIdentities(all, scopeId, nodeIds);
  const existing = new Set(surviving.map((element) => getAttr(element, "id")).filter((id): id is string => id !== undefined));
  const reserved = new Set([...existing, ...all.map((element) => getAttr(element, "id")).filter((id): id is string => id !== undefined)]);
  const renames = new Map<string, string>();
  for (const element of all) {
    const id = getAttr(element, "id");
    if (!id || !existing.has(id)) continue;
    const original = originalName(id, "id");
    let suffix = 2;
    let replacementId: string;
    do { replacementId = namespaced(`${original}--copy${suffix++}`, scopeId); } while (reserved.has(replacementId));
    reserved.add(replacementId);
    renames.set(id, replacementId);
    setAttr(element, "id", replacementId);
  }
  if (renames.size) rewriteMarkupReferences(all, (target, required) => renames.get(target) ?? (required ? renames.get(namespaced(target, scopeId)) : undefined) ?? target);
}

function assignIdentities(all: Element[], scopeId: string, survivingIds: ReadonlySet<string> = new Set()): void {
  const reserved = new Set([...survivingIds, ...all.map((element) => getAttr(element, "data-node-id")).filter((value): value is string => !!value && value !== "root" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value))]);
  const used = new Set(survivingIds);
  const ids = new Map<string, string>();
  const scopedIds = new Set<string>();
  let next = 1;
  for (const element of all) {
    let node = getAttr(element, "data-node-id");
    if (!node || !reserved.has(node) || used.has(node)) {
      do { node = `n${next++}`; } while (reserved.has(node) || used.has(node));
    }
    used.add(node);
    setAttr(element, "data-node-id", node);
    const id = getAttr(element, "id");
    if (id !== undefined) {
      const original = originalName(id, "id");
      let unique = original;
      let suffix = 2;
      while (scopedIds.has(namespaced(unique, scopeId))) unique = `${original}--${suffix++}`;
      const scoped = namespaced(unique, scopeId);
      if (!ids.has(id)) ids.set(id, scoped);
      if (!ids.has(scoped)) ids.set(scoped, scoped);
      scopedIds.add(scoped);
      setAttr(element, "id", scoped);
    }
  }
  rewriteMarkupReferences(all, (target, required) => ids.get(target) ?? (required ? namespaced(target, scopeId) : target));
}

export function normalizeMarkup(html: string, scopeId: string): string {
  assertMarkup(html);
  validateScope(scopeId);
  const fragment = parseFragment(html);
  const all = sanitizeFragment(fragment, scopeId);
  assignIdentities(all, scopeId);
  return serialize(fragment);
}

function findElement(fragment: Fragment, node: string): Element | undefined {
  return elements(fragment).find((element) => getAttr(element, "data-node-id") === node);
}

function textContent(parent: Parent): string {
  const result: string[] = [];
  const stack: DefaultTreeAdapterTypes.Node[] = [...parent.childNodes].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if (node.nodeName === "#text" && "value" in node) result.push(node.value);
    else if (isElement(node)) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
  return result.join("");
}

function fragmentFor(html: string, context?: Parent): Fragment {
  assertMarkup(html);
  return context && isElement(context) ? parseFragment(context, html, {}) : parseFragment(html);
}

export function editMarkup(html: string, scopeId: string, node: string, change: ElementChange): string {
  const fragment = parseFragment(normalizeMarkup(html, scopeId));
  const target = node === "root" ? fragment : findElement(fragment, node);
  if (!target) throw new Error(`Element '${node}' no longer exists in this section.`);
  const element = isElement(target) ? target : null;
  switch (change.kind) {
    case "text": {
      if (element?.namespaceURI === HTML_NS && Object.hasOwn(VOID_TAGS, element.tagName)) throw new Error(`The ${element.tagName} element has no text content. Edit its attributes or replace its HTML instead.`);
      if (typeof change.value !== "string") throw new Error("Element text must be a string.");
      setChildren(target, [defaultTreeAdapter.createTextNode(change.value)]);
      break;
    }
    case "html": {
      const replacement = fragmentFor(change.html, element?.parentNode ?? undefined);
      prepareReplacement(replacement, fragment, scopeId, target);
      if (!element) setChildren(fragment, replacement.childNodes);
      else {
        const parent = element.parentNode!;
        const index = parent.childNodes.indexOf(element);
        setChildren(parent, [...parent.childNodes.slice(0, index), ...replacement.childNodes, ...parent.childNodes.slice(index + 1)]);
      }
      break;
    }
    case "remove": {
      if (!element) setChildren(fragment, []);
      else defaultTreeAdapter.detachNode(element);
      break;
    }
    case "insert": {
      if (!["before", "after", "start", "end"].includes(change.where)) throw new Error("Insert location must be before, after, start, or end.");
      const outside = change.where === "before" || change.where === "after";
      if (outside && !element) throw new Error("The section root only supports insertion at start or end.");
      if (!outside && element?.namespaceURI === HTML_NS && Object.hasOwn(VOID_TAGS, element.tagName)) throw new Error(`The ${element.tagName} element cannot contain children. Insert before or after it instead.`);
      const parent = outside ? element!.parentNode! : target;
      const replacement = fragmentFor(change.html, parent);
      prepareReplacement(replacement, fragment, scopeId);
      const index = outside ? parent.childNodes.indexOf(element!) + (change.where === "after" ? 1 : 0) : change.where === "start" ? 0 : parent.childNodes.length;
      setChildren(parent, [...parent.childNodes.slice(0, index), ...replacement.childNodes, ...parent.childNodes.slice(index)]);
      break;
    }
    case "attributes": {
      if (!element) throw new Error("The section wrapper is owned by the page; edit its local CSS instead.");
      for (const [authoredName, value] of Object.entries(change.values)) {
        const name = authoredName.toLowerCase();
        if (!/^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/.test(name) || name === "data-node-id" || name === "data-content-key" || reservedAttribute(name) || name.startsWith("on") || name === "xml:base" || name === "xmlns" || (name.includes(":") && !["xlink:href", "xml:lang", "xml:space"].includes(name))) throw new Error(`Attribute '${authoredName}' is reserved or invalid.`);
        if (value !== null && typeof value !== "string") throw new Error("Attribute values must be strings or null.");
        if (value !== null && Object.hasOwn(URL_ATTRS, name === "xlink:href" ? "href" : name) && !safeUrl(value, name !== "href" || element.tagName === "image" || element.tagName === "feImage")) throw new Error(`Attribute '${authoredName}' contains an unsafe URL.`);
        setAttr(element, name, name === "style" && value !== null ? cssOutput(declarations(value, scopeId)) : value);
      }
      break;
    }
    case "style": {
      if (!element) throw new Error("Use section CSS with :scope to style the section root.");
      const ast = declarations(getAttr(element, "style") ?? "");
      for (const [property, value] of Object.entries(change.values)) {
        const key = styleProperty(property);
        ast.children.forEach((declaration, item, list) => {
          if (declaration.type === "Declaration" && styleProperty(declaration.property) === key) list.remove(item);
        });
        if (value === null) continue;
        const declaration = styleDeclaration(property, value, scopeId);
        ast.children.appendData(declaration);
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
  if (!target) return null;
  const attributes: Record<string, string> = Object.create(null);
  const style: Record<string, string> = Object.create(null);
  const ancestors: ElementInfo["ancestors"] = [];
  if (isElement(target)) {
    for (const attr of target.attrs) attributes[attrName(attr)] = attr.value;
    declarations(getAttr(target, "style") ?? "").children.forEach((declaration) => {
      if (declaration.type === "Declaration") style[declaration.property] = `${csstree.generate(declaration.value)}${declaration.important ? " !important" : ""}`;
    });
    let parent = target.parentNode;
    while (parent && isElement(parent)) {
      ancestors.unshift({ node: getAttr(parent, "data-node-id")!, tag: parent.tagName, label: `${parent.tagName}${getAttr(parent, "class") ? `.${getAttr(parent, "class")!.split(/\s+/)[0]}` : ""}` });
      parent = parent.parentNode;
    }
    ancestors.unshift({ node: "root", tag: "root", label: "Section" });
  }
  return { node, tag: isElement(target) ? target.tagName : "root", text: textContent(target), html: isElement(target) ? serializeOuter(target) : serialize(target), attributes, style, ancestors };
}

function scopeSelector(selector: csstree.Selector, scopeId: string, root: string): { selector: csstree.Selector; matchesRoot: boolean } {
  let scopeCount = 0;
  rewriteCssReferences(selector, (id) => namespaced(id, scopeId));
  csstree.walk(selector, (node) => {
    if (node.type === "Raw" || node.type === "NestingSelector") throw new Error("Nested or unsupported selectors are not supported; write explicit section-local selectors.");
    if (node.type === "Combinator" && ![" ", ">", "+", "~"].includes(node.name)) throw new Error("Unsupported CSS selector combinator.");
    if (node.type === "PseudoClassSelector" && csstree.ident.decode(node.name).toLowerCase() === "scope") scopeCount++;
    if (node.type === "PseudoElementSelector" && ["slotted", "part"].includes(csstree.ident.decode(node.name).toLowerCase())) throw new Error("Shadow/global pseudo-elements are not section-local selectors.");
  });
  const children = selector.children.toArray();
  const first = children[0];
  const leadingScope = first?.type === "PseudoClassSelector" && csstree.ident.decode(first.name).toLowerCase() === "scope" && !first.children;
  if (scopeCount && (!leadingScope || scopeCount !== 1)) throw new Error(":scope must appear once, at the start of a selector, outside selector functions.");
  if (first?.type === "Combinator") throw new Error("Start relative selectors with :scope, for example :scope > .item.");
  let matchesRoot = false;
  if (leadingScope) {
    const combinator = children.find((child) => child.type === "Combinator");
    if (combinator?.type === "Combinator" && (combinator.name === "+" || combinator.name === "~" || combinator.name === "||")) throw new Error(":scope cannot select siblings outside its section. Target a descendant instead.");
    matchesRoot = !combinator && !children.some((child) => child.type === "PseudoElementSelector");
    const attribute = (parseCss(root, "selector") as csstree.Selector).children.first!;
    selector.children.forEach((child, item, list) => {
      if (child === first) list.replace(item, csstree.List.createItem(attribute));
    });
  }
  const scoped = leadingScope ? csstree.generate(selector) : `${root} ${csstree.generate(selector)}`;
  return { selector: parseCss(scoped, "selector") as csstree.Selector, matchesRoot };
}

export function scopeCss(css: string, scopeId: string): string {
  assertCss(css);
  validateScope(scopeId);
  const ast = parseCss(css);
  if (ast.type !== "StyleSheet") throw new Error("Expected a CSS stylesheet.");
  validateValue(ast);
  const root = `[data-section-id=${csstree.string.encode(scopeId)}]`;
  function rules(children: csstree.List<csstree.CssNode>, frames = false): void {
    children.forEach((node) => {
      if (node.type === "Rule") {
        if (node.prelude.type !== "SelectorList") throw new Error("CSS rules must have parsed selectors.");
        let matchesRoot = false;
        if (!frames) {
          node.prelude.children.forEach((selector, item, list) => {
            if (selector.type !== "Selector") throw new Error("Unsupported CSS selector.");
            const scoped = scopeSelector(selector, scopeId, root);
            matchesRoot ||= scoped.matchesRoot;
            list.replace(item, csstree.List.createItem(scoped.selector));
          });
        } else {
          node.prelude.children.forEach((selector) => {
            if (selector.type !== "Selector" || selector.children.size !== 1) throw new Error("Keyframe selectors must be from, to, or a percentage.");
            const step = selector.children.first!;
            if (!(step.type === "Percentage" && Number(step.value) >= 0 && Number(step.value) <= 100) && !(step.type === "TypeSelector" && ["from", "to"].includes(csstree.ident.decode(step.name).toLowerCase()))) throw new Error("Keyframe selectors must be from, to, or a percentage between 0 and 100.");
          });
        }
        node.block.children.forEach((declaration) => {
          if (declaration.type !== "Declaration") throw new Error("Nested CSS rules are not supported; use explicit selectors or media queries.");
          validateDeclaration(declaration, scopeId);
          if (matchesRoot || frames) {
            const property = csstree.ident.decode(declaration.property).toLowerCase();
            const value = csstree.generate(declaration.value).toLowerCase();
            if (matchesRoot && (property === "all" || (!scopeId.startsWith("page:") && property === "position" && value !== "relative") || (property === "isolation" && value !== "isolate") || (!scopeId.startsWith("page:") && property === "contain" && value !== "layout paint" && value !== "paint layout"))) throw new Error(`The section wrapper's '${property}' is protected for layout and paint isolation; apply it to a child instead.`);
            if (property === "display" && !Object.hasOwn(WRAPPER_DISPLAYS, value)) throw new Error("The section wrapper and its animations need a literal boxed display (block, flex, grid, or similar), not contents/inline/inherited display.");
          }
        });
      } else if (node.type === "Atrule") {
        const name = csstree.ident.decode(node.name).toLowerCase();
        if (!node.block || !node.prelude) throw new Error(`Unsupported global CSS rule: @${name}.`);
        if (name === "media" || name === "supports") {
          if (frames) throw new Error("Media/supports rules cannot be nested inside keyframes.");
          rules(node.block.children);
        } else if (name === "keyframes" || name === "-webkit-keyframes") {
          if (frames || node.prelude.type !== "AtrulePrelude" || node.prelude.children.size !== 1) throw new Error("A keyframes rule must have one literal animation name.");
          const identifier = node.prelude.children.first!;
          if (identifier.type === "Identifier") identifier.name = namespaced(csstree.ident.decode(identifier.name), scopeId, "animation");
          else if (identifier.type === "String") identifier.value = namespaced(identifier.value, scopeId, "animation");
          else throw new Error("Keyframes require a literal name.");
          rules(node.block.children, true);
        } else {
          throw new Error(`@${name} is not section-local. Use local selectors, @media, @supports, or namespaced @keyframes.`);
        }
      } else {
        throw new Error("Unsupported CSS outside a style rule.");
      }
    });
  }
  rules(ast.children);
  const boundary = scopeId.startsWith("page:") ? "isolation:isolate!important" : "position:relative!important;isolation:isolate!important;contain:layout paint!important";
  return `${cssOutput(ast)}\n${root.replaceAll("</", "\\3c /")}{${boundary}}`;
}

export function cleanComposition(value: unknown, scopeId: string): Composition {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("A composition must contain HTML and CSS strings.");
  const composition = value as Partial<Composition>;
  assertMarkup(composition.html);
  assertCss(composition.css);
  scopeCss(composition.css, scopeId);
  return { html: normalizeMarkup(composition.html, scopeId), css: composition.css };
}

function styleProperty(property: string): string {
  const decoded = csstree.ident.decode(property);
  return decoded.startsWith("--") ? decoded : decoded.toLowerCase();
}

function styleDeclaration(property: string, value: string, scopeId?: string): csstree.Declaration {
  if (typeof value !== "string" || !value.trim()) throw new Error("Style values must be nonempty strings; use null to remove a declaration.");
  const ast = declarations(`${property}:${value}`, scopeId);
  const declaration = ast.children.first;
  if (ast.children.size !== 1 || declaration?.type !== "Declaration" || styleProperty(declaration.property) !== styleProperty(property)) throw new Error(`Style '${property}' must contain exactly one declaration value.`);
  return declaration;
}

function bareRootSelector(selector: csstree.CssNode): boolean {
  if (selector.type !== "Selector" || selector.children.size !== 1) return false;
  const first = selector.children.first!;
  return first.type === "PseudoClassSelector" && csstree.ident.decode(first.name).toLowerCase() === "scope" && !first.children;
}

export function readRootStyle(css: string): Record<string, string> {
  assertCss(css);
  const ast = parseCss(css);
  if (ast.type !== "StyleSheet") throw new Error("Expected a CSS stylesheet.");
  validateValue(ast);
  const result: Record<string, string> = Object.create(null);
  const important = new Set<string>();
  ast.children.forEach((node) => {
    if (node.type !== "Rule" || node.prelude.type !== "SelectorList" || !node.prelude.children.toArray().some(bareRootSelector)) return;
    node.block.children.forEach((declaration) => {
      if (declaration.type !== "Declaration") throw new Error("Root styles must contain declarations only.");
      const property = styleProperty(declaration.property);
      if (important.has(property) && !declaration.important) return;
      if (declaration.important) important.add(property);
      result[property] = `${cssOutput(declaration.value)}${declaration.important ? " !important" : ""}`;
    });
  });
  return result;
}

export function editRootStyle(css: string, scopeId: string, values: Record<string, string | null>): string {
  scopeCss(css, scopeId);
  const ast = parseCss(css);
  if (ast.type !== "StyleSheet") throw new Error("Expected a CSS stylesheet.");
  const updates = new Map<string, csstree.Declaration | null>();
  for (const [property, value] of Object.entries(values)) updates.set(styleProperty(property), value === null ? null : styleDeclaration(property, value));
  const children: csstree.CssNode[] = [];
  ast.children.forEach((node) => {
    if (node.type !== "Rule" || node.prelude.type !== "SelectorList") { children.push(node); return; }
    const rootSelectors = node.prelude.children.toArray().filter(bareRootSelector);
    if (!rootSelectors.length) { children.push(node); return; }
    const otherSelectors = node.prelude.children.toArray().filter((selector) => !bareRootSelector(selector));
    const remaining = node.block.children.toArray().filter((declaration) => declaration.type !== "Declaration" || !updates.has(styleProperty(declaration.property)));
    if (otherSelectors.length) {
      node.prelude.children = new csstree.List<csstree.CssNode>().fromArray(otherSelectors);
      children.push(node);
    }
    if (remaining.length) children.push({
      type: "Rule",
      prelude: { type: "SelectorList", children: new csstree.List<csstree.CssNode>().fromArray(rootSelectors) },
      block: { type: "Block", children: new csstree.List<csstree.CssNode>().fromArray(remaining) },
    });
  });
  const overrides = [...updates.values()].filter((declaration): declaration is csstree.Declaration => declaration !== null);
  if (overrides.length) children.push({
    type: "Rule",
    prelude: parseCss(":scope", "selectorList") as csstree.SelectorList,
    block: { type: "Block", children: new csstree.List<csstree.CssNode>().fromArray(overrides) },
  });
  ast.children = new csstree.List<csstree.CssNode>().fromArray(children);
  const result = cssOutput(ast);
  scopeCss(result, scopeId);
  return result;
}

export function instantiateComposition(composition: Composition, instanceId: string, scopeId: string): Composition {
  if (typeof instanceId !== "string" || !instanceId || instanceId.length > 512) throw new Error("A component instance requires a nonempty unique ID.");
  const clean = cleanComposition(composition, scopeId);
  const fragment = parseFragment(clean.html);
  const all = elements(fragment);
  const ids = new Map<string, string>();
  const authoredIds = new Map<string, string>();
  for (const element of all) {
    if (element.namespaceURI === HTML_NS && element.tagName === "details") {
      const name = getAttr(element, "name");
      if (name) setAttr(element, "name", `${instanceId}--${originalName(name, "disclosure")}`);
    }
    const id = getAttr(element, "id");
    if (id === undefined) continue;
    const original = originalName(id, "id");
    const replacement = `${instanceId}--${original}`;
    authoredIds.set(original, replacement);
    ids.set(id, replacement);
    setAttr(element, "id", replacement);
  }
  rewriteMarkupReferences(all, (target, required) => ids.get(target) ?? (required ? authoredIds.get(originalName(target, "id")) ?? `${instanceId}--${originalName(target, "id")}` : target));
  const renameAnimation = (name: string): string => `${instanceId}--${originalName(name, "animation")}`;
  for (const element of all) {
    const style = getAttr(element, "style");
    if (!style) continue;
    const ast = declarations(style);
    ast.children.forEach((node) => { if (node.type === "Declaration") animationNames(node, renameAnimation); });
    setAttr(element, "style", cssOutput(ast));
  }
  const css = parseCss(clean.css);
  rewriteCssReferences(css, (target) => ids.get(target) ?? authoredIds.get(originalName(target, "id")) ?? `${instanceId}--${originalName(target, "id")}`);
  csstree.walk(css, (node) => {
    if (node.type === "Declaration") animationNames(node, renameAnimation);
    if (node.type === "Atrule" && ["keyframes", "-webkit-keyframes"].includes(csstree.ident.decode(node.name).toLowerCase()) && node.prelude?.type === "AtrulePrelude") {
      const name = node.prelude.children.first;
      if (name?.type === "Identifier") name.name = csstree.ident.encode(renameAnimation(csstree.ident.decode(name.name)));
      else if (name?.type === "String") name.value = renameAnimation(name.value);
    }
  });
  return cleanComposition({ html: serialize(fragment), css: cssOutput(css) }, scopeId);
}

function contentSlots(fragment: Fragment): Map<string, Element> {
  const slots = new Map<string, Element>();
  for (const element of elements(fragment)) {
    const key = getAttr(element, "data-content-key");
    if (key === undefined) continue;
    if (!key.trim()) throw new Error("Variant content keys cannot be empty.");
    if (slots.has(key)) throw new Error(`Content key '${key}' is duplicated; each slot must be unique.`);
    let parent = element.parentNode;
    while (parent && isElement(parent)) {
      if (getAttr(parent, "data-content-key") !== undefined) throw new Error(`Content key '${key}' overlaps another content slot. Keep slot hosts separate.`);
      parent = parent.parentNode;
    }
    slots.set(key, element);
  }
  return slots;
}

function hasUnownedContent(fragment: Fragment, slots: Map<string, Element>): boolean {
  const hosts = new Set(slots.values());
  const stack: Child[] = [...fragment.childNodes];
  while (stack.length) {
    const node = stack.pop()!;
    if (!isElement(node)) {
      if (node.nodeName === "#text" && "value" in node && node.value.trim()) return true;
      continue;
    }
    if (hosts.has(node)) continue;
    if (["img", "svg", "video", "audio", "source", "track", "meter", "progress"].includes(node.tagName) || ["href", "title", "alt", "aria-label", "aria-description", "datetime", "value"].some((name) => !!getAttr(node, name))) return true;
    if (node.namespaceURI === SVG_NS) return true;
    const style = getAttr(node, "style");
    if (style) {
      let image = false;
      csstree.walk(declarations(style), (child) => { if (child.type === "Url") image = true; });
      if (image) return true;
    }
    for (const child of node.childNodes) stack.push(child);
  }
  return false;
}

export function applyCompositionVariant(current: Composition, variant: SectionVariant, scopeId: string): Composition {
  assertMarkup(current.html);
  assertCss(variant.css);
  scopeCss(variant.css, scopeId);
  if (variant.html === undefined) return { html: current.html, css: variant.css };
  const source = parseFragment(normalizeMarkup(current.html, scopeId));
  const template = parseFragment(normalizeMarkup(variant.html, scopeId));
  const sourceSlots = contentSlots(source);
  const templateSlots = contentSlots(template);
  if (!hasUnownedContent(source, new Map())) return { html: serialize(template), css: variant.css };
  if (hasUnownedContent(source, sourceSlots)) throw new Error("This variant would discard unkeyed content. Add unique data-content-key hosts, or save/apply a CSS-only layout to preserve everything.");
  const sourceElements = elements(source);
  const sourceSet = new Set(sourceElements);
  const sourceTargets = new Map(sourceElements.flatMap((element) => {
    const id = getAttr(element, "id");
    return id === undefined ? [] : [[id, element] as const];
  }));
  const inheritedIds = new Set<Element>();
  const attributeCopies: { source: Element; destination: Element; names: string[] }[] = [];
  for (const [key, sourceHost] of sourceSlots) {
    const destination = templateSlots.get(key);
    if (!destination) throw new Error(`The variant has no '${key}' content slot. Choose a compatible variant or a CSS-only layout.`);
    const sourceMedia = sourceHost.namespaceURI === SVG_NS || ["img", "video", "audio", "source", "track"].includes(sourceHost.tagName);
    const destinationMedia = destination.namespaceURI === SVG_NS || ["img", "video", "audio", "source", "track"].includes(destination.tagName);
    const linked = getAttr(sourceHost, "href") !== undefined || getAttr(sourceHost, "xlink:href") !== undefined;
    if (destination.namespaceURI === HTML_NS && Object.hasOwn(VOID_TAGS, destination.tagName) && sourceHost.childNodes.length) throw new Error(`Content slot '${key}' needs a container that can preserve its content.`);
    if (destinationMedia && (sourceHost.tagName !== destination.tagName || sourceHost.namespaceURI !== destination.namespaceURI)) throw new Error(`Content slot '${key}' changes media type and cannot preserve its content.`);
    if ((sourceMedia && !destinationMedia) || (linked && destination.tagName !== "a")) {
      if (destination.namespaceURI !== HTML_NS || Object.hasOwn(VOID_TAGS, destination.tagName)) throw new Error(`Content slot '${key}' needs a container that can preserve its media or link.`);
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
    const contentAttributes = sourceHost.namespaceURI === SVG_NS
      ? sourceHost.attrs.map(attrName).filter((name) => !["id", "class", "data-node-id", "data-content-key"].includes(name))
      : ["src", "alt", "href", "xlink:href", "poster", "title", "aria-label", "aria-description", ...Object.keys(IDREF_ATTRS), "width", "height", "controls", "loop", "muted", "autoplay", "preload", "datetime", "value"];
    attributeCopies.push({ source: sourceHost, destination, names: contentAttributes });
  }
  // Only the merged tree reserves identities: discarded defaults cannot collide
  // with accepted content, and destination IDs remain aligned with variant CSS.
  const finalElements = elements(template);
  const survivingSource = finalElements.filter((element) => sourceSet.has(element));
  const copiedIds = new Set([...survivingSource, ...inheritedIds]);
  const existing = new Set(finalElements.filter((element) => !copiedIds.has(element)).map((element) => getAttr(element, "id")).filter((id): id is string => id !== undefined));
  const reserved = new Set(finalElements.map((element) => getAttr(element, "id")).filter((id): id is string => id !== undefined));
  for (const element of finalElements) {
    if (!copiedIds.has(element)) continue;
    const id = getAttr(element, "id");
    if (id === undefined) continue;
    if (existing.has(id)) {
      const original = originalName(id, "id");
      let suffix = 2;
      let replacementId: string;
      do { replacementId = namespaced(`${original}--copy${suffix++}`, scopeId); } while (reserved.has(replacementId));
      reserved.add(replacementId);
      setAttr(element, "id", replacementId);
    }
    existing.add(getAttr(element, "id")!);
  }
  const nodeIds = new Set(finalElements.filter((element) => !sourceSet.has(element)).map((element) => getAttr(element, "data-node-id")).filter((id): id is string => id !== undefined));
  assignIdentities(survivingSource, scopeId, nodeIds);
  const finalSet = new Set(finalElements);
  const references = new Map([...sourceTargets].filter(([, target]) => finalSet.has(target)).map(([id, target]) => [id, getAttr(target, "id")!] as const));
  rewriteMarkupReferences(sourceElements, (target, required) => references.get(target) ?? (required ? references.get(namespaced(target, scopeId)) : undefined) ?? target);
  for (const { source: sourceHost, destination, names } of attributeCopies) {
    for (const name of names) {
      const sourceValue = getAttr(sourceHost, name);
      if (sourceValue !== undefined) setAttr(destination, name, sourceValue);
      else if (["src", "alt", "href", "xlink:href", "poster", "title"].includes(name)) setAttr(destination, name, null);
    }
  }
  return { html: normalizeMarkup(serialize(template), scopeId), css: variant.css };
}

function localAsset(source: string): boolean {
  const value = source.trim().toLowerCase();
  return !!value && !value.startsWith("#") && !value.startsWith("//") && !value.startsWith("http:") && !value.startsWith("https:") && !value.startsWith("data:");
}

async function mappedAsset(source: string, mapper: AssetMapper): Promise<string> {
  if (!safeUrl(source, true)) throw new Error(`Unsafe image/CSS asset URL: ${source.slice(0, 80)}.`);
  if (!localAsset(source)) return source;
  const result = await mapper(source);
  if (typeof result !== "string" || !result || !safeUrl(result, true)) throw new Error("The asset mapper returned an invalid or unsafe image URL.");
  return result;
}

async function mapCssTree(ast: csstree.CssNode, mapper: AssetMapper): Promise<void> {
  validateValue(ast);
  const pending: Promise<void>[] = [];
  csstree.walk(ast, function(node) {
    if (node.type === "Url") pending.push(mappedAsset(node.value, mapper).then((value) => { node.value = value; }));
    if (node.type === "String" && this.function?.type === "Function") {
      const name = csstree.ident.decode(this.function.name).toLowerCase();
      if (name === "image-set" || name === "-webkit-image-set") pending.push(mappedAsset(node.value, mapper).then((value) => { node.value = value; }));
    }
  });
  await Promise.all(pending);
}

export async function mapMarkupAssets(html: string, mapper: AssetMapper): Promise<string> {
  assertMarkup(html);
  const fragment = parseFragment(html);
  const pending: Promise<void>[] = [];
  for (const element of elements(fragment)) {
    for (const attr of element.attrs) {
      if ((element.tagName === "img" && attr.name === "src") || ((element.tagName === "image" || element.tagName === "feImage") && attr.name === "href")) {
        pending.push(mappedAsset(attr.value, mapper).then((value) => { attr.value = value; }));
      } else if (attr.name === "style") {
        const ast = declarations(attr.value);
        pending.push(mapCssTree(ast, mapper).then(() => { attr.value = cssOutput(ast); }));
      } else if (element.namespaceURI === SVG_NS && Object.hasOwn(SVG_STYLE_ATTRS, attr.name.toLowerCase())) {
        const ast = parseCss(attr.value, "value");
        pending.push(mapCssTree(ast, mapper).then(() => { attr.value = cssOutput(ast); }));
      }
    }
  }
  await Promise.all(pending);
  return serialize(fragment);
}

export async function mapCssAssets(css: string, mapper: AssetMapper): Promise<string> {
  assertCss(css);
  const ast = parseCss(css);
  await mapCssTree(ast, mapper);
  return cssOutput(ast);
}
