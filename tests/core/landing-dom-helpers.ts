import { parseFragment } from "parse5";
import * as landing from "../../src/core/landing/index.ts";

export type HtmlNode = {
  nodeName: string;
  tagName?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: HtmlNode[];
  value?: string;
};

export function defined<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`missing: ${label}`);
  return value;
}

export function nodes(html: string): HtmlNode[] {
  const found: HtmlNode[] = [];
  function visit(current: HtmlNode): void {
    if (current.tagName) found.push(current);
    current.childNodes?.forEach(visit);
  }
  visit(parseFragment(html) as HtmlNode);
  return found;
}

export function attr(target: HtmlNode | undefined, name: string): string | undefined {
  return target?.attrs?.find((attribute) => attribute.name === name)?.value;
}

export function node(html: string, id: string): HtmlNode | undefined {
  return nodes(html).find((entry) => attr(entry, "data-node-id") === id);
}

export function text(target: HtmlNode | undefined): string {
  return target ? (target.value ?? target.childNodes?.map(text).join("") ?? "") : "";
}

export function samplePage(): landing.Landing {
  return landing.patchLanding(landing.LANDING_DEFAULTS, {
    headline: "Keep the hero",
    sections: [
      {
        id: "work",
        layout: "text",
        headline: "Original heading",
        body: "Original explanation",
        image: "",
        alt: "",
        items: [],
      },
      {
        id: "proof",
        layout: "text",
        headline: "Neighbor stays",
        body: "Evidence",
        image: "",
        alt: "",
        items: [],
      },
    ],
  });
}

export function composeWork(html: string, css = ""): landing.Landing {
  return landing.applySectionOperation(samplePage(), { op: "compose", id: "work", html, css });
}

export function workHtml(page: landing.Landing): string {
  return landing.getEditableRoot(page, "work").html;
}

export const SAMPLE_CONTENT =
  '<div data-node-id="box"><h2 data-node-id="title" data-content-key="headline">An <em>accepted</em> heading</h2><p data-node-id="copy" data-content-key="body">A paragraph with <strong>meaning</strong>.</p><img data-node-id="photo" data-content-key="image" src="https://example.com/product.png" alt="Actual product"><a data-node-id="action" data-content-key="action" href="#proof">Read the proof</a></div>';
