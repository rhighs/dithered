import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";
import { defined } from "../safety.ts";
import { assertMarkup } from "./scope-identity.ts";

export type ElementNode = DefaultTreeAdapterTypes.Element;

export type ParentNode = DefaultTreeAdapterTypes.ParentNode;

export type ChildNode = DefaultTreeAdapterTypes.ChildNode;

export type FragmentNode = DefaultTreeAdapterTypes.DocumentFragment;

export type ElementAttribute = ElementNode["attrs"][number];

export const HTML_NS = "http://www.w3.org/1999/xhtml";

export const SVG_NS = "http://www.w3.org/2000/svg";

export const HTML_TAGS: Record<string, true> = Object.fromEntries(
  "a abbr address article aside b bdi bdo blockquote br button caption cite code col colgroup data dd del details dfn dialog div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i img ins kbd label li main mark menu meter nav ol p picture pre progress q rp rt ruby s samp section small source span strong sub summary sup table tbody td th thead time tr u ul var video audio track wbr"
    .split(" ")
    .map((name) => [name, true]),
);

export const SVG_TAGS: Record<string, true> = Object.fromEntries(
  "svg a circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter g image line linearGradient marker mask metadata path pattern polygon polyline radialGradient rect stop symbol text textPath title tspan use view"
    .split(" ")
    .map((name) => [name, true]),
);

export const RESERVED_ATTRS: Record<string, true> = Object.fromEntries(
  "contenteditable srcdoc is autofocus form formaction action ping srcset imagesrcset popover popovertarget popovertargetaction command commandfor data-section-id data-hero data-c data-edit data-item data-before data-fill data-section-field data-section-item"
    .split(" ")
    .map((name) => [name, true]),
);

export const EDITOR_CLASSES: Record<string, true> = Object.fromEntries(
  "hov drag section-selected element-selected element-hover ed-bar"
    .split(" ")
    .map((name) => [name, true]),
);

export const URL_ATTRS: Record<string, true> = Object.fromEntries(
  "href src poster cite background longdesc".split(" ").map((name) => [name, true]),
);

export const IDREF_ATTRS: Record<string, true> = Object.fromEntries(
  "for headers aria-labelledby aria-describedby aria-controls aria-owns aria-activedescendant aria-details aria-errormessage"
    .split(" ")
    .map((name) => [name, true]),
);

export const VOID_TAGS: Record<string, true> = Object.fromEntries(
  "br col hr img source track wbr".split(" ").map((name) => [name, true]),
);

export function reservedAttribute(name: string): boolean {
  return (
    Object.hasOwn(RESERVED_ATTRS, name) ||
    name.startsWith("data-editor") ||
    name.startsWith("data-dither") ||
    name.startsWith("data-section-")
  );
}

export function isElement(node: DefaultTreeAdapterTypes.Node): node is ElementNode {
  return "tagName" in node;
}

export function elements(parent: ParentNode): ElementNode[] {
  const result: ElementNode[] = [];
  const stack: DefaultTreeAdapterTypes.Node[] = [...parent.childNodes].reverse();

  while (stack.length > 0) {
    const node = defined(stack.pop(), "element traversal stack item");
    if (!isElement(node)) {
      continue;
    }

    result.push(node);

    for (let index = node.childNodes.length - 1; index >= 0; index--) {
      stack.push(defined(node.childNodes[index], "element child node"));
    }
  }

  return result;
}

export function attrName(attr: ElementAttribute): string {
  return attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
}

export function getAttr(element: ElementNode, name: string): string | undefined {
  return element.attrs.find((attr) => attrName(attr) === name)?.value;
}

export function setAttr(element: ElementNode, name: string, value: string | null): void {
  const index = element.attrs.findIndex(
    (attr) => attrName(attr).toLowerCase() === name.toLowerCase(),
  );

  if (value === null) {
    if (index !== -1) {
      element.attrs.splice(index, 1);
    }
    return;
  }

  if (index !== -1) {
    defined(element.attrs[index], "existing element attribute").value = value;
  } else if (name === "xlink:href") {
    element.attrs.push({
      name: "href",
      prefix: "xlink",
      namespace: "http://www.w3.org/1999/xlink",
      value,
    });
  } else {
    element.attrs.push({ name, value });
  }
}

export function setChildren(parent: ParentNode, children: ChildNode[]): void {
  parent.childNodes = children;

  for (const child of children) {
    child.parentNode = parent;
  }
}

export function findElement(fragment: FragmentNode, node: string): ElementNode | undefined {
  return elements(fragment).find((element) => getAttr(element, "data-node-id") === node);
}

export function textContent(parent: ParentNode): string {
  const result: string[] = [];
  const stack: DefaultTreeAdapterTypes.Node[] = [...parent.childNodes].reverse();

  while (stack.length > 0) {
    const node = defined(stack.pop(), "text traversal stack item");
    if (node.nodeName === "#text" && "value" in node) {
      result.push(node.value);
    } else if (isElement(node)) {
      for (let index = node.childNodes.length - 1; index >= 0; index--) {
        stack.push(defined(node.childNodes[index], "text child node"));
      }
    }
  }

  return result.join("");
}

export function fragmentFor(html: string, context?: ParentNode): FragmentNode {
  assertMarkup(html);
  return context && isElement(context) ? parseFragment(context, html, {}) : parseFragment(html);
}
