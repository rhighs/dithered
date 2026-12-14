import { type DefaultTreeAdapterTypes, parseFragment, serialize } from "parse5";
import { defined } from "../safety.ts";
import { readRootStyle } from "./css-scope.ts";
import { inspectMarkup, normalizeMarkup } from "./markup.ts";
import {
  COMPONENT_REGION,
  COMPONENTS,
  type ComponentId,
  type EditableRoot,
  type ElementInfo,
  type IconNode,
  type Landing,
  type LandingSection,
  SOCIALS,
} from "./schema.ts";
import { isComponent, regionFor, sectionImage } from "./validators.ts";

export function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function iconSvg(node: IconNode, size: number): string {
  const toKebab = (key: string): string =>
    key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
  const parts = node.map(([tag, attrs]) => {
    const serialized = Object.entries(attrs)
      .filter(([key]) => key !== "key")
      .map(([key, value]) => `${toKebab(key)}="${esc(String(value))}"`)
      .join(" ");
    return `<${tag} ${serialized}/>`;
  });

  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" aria-hidden="true">${parts.join("")}</svg>`;
}

export function headlineHtml(text: string): string {
  return esc(text)
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
}

export const PIXEL_MARK =
  '<svg viewBox="0 0 8 8" width="28" height="28" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0z"/><path fill="var(--accent)" d="M5 5h3v3H5z"/></svg>';

function heroChildren(landing: Landing): string {
  const shown = (component: ComponentId): boolean => !landing.hidden.includes(component);
  const eyebrow =
    landing.eyebrow && shown("eyebrow")
      ? `<p class="eyebrow" data-c="eyebrow"><span class="pip"></span><span data-content-key="eyebrow" data-edit="eyebrow">${esc(landing.eyebrow)}</span></p>`
      : "";
  const heading =
    landing.headline && shown("headline")
      ? `<h1 data-content-key="headline" data-c="headline" data-edit="headline">${headlineHtml(landing.headline)}</h1>`
      : "";
  const sub =
    landing.sub && shown("sub")
      ? `<p class="sub" data-content-key="body" data-c="sub" data-edit="sub">${esc(landing.sub)}</p>`
      : "";
  const buttons = shown("ctas")
    ? landing.ctas
        .map((cta, index) =>
          cta.label
            ? `<a class="btn ${cta.kind}" data-content-key="cta:${index}" href="${esc(cta.href)}" data-item="cta:${index}"><span data-edit="cta:${index}">${esc(cta.label)}</span>${cta.kind === "primary" ? ' <span class="arr" aria-hidden="true">↗</span>' : ""}</a>`
            : "",
        )
        .join("")
    : "";
  const ctas = buttons ? `<div class="ctas" data-c="ctas">${buttons}</div>` : "";
  const note =
    landing.note && shown("note")
      ? `<span class="note" data-c="note"><span class="orbit" aria-hidden="true"><i></i></span><span class="type" data-content-key="note" data-edit="note" style="--n:${[...landing.note].length}">${esc(landing.note)}</span></span>`
      : "";
  const actions = ctas || note ? `<div class="act">${ctas}${note}</div>` : "";

  if (landing.layout === "split" || landing.layout === "inset") {
    return `<div class="copy">${eyebrow}${heading}</div><div class="side">${sub}${actions}</div>`;
  }

  if (landing.layout === "poster") {
    const posterActions = ctas ? `<div class="act">${ctas}</div>` : "";
    return `<div class="copy">${eyebrow}${heading}</div><div class="lower">${note || "<span></span>"}<div class="pitch">${sub}${posterActions}</div></div>`;
  }

  if (landing.layout === "stack") {
    return `<div class="copy">${eyebrow}${heading}</div><div class="lower">${sub}${actions}</div>`;
  }

  return `${eyebrow}${heading}${sub}${actions}`;
}

function sectionChildren(section: LandingSection): string {
  const field = (
    key: "headline" | "body",
    value: string,
    tag: string,
    contentKey: string = key,
  ): string =>
    value
      ? `<${tag} class="section-${key}" data-content-key="${contentKey}" data-section-field="${key}">${key === "headline" ? headlineHtml(value) : esc(value)}</${tag}>`
      : "";

  const copy = `<div class="section-copy">${field("headline", section.headline, "h2")}${field("body", section.body, "p")}</div>`;
  const visual = section.image
    ? `<figure class="section-media"><img data-content-key="image" src="${esc(section.image)}" alt="${esc(section.alt)}" loading="lazy" decoding="async"></figure>`
    : "";

  const item = (index: number, tag: string): string => {
    const entry = defined(section.items[index], "section item entry");
    return `<${tag} class="section-column" data-section-item="${index}">${field("headline", entry.headline, tag === "details" ? "summary" : "h3", `item:${index}:headline`)}${field("body", entry.body, "p", `item:${index}:body`)}</${tag}>`;
  };

  if (section.layout === "quote") {
    return `<figure class="section-quotation">${field("headline", section.headline, "blockquote")}${field("body", section.body, "figcaption")}</figure>`;
  }

  if (section.layout === "editorial") {
    return `${field("headline", section.headline, "h2")}<div class="section-prose">${field("body", section.body, "p")}</div>`;
  }

  if (section.layout === "split-reverse") {
    return `${visual}${copy}`;
  }

  if (section.layout === "steps") {
    return `${copy}<ol class="section-step-list">${section.items.map((_, index) => item(index, "li")).join("")}</ol>`;
  }

  if (section.layout === "faq") {
    return `${copy}<div class="section-faq-list">${section.items.map((_, index) => item(index, "details")).join("")}</div>`;
  }

  if (section.layout === "gallery") {
    const slots = [0, 1, 2]
      .map(
        (index) =>
          `<figure class="gallery-slot" aria-label="Gallery image ${index + 1}">${index === 0 && section.image ? `<img data-content-key="image" src="${esc(section.image)}" alt="${esc(section.alt)}" loading="lazy" decoding="async">` : ""}</figure>`,
      )
      .join("");
    return `${copy}<div class="section-gallery-grid">${slots}</div>`;
  }

  const items =
    section.layout === "columns"
      ? `<div class="section-column-grid">${section.items.map((_, index) => item(index, "div")).join("")}</div>`
      : "";

  if (section.layout === "split") {
    return `${copy}${visual}`;
  }

  if (section.layout === "visual") {
    return `${visual}${copy}`;
  }

  return `${copy}${items}`;
}

function headerChildren(landing: Landing): string {
  const image = sectionImage(landing.mark, "");
  const mark =
    landing.mark === "none"
      ? ""
      : landing.mark.trim().startsWith("<svg")
        ? normalizeMarkup(landing.mark, "page:header")
        : image
          ? `<img class="brand-mark" src="${esc(image)}" alt="" decoding="async">`
          : PIXEL_MARK;
  const brand =
    !landing.hidden.includes("brand") && (landing.brand || mark)
      ? `<a class="brand" href="#" data-c="brand">${mark}<span data-content-key="brand" data-edit="brand">${esc(landing.brand)}</span></a>`
      : "<span></span>";
  const nav = !landing.hidden.includes("nav")
    ? landing.nav
        .map((item, index) =>
          item.label
            ? `<a class="pill" data-content-key="nav:${index}" href="${esc(item.href)}" data-item="nav:${index}"><span data-edit="nav:${index}">${esc(item.label)}</span></a>`
            : "",
        )
        .join("")
    : "";

  return `${brand}${nav ? `<nav class="nav" aria-label="Main" data-c="nav">${nav}</nav>` : ""}`;
}

function footerChildren(landing: Landing): string {
  const socials = !landing.hidden.includes("socials")
    ? landing.socials
        .map((social, index) => {
          const def = SOCIALS.find((entry) => entry.id === social.kind);
          if (!def) {
            return "";
          }

          const href =
            social.kind === "email" &&
            social.href &&
            !social.href.startsWith("mailto:") &&
            social.href.includes("@")
              ? `mailto:${social.href}`
              : social.href;

          return `<a class="soc" data-content-key="social:${index}" href="${esc(href)}" aria-label="${def.label}" data-item="social:${index}">${iconSvg(def.icon as IconNode, 18)}</a>`;
        })
        .join("")
    : "";

  const foot =
    landing.footer && !landing.hidden.includes("footer")
      ? `<span class="foot" data-content-key="footer" data-c="footer" data-edit="footer">${esc(landing.footer)}</span>`
      : "<span></span>";

  return `${foot}${socials ? `<nav class="socials" aria-label="Social" data-c="socials">${socials}</nav>` : ""}`;
}

type MarkupElement = DefaultTreeAdapterTypes.Element;

type MarkupParent = DefaultTreeAdapterTypes.ParentNode;

const TRUSTED_ATTRIBUTES: Record<string, true> = {
  "data-c": true,
  "data-edit": true,
  "data-item": true,
  "data-section-field": true,
  "data-section-item": true,
};

function walkElements(parent: MarkupParent, visit: (element: MarkupElement) => void): void {
  for (const child of parent.childNodes) {
    if ("tagName" in child) {
      visit(child);
      walkElements(child, visit);
    }
  }
}

export function generatedMarkup(source: string, id: string, normalized?: string): string {
  const raw = parseFragment(source);
  const trusted = new Map<string, MarkupElement["attrs"]>();
  let sequence = 0;

  walkElements(raw, (element) => {
    const node = `generated-${++sequence}`;
    element.attrs = element.attrs.filter((attribute) => attribute.name !== "data-node-id");
    element.attrs.push({ name: "data-node-id", value: node });

    const component = element.attrs.find((attribute) => attribute.name === "data-c")?.value;
    if (component && isComponent(component)) {
      const className = element.attrs.find((attribute) => attribute.name === "class");
      if (className) {
        className.value += ` landing-part-${component}`;
      } else {
        element.attrs.push({ name: "class", value: `landing-part-${component}` });
      }
    }

    trusted.set(
      node,
      element.attrs.filter((attribute) => TRUSTED_ATTRIBUTES[attribute.name]),
    );
  });

  if (normalized === undefined) {
    return normalizeMarkup(serialize(raw), id);
  }

  const rendered = parseFragment(normalized);
  walkElements(rendered, (element) => {
    const node = element.attrs.find((attribute) => attribute.name === "data-node-id")?.value;
    if (node) {
      element.attrs.push(...(trusted.get(node) ?? []));
    }
  });

  return serialize(rendered);
}

export function ownedMarkup(html: string, id: string): string {
  const root = parseFragment(html);
  const parts = new Map<ComponentId, MarkupElement[]>();

  walkElements(root, (element) => {
    const classes =
      element.attrs.find((attribute) => attribute.name === "class")?.value.split(/\s+/) ?? [];
    const matches = COMPONENTS.filter(
      (component) =>
        classes.includes(`landing-part-${component.id}`) &&
        id === `page:${COMPONENT_REGION[component.id]}`,
    );

    if (matches.length !== 1) {
      return;
    }

    const component = defined(matches[0], "matched landing part").id;
    parts.set(component, [...(parts.get(component) ?? []), element]);
  });

  for (const [component, found] of parts) {
    if (found.length !== 1) {
      continue;
    }

    defined(found[0], "single owned part element").attrs.push({ name: "data-c", value: component });
  }

  return serialize(root);
}

export function generatedSource(landing: Landing, id: string): string {
  const region = regionFor(id);

  if (region === "header") {
    return headerChildren(landing);
  }

  if (region === "hero") {
    return heroChildren(landing);
  }

  if (region === "footer") {
    return footerChildren(landing);
  }

  if (region === "wordmark") {
    return landing.brand ? `<span data-content-key="wordmark">${esc(landing.brand)}</span>` : "";
  }

  if (region === "corner1" || region === "corner2") {
    const text = landing.corners[region === "corner1" ? 0 : 1];
    return text ? `<span data-content-key="${region}">${esc(text)}</span>` : "";
  }

  const section = landing.sections.find((entry) => entry.id === id);
  if (!section) {
    throw new Error(`Unknown section: ${id}`);
  }

  return sectionChildren(section);
}

function rootRevision(html: string, css: string): string {
  let hash = 2166136261;
  const value = `${html.length}:${html}${css.length}:${css}`;

  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }

  return (hash >>> 0).toString(36);
}

export function getEditableRoot(landing: Landing, id: string): EditableRoot {
  const region = regionFor(id);
  const section = region ? undefined : landing.sections.find((entry) => entry.id === id);

  if (!region && !section) {
    throw new Error(`Unknown section: ${id}`);
  }

  const composition = region ? landing.regions?.[region] : section?.composition;
  const html =
    composition !== undefined
      ? normalizeMarkup(composition.html, id)
      : generatedMarkup(generatedSource(landing, id), id);
  const css = composition?.css ?? "";

  return { id, html, css, revision: rootRevision(html, css), generated: composition === undefined };
}

export function inspectEditableElement(
  landing: Landing,
  id: string,
  node: string,
): ElementInfo | null {
  const root = getEditableRoot(landing, id);
  const info = inspectMarkup(root.html, id, node);
  return info && node === "root" ? { ...info, style: readRootStyle(root.css) } : info;
}
