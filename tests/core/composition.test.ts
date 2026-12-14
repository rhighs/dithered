import { type DefaultTreeAdapterTypes, parse, serialize } from "parse5";
import { describe, expect, test } from "vitest";
import * as landing from "../../src/core/landing/index.ts";
import { mapMarkupAssets } from "../../src/core/landing/index.ts";
import {
  attr,
  composeWork,
  defined,
  node,
  nodes,
  SAMPLE_CONTENT,
  samplePage,
  text,
  workHtml,
} from "./landing-dom.ts";

describe("expressive landing composition", () => {
  test("custom composition is section-local and keeps the shared page and neighboring content", () => {
    const before = samplePage();
    const after = landing.applySectionOperation(before, {
      op: "compose",
      id: "work",
      html: SAMPLE_CONTENT,
      css: ":scope { display:grid; gap:2rem }",
    });
    expect(text(node(workHtml(after), "title"))).toBe("An accepted heading");
    expect(after.sections[1]).toEqual(before.sections[1]);
    expect(after.headline).toBe(before.headline);
    expect(after.tokens).toEqual(before.tokens);
    expect(after.fonts).toEqual(before.fonts);
    expect(defined(before.sections[0], "first section").composition).toBeUndefined();
  });

  test("a hidden component keeps its authored display style through native edit round trips", () => {
    const initial = samplePage();
    const owned = landing.applySectionOperation(initial, {
      op: "compose",
      id: "page:hero",
      html: landing.getEditableRoot(initial, "page:hero").html,
    });
    const sub = nodes(landing.getEditableRoot(owned, "page:hero").html).find(
      (n) => attr(n, "data-content-key") === "body",
    );
    const subId = defined(attr(sub, "data-node-id"), "sub node id");
    const styled = landing.applySectionOperation(owned, {
      op: "element",
      id: "page:hero",
      node: subId,
      change: { kind: "style", values: { display: "inline-block" } },
    });
    const hidden = landing.patchLanding(styled, { hidden: [...styled.hidden, "sub"] });
    const rendered = parse(
      landing.buildLanding(hidden, "", ["#000000", "#ffffff"], { editor: true }),
    );

    function findHero(
      n: DefaultTreeAdapterTypes.Node,
    ): DefaultTreeAdapterTypes.Element | undefined {
      if (
        "tagName" in n &&
        n.attrs.some((a) => a.name === "data-section-id" && a.value === "page:hero")
      ) {
        return n;
      }
      if ("childNodes" in n) {
        for (const child of n.childNodes) {
          const found = findHero(child);
          if (found) {
            return found;
          }
        }
      }
      return undefined;
    }

    const hero = findHero(rendered);
    if (!hero) {
      throw new Error("Rendered hero is missing");
    }
    const saved = landing.applyEdit(hidden, {
      dither: "section-html",
      id: "page:hero",
      revision: landing.getEditableRoot(hidden, "page:hero").revision,
      html: serialize(hero),
      selectedNode: null,
    });
    const shown = landing.patchLanding(saved, {
      hidden: saved.hidden.filter((id) => id !== "sub"),
    });
    expect(landing.inspectEditableElement(shown, "page:hero", subId)?.style["display"]).toBe(
      "inline-block",
    );
    expect(landing.inspectEditableElement(shown, "page:hero", subId)?.text).toBe(
      landing.inspectEditableElement(styled, "page:hero", subId)?.text,
    );
  });

  test("inserting before a selected element preserves its editable identity", () => {
    const after = landing.applySectionOperation(composeWork('<p data-node-id="n1">Original</p>'), {
      op: "element",
      id: "work",
      node: "n1",
      change: { kind: "insert", where: "before", html: "<p>Inserted</p>" },
    });
    expect(text(node(workHtml(after), "n1"))).toBe("Original");
    expect(
      nodes(workHtml(after))
        .filter((n) => n.tagName === "p")
        .map(text),
    ).toEqual(["Inserted", "Original"]);
  });

  test("MCP asset mapping retains table fragments before contextual element editing", async () => {
    const before = composeWork(
      '<table><tbody data-node-id="rows"><tr><td data-node-id="cell">Original</td></tr></tbody></table>',
    );
    const html = await mapMarkupAssets(
      '<td><img src="local.png" alt="Diagram">Changed</td>',
      async () => "https://example.com/diagram.png",
    );
    const after = landing.applySectionOperation(before, {
      op: "element",
      id: "work",
      node: "cell",
      change: { kind: "html", html },
    });
    const cells = nodes(workHtml(after)).filter((n) => n.tagName === "td");
    expect(cells).toHaveLength(1);
    expect(text(cells[0])).toBe("Changed");
    const image = nodes(workHtml(after)).find((n) => n.tagName === "img");
    expect(attr(image, "src")).toBe("https://example.com/diagram.png");
  });

  test("native hero copy editing preserves existing component placement controls", () => {
    const before = samplePage();
    const owned = landing.applySectionOperation(before, {
      op: "compose",
      id: "page:hero",
      html: landing.getEditableRoot(before, "page:hero").html,
    });
    const moved = landing.applyEdit(owned, {
      dither: "move",
      id: "headline",
      place: { x: 0.2, y: 0.3, ax: 0, ay: 0 },
    });
    expect(moved.place.headline).toEqual({ x: 0.2, y: 0.3, ax: 0, ay: 0 });
    expect(landing.getEditableRoot(moved, "page:hero").html).toBe(
      landing.getEditableRoot(owned, "page:hero").html,
    );
  });

  test("arbitrary text editing and image deletion preserve the other elements", () => {
    const before = composeWork(SAMPLE_CONTENT);
    const edited = landing.applySectionOperation(before, {
      op: "element",
      id: "work",
      node: "title",
      change: { kind: "text", value: "A clearer heading" },
    });
    const removed = landing.applySectionOperation(edited, {
      op: "element",
      id: "work",
      node: "photo",
      change: { kind: "remove" },
    });
    expect(text(node(workHtml(removed), "title"))).toBe("A clearer heading");
    expect(node(workHtml(removed), "photo")).toBeUndefined();
    expect(text(node(workHtml(removed), "action"))).toBe("Read the proof");
    expect(removed.sections[1]).toEqual(before.sections[1]);
  });

  test("rich subtree edits retain lists, links and emphasis instead of flattening copy", () => {
    const after = landing.applySectionOperation(composeWork(SAMPLE_CONTENT), {
      op: "element",
      id: "work",
      node: "copy",
      change: {
        kind: "html",
        html: '<div data-node-id="rich"><p>A <strong>reason</strong> to stay.</p><ul><li>First detail</li><li><a href="https://example.com/docs">Read more</a></li></ul></div>',
      },
    });
    const tags = nodes(workHtml(after)).map((n) => n.tagName);
    expect(tags).toContain("strong");
    expect(tags).toContain("ul");
    expect(
      nodes(workHtml(after))
        .filter((n) => n.tagName === "li")
        .map(text),
    ).toEqual(["First detail", "Read more"]);
    const docsLink = nodes(workHtml(after)).find(
      (n) => text(n) === "Read more" && n.tagName === "a",
    );
    expect(attr(docsLink, "href")).toBe("https://example.com/docs");
  });

  test("inserting multiple images gives every element a unique editable identity", () => {
    const before = composeWork(
      '<div data-node-id="gallery"><img data-node-id="photo" src="https://example.com/one.png" alt="One"></div>',
    );
    const after = landing.applySectionOperation(before, {
      op: "element",
      id: "work",
      node: "gallery",
      change: {
        kind: "insert",
        where: "end",
        html: '<img data-node-id="photo" src="https://example.com/two.png" alt="Two">',
      },
    });
    const images = nodes(workHtml(after)).filter((n) => n.tagName === "img");
    expect(images.map((n) => attr(n, "src"))).toEqual([
      "https://example.com/one.png",
      "https://example.com/two.png",
    ]);
    expect(new Set(images.map((n) => attr(n, "data-node-id"))).size).toBe(2);
    expect(images.map((n) => attr(n, "alt"))).toEqual(["One", "Two"]);
  });

  test("deleting all custom content keeps an intentionally empty section", () => {
    const after = landing.applySectionOperation(composeWork(SAMPLE_CONTENT), {
      op: "element",
      id: "work",
      node: "box",
      change: { kind: "remove" },
    });
    const restored = landing.patchLanding(
      landing.LANDING_DEFAULTS,
      JSON.parse(JSON.stringify(after)),
    );
    const first = defined(restored.sections[0], "restored section");
    expect(first.composition).toBeDefined();
    expect(nodes(workHtml(restored))).toEqual([]);
    expect(first.headline).toBe("Original heading");
  });

  test("scripts, event handlers and executable links cannot enter an owned section", () => {
    const after = composeWork(
      '<script>parent.postMessage({dither:"remove",id:"headline"},"*")</script><img data-node-id="bad-image" src="https://example.com/image.png" onerror="alert(1)"><a data-node-id="bad-link" href="javascript:alert(1)">Still text</a><svg><foreignObject><iframe srcdoc="bad"></iframe></foreignObject><text>Diagram</text></svg>',
    );
    const rendered = nodes(workHtml(after));
    expect(
      rendered.some(
        (n) => n.tagName !== undefined && ["script", "iframe", "foreignObject"].includes(n.tagName),
      ),
    ).toBe(false);
    expect(attr(node(workHtml(after), "bad-image"), "onerror")).toBeUndefined();
    expect(attr(node(workHtml(after), "bad-link"), "href")).toBeUndefined();
    expect(rendered.some((n) => n.tagName === "text" && text(n) === "Diagram")).toBe(true);
  });

  test("local CSS cannot use the section root to reach neighboring sections", () => {
    const before = composeWork(SAMPLE_CONTENT);
    expect(() =>
      landing.applySectionOperation(before, {
        op: "compose",
        id: "work",
        html: SAMPLE_CONTENT,
        css: ':scope + [data-section-id="proof"] { display:none }',
      }),
    ).toThrow();
    expect(() =>
      landing.applySectionOperation(before, {
        op: "compose",
        id: "work",
        html: SAMPLE_CONTENT,
        css: '@import url("https://example.com/global.css");',
      }),
    ).toThrow();
    expect(defined(before.sections[1], "neighbor section").headline).toBe("Neighbor stays");
  });

  test("hero elements are editable without replacing the other page regions", () => {
    const before = samplePage();
    const custom = landing.applySectionOperation(before, {
      op: "compose",
      id: "page:hero",
      html: '<h1 data-node-id="hero-title">A real hero</h1><a data-node-id="hero-action" href="#proof">Continue</a>',
      css: "",
    });
    const after = landing.applySectionOperation(custom, {
      op: "element",
      id: "page:hero",
      node: "hero-action",
      change: { kind: "remove" },
    });
    const root = landing.getEditableRoot(after, "page:hero");
    expect(text(node(root.html, "hero-title"))).toBe("A real hero");
    expect(node(root.html, "hero-action")).toBeUndefined();
    expect(after.sections).toEqual(before.sections);
    expect(after.nav).toEqual(before.nav);
    expect(after.footer).toEqual(before.footer);
  });

  test("root layout changes persist locally and can be removed without rewriting content", () => {
    const before = composeWork(SAMPLE_CONTENT);
    const after = landing.applySectionOperation(before, {
      op: "element",
      id: "work",
      node: "root",
      change: { kind: "style", values: { display: "grid", gap: "2rem" } },
    });
    const inspected = defined(
      landing.inspectEditableElement(after, "work", "root"),
      "inspected root",
    );
    expect(inspected.style["display"]).toBe("grid");
    expect(inspected.style["gap"]).toBe("2rem");
    expect(workHtml(after)).toBe(workHtml(before));
    expect(after.sections[1]).toEqual(before.sections[1]);
    const reverted = landing.applySectionOperation(after, {
      op: "element",
      id: "work",
      node: "root",
      change: { kind: "style", values: { gap: null } },
    });
    expect(
      defined(landing.inspectEditableElement(reverted, "work", "root"), "reverted root").style[
        "gap"
      ],
    ).toBeUndefined();
  });

  test("a stale canvas snapshot cannot overwrite a newer section edit", () => {
    const before = composeWork(SAMPLE_CONTENT);
    const old = landing.getEditableRoot(before, "work");
    const newer = landing.applySectionOperation(before, {
      op: "element",
      id: "work",
      node: "title",
      change: { kind: "text", value: "Newer accepted text" },
    });
    const after = landing.applyEdit(newer, {
      dither: "section-html",
      id: "work",
      revision: old.revision,
      html: "<p>Stale snapshot</p>",
      selectedNode: null,
    });
    expect(text(node(workHtml(after), "title"))).toBe("Newer accepted text");
  });
});
