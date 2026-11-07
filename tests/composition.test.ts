import { describe, expect, test } from "bun:test";
import { parse, parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import * as landing from "../src/landing.ts";
import { mapMarkupAssets } from "../src/composition.ts";

const page = () => landing.patchLanding(landing.LANDING_DEFAULTS, {
  headline: "Keep the hero",
  sections: [
    { id: "work", layout: "text", headline: "Original heading", body: "Original explanation", image: "", alt: "", items: [] },
    { id: "proof", layout: "text", headline: "Neighbor stays", body: "Evidence", image: "", alt: "", items: [] },
  ],
});
const compose = (html: string, css = "") => landing.applySectionOperation(page(), { op: "compose", id: "work", html, css });
const htmlOf = (p: landing.Landing) => landing.getEditableRoot(p, "work").html;
type Node = { nodeName: string; tagName?: string; attrs?: { name: string; value: string }[]; childNodes?: Node[]; value?: string };
function nodes(html: string): Node[] {
  const found: Node[] = [];
  function visit(node: Node): void { if (node.tagName) found.push(node); node.childNodes?.forEach(visit); }
  visit(parseFragment(html) as Node);
  return found;
}
const attr = (node: Node | undefined, name: string) => node?.attrs?.find((a) => a.name === name)?.value;
const node = (html: string, id: string) => nodes(html).find((n) => attr(n, "data-node-id") === id);
function text(n: Node | undefined): string { return n ? n.value ?? n.childNodes?.map(text).join("") ?? "" : ""; }

const content = '<div data-node-id="box"><h2 data-node-id="title" data-content-key="headline">An <em>accepted</em> heading</h2><p data-node-id="copy" data-content-key="body">A paragraph with <strong>meaning</strong>.</p><img data-node-id="photo" data-content-key="image" src="https://example.com/product.png" alt="Actual product"><a data-node-id="action" data-content-key="action" href="#proof">Read the proof</a></div>';

describe("expressive landing composition", () => {
  test("custom composition is section-local and keeps the shared page and neighboring content", () => {
    const before = page();
    const after = landing.applySectionOperation(before, { op: "compose", id: "work", html: content, css: ":scope { display:grid; gap:2rem }" });
    expect(text(node(htmlOf(after), "title"))).toBe("An accepted heading");
    expect(after.sections[1]).toEqual(before.sections[1]);
    expect(after.headline).toBe(before.headline);
    expect(after.tokens).toEqual(before.tokens);
    expect(after.fonts).toEqual(before.fonts);
    expect(before.sections[0]!.composition).toBeUndefined();
  });

  test("a hidden component keeps its authored display style through native edit round trips", () => {
    const initial = page();
    const owned = landing.applySectionOperation(initial, { op: "compose", id: "page:hero", html: landing.getEditableRoot(initial, "page:hero").html });
    const sub = nodes(landing.getEditableRoot(owned, "page:hero").html).find((n) => attr(n, "data-content-key") === "body");
    const subId = attr(sub, "data-node-id")!;
    const styled = landing.applySectionOperation(owned, { op: "element", id: "page:hero", node: subId, change: { kind: "style", values: { display: "inline-block" } } });
    const hidden = landing.patchLanding(styled, { hidden: [...styled.hidden, "sub"] });
    const rendered = parse(landing.buildLanding(hidden, "", ["#000000", "#ffffff"], { editor: true }));
    function findHero(n: DefaultTreeAdapterTypes.Node): DefaultTreeAdapterTypes.Element | undefined {
      if ("tagName" in n && n.attrs.some((a) => a.name === "data-section-id" && a.value === "page:hero")) return n;
      if ("childNodes" in n) for (const child of n.childNodes) {
        const found = findHero(child);
        if (found) return found;
      }
      return undefined;
    }
    const hero = findHero(rendered);
    if (!hero) throw new Error("Rendered hero is missing");
    const saved = landing.applyEdit(hidden, {
      dither: "section-html", id: "page:hero", revision: landing.getEditableRoot(hidden, "page:hero").revision,
      html: serialize(hero), selectedNode: null,
    });
    const shown = landing.patchLanding(saved, { hidden: saved.hidden.filter((id) => id !== "sub") });
    expect(landing.inspectEditableElement(shown, "page:hero", subId)?.style.display).toBe("inline-block");
    expect(landing.inspectEditableElement(shown, "page:hero", subId)?.text).toBe(landing.inspectEditableElement(styled, "page:hero", subId)?.text);
  });

  test("layout variants reject void destinations that would discard accepted copy", () => {
    const before = landing.applyVariantOperation(compose('<p data-content-key="headline">Accepted copy</p>'), {
      op: "save", variant: { id: "bad-layout", name: "Bad layout", html: '<br data-content-key="headline">', css: "" },
    });
    expect(() => landing.applySectionOperation(before, { op: "apply-variant", id: "work", variant: "bad-layout" })).toThrow();
    expect(text(nodes(htmlOf(before))[0])).toBe("Accepted copy");
  });

  test("inserting before a selected element preserves its editable identity", () => {
    const after = landing.applySectionOperation(compose('<p data-node-id="n1">Original</p>'), {
      op: "element", id: "work", node: "n1", change: { kind: "insert", where: "before", html: "<p>Inserted</p>" },
    });
    expect(text(node(htmlOf(after), "n1"))).toBe("Original");
    expect(nodes(htmlOf(after)).filter((n) => n.tagName === "p").map(text)).toEqual(["Inserted", "Original"]);
  });

  test("native disclosure groups stay local to their owning section", () => {
    const html = '<details name="shared"><summary>One</summary></details><details name="shared"><summary>Two</summary></details>';
    const after = landing.applySectionOperation(compose(html), { op: "compose", id: "proof", html });
    const work = nodes(htmlOf(after)).filter((n) => n.tagName === "details").map((n) => attr(n, "name"));
    const proof = nodes(landing.getEditableRoot(after, "proof").html).filter((n) => n.tagName === "details").map((n) => attr(n, "name"));
    expect(work[0]).toBe(work[1]);
    expect(proof[0]).toBe(proof[1]);
    expect(work[0]).not.toBe(proof[0]);
    expect(landing.patchLanding(after, {}).sections).toEqual(after.sections);
  });

  test("repeated components retain independent native disclosure groups", () => {
    const before = landing.applyVariantOperation(compose('<div data-node-id="box"></div>'), {
      op: "save", variant: { id: "disclosures", name: "Disclosures", html: '<details name="shared"><summary>One</summary></details><details name="shared"><summary>Two</summary></details>', css: "" },
    });
    const one = landing.applySectionOperation(before, { op: "insert-variant", id: "work", node: "box", variant: "disclosures", where: "end" });
    const two = landing.applySectionOperation(one, { op: "insert-variant", id: "work", node: "box", variant: "disclosures", where: "end" });
    const groups = nodes(htmlOf(two)).filter((n) => n.tagName === "details").map((n) => attr(n, "name"));
    expect(groups).toHaveLength(4);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[2]).toBe(groups[3]);
    expect(groups[0]).not.toBe(groups[2]);
  });

  test("MCP asset mapping retains table fragments before contextual element editing", async () => {
    const before = compose('<table><tbody data-node-id="rows"><tr><td data-node-id="cell">Original</td></tr></tbody></table>');
    const html = await mapMarkupAssets('<td><img src="local.png" alt="Diagram">Changed</td>', async () => "https://example.com/diagram.png");
    const after = landing.applySectionOperation(before, { op: "element", id: "work", node: "cell", change: { kind: "html", html } });
    const cells = nodes(htmlOf(after)).filter((n) => n.tagName === "td");
    expect(cells).toHaveLength(1);
    expect(text(cells[0])).toBe("Changed");
    expect(attr(nodes(htmlOf(after)).find((n) => n.tagName === "img"), "src")).toBe("https://example.com/diagram.png");
  });

  test("native hero copy editing preserves existing component placement controls", () => {
    const before = page();
    const owned = landing.applySectionOperation(before, { op: "compose", id: "page:hero", html: landing.getEditableRoot(before, "page:hero").html });
    const moved = landing.applyEdit(owned, { dither: "move", id: "headline", place: { x: 0.2, y: 0.3, ax: 0, ay: 0 } });
    expect(moved.place.headline).toEqual({ x: 0.2, y: 0.3, ax: 0, ay: 0 });
    expect(landing.getEditableRoot(moved, "page:hero").html).toBe(landing.getEditableRoot(owned, "page:hero").html);
  });

  test("arbitrary text editing and image deletion preserve the other elements", () => {
    const before = compose(content);
    const edited = landing.applySectionOperation(before, { op: "element", id: "work", node: "title", change: { kind: "text", value: "A clearer heading" } });
    const removed = landing.applySectionOperation(edited, { op: "element", id: "work", node: "photo", change: { kind: "remove" } });
    expect(text(node(htmlOf(removed), "title"))).toBe("A clearer heading");
    expect(node(htmlOf(removed), "photo")).toBeUndefined();
    expect(text(node(htmlOf(removed), "action"))).toBe("Read the proof");
    expect(removed.sections[1]).toEqual(before.sections[1]);
  });

  test("rich subtree edits retain lists, links and emphasis instead of flattening copy", () => {
    const after = landing.applySectionOperation(compose(content), { op: "element", id: "work", node: "copy", change: { kind: "html", html: '<div data-node-id="rich"><p>A <strong>reason</strong> to stay.</p><ul><li>First detail</li><li><a href="https://example.com/docs">Read more</a></li></ul></div>' } });
    const tags = nodes(htmlOf(after)).map((n) => n.tagName);
    expect(tags).toContain("strong");
    expect(tags).toContain("ul");
    expect(nodes(htmlOf(after)).filter((n) => n.tagName === "li").map(text)).toEqual(["First detail", "Read more"]);
    expect(attr(nodes(htmlOf(after)).find((n) => text(n) === "Read more" && n.tagName === "a"), "href")).toBe("https://example.com/docs");
  });

  test("inserting multiple images gives every element a unique editable identity", () => {
    const before = compose('<div data-node-id="gallery"><img data-node-id="photo" src="https://example.com/one.png" alt="One"></div>');
    const after = landing.applySectionOperation(before, { op: "element", id: "work", node: "gallery", change: { kind: "insert", where: "end", html: '<img data-node-id="photo" src="https://example.com/two.png" alt="Two">' } });
    const images = nodes(htmlOf(after)).filter((n) => n.tagName === "img");
    expect(images.map((n) => attr(n, "src"))).toEqual(["https://example.com/one.png", "https://example.com/two.png"]);
    expect(new Set(images.map((n) => attr(n, "data-node-id"))).size).toBe(2);
    expect(images.map((n) => attr(n, "alt"))).toEqual(["One", "Two"]);
  });

  test("deleting all custom content keeps an intentionally empty section", () => {
    const after = landing.applySectionOperation(compose(content), { op: "element", id: "work", node: "box", change: { kind: "remove" } });
    const restored = landing.patchLanding(landing.LANDING_DEFAULTS, JSON.parse(JSON.stringify(after)));
    expect(restored.sections[0]!.composition).toBeDefined();
    expect(nodes(htmlOf(restored))).toEqual([]);
    expect(restored.sections[0]!.headline).toBe("Original heading");
  });

  test("scripts, event handlers and executable links cannot enter an owned section", () => {
    const after = compose('<script>parent.postMessage({dither:"remove",id:"headline"},"*")</script><img data-node-id="bad-image" src="https://example.com/image.png" onerror="alert(1)"><a data-node-id="bad-link" href="javascript:alert(1)">Still text</a><svg><foreignObject><iframe srcdoc="bad"></iframe></foreignObject><text>Diagram</text></svg>');
    const rendered = nodes(htmlOf(after));
    expect(rendered.some((n) => ["script", "iframe", "foreignObject"].includes(n.tagName!))).toBe(false);
    expect(attr(node(htmlOf(after), "bad-image"), "onerror")).toBeUndefined();
    expect(attr(node(htmlOf(after), "bad-link"), "href")).toBeUndefined();
    expect(rendered.some((n) => n.tagName === "text" && text(n) === "Diagram")).toBe(true);
  });

  test("local CSS cannot use the section root to reach neighboring sections", () => {
    const before = compose(content);
    expect(() => landing.applySectionOperation(before, { op: "compose", id: "work", html: content, css: ':scope + [data-section-id="proof"] { display:none }' })).toThrow();
    expect(() => landing.applySectionOperation(before, { op: "compose", id: "work", html: content, css: '@import url("https://example.com/global.css");' })).toThrow();
    expect(before.sections[1]!.headline).toBe("Neighbor stays");
  });

  test("CSS-only layout variants retain every piece of accepted content", () => {
    const before = compose(content);
    const saved = landing.applyVariantOperation(before, { op: "save", variant: { id: "editorial", name: "Editorial", css: ":scope {display:grid;grid-template-columns:1fr 1fr;gap:3rem}" } });
    const after = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "editorial" });
    expect(htmlOf(after)).toBe(htmlOf(before));
    expect(after.tokens).toEqual(before.tokens);
    expect(after.sections[1]).toEqual(before.sections[1]);
  });

  test("composition variants preserve keyed rich text, images and link destinations", () => {
    const before = compose(content);
    const saved = landing.applyVariantOperation(before, { op: "save", variant: { id: "reordered", name: "Reordered", html: '<section><a data-content-key="action">Default action</a><img data-content-key="image" src="https://example.com/default.png"><div data-content-key="headline">Default heading</div><div data-content-key="body">Default body</div></section>', css: ":scope {display:block}" } });
    const after = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "reordered" });
    const all = nodes(htmlOf(after));
    expect(text(all.find((n) => attr(n, "data-content-key") === "headline"))).toBe("An accepted heading");
    expect(all.some((n) => n.tagName === "em" && text(n) === "accepted")).toBe(true);
    expect(attr(all.find((n) => n.tagName === "img"), "src")).toBe("https://example.com/product.png");
    expect(attr(all.find((n) => n.tagName === "a"), "href")).toBe("#proof");
  });

  test("applying a section saved as its own variant retains its styled slot IDs", () => {
    const before = compose('<h2 id="title" data-content-key="headline">Hello <em>again</em></h2>', "#title{color:red}");
    const titleId = attr(nodes(htmlOf(before)).find((n) => n.tagName === "h2"), "id");
    const saved = landing.applyVariantOperation(before, { op: "save", variant: {
      id: "own-layout", name: "Own layout", html: htmlOf(before), css: "#title{color:red}",
    } });
    const once = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "own-layout" });
    const twice = landing.applySectionOperation(once, { op: "apply-variant", id: "work", variant: "own-layout" });
    for (const result of [once, twice]) {
      const all = nodes(htmlOf(result));
      expect(attr(all.find((n) => n.tagName === "h2"), "id")).toBe(titleId);
      expect(text(all.find((n) => n.tagName === "h2"))).toBe("Hello again");
      expect(all.filter((n) => attr(n, "id") === titleId)).toHaveLength(1);
    }
  });

  test("variant destination IDs retain copied anchor and ARIA targets", () => {
    const template = '<section><h2 id="layout-title" data-content-key="headline">Default title</h2><div data-content-key="body">Default body</div></section>';
    const expectedId = attr(nodes(htmlOf(compose(template))).find((n) => n.tagName === "h2"), "id");
    const before = compose('<h2 id="accepted-title" data-content-key="headline">Accepted title</h2><div data-content-key="body"><a href="#accepted-title">Jump to title</a><p aria-labelledby="accepted-title">Accepted description</p></div>');
    const saved = landing.applyVariantOperation(before, { op: "save", variant: {
      id: "new-title", name: "New title", html: template, css: "#layout-title{color:red}",
    } });
    const after = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "new-title" });
    const all = nodes(htmlOf(after));
    expect(attr(all.find((n) => n.tagName === "h2"), "id")).toBe(expectedId);
    expect(attr(all.find((n) => n.tagName === "a"), "href")).toBe(`#${expectedId}`);
    expect(attr(all.find((n) => n.tagName === "p"), "aria-labelledby")).toBe(expectedId);
    expect(text(all.find((n) => n.tagName === "h2"))).toBe("Accepted title");
    expect(text(all.find((n) => n.tagName === "p"))).toBe("Accepted description");
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("copied SVG references follow their destination content slot ID", () => {
    const template = '<svg id="layout-icon" data-content-key="icon"></svg><div data-content-key="body"></div>';
    const expectedId = attr(nodes(htmlOf(compose(template))).find((n) => n.tagName === "svg"), "id");
    const before = compose('<svg id="accepted-icon" data-content-key="icon" viewBox="0 0 10 10"><path d="M0 0H10V10Z"></path></svg><div data-content-key="body"><svg><use href="#accepted-icon"></use></svg></div>');
    const saved = landing.applyVariantOperation(before, { op: "save", variant: {
      id: "new-icon", name: "New icon", html: template, css: "#layout-icon{fill:red}",
    } });
    const after = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "new-icon" });
    const all = nodes(htmlOf(after));
    expect(attr(all.find((n) => attr(n, "data-content-key") === "icon"), "id")).toBe(expectedId);
    expect(attr(all.find((n) => n.tagName === "use"), "href")).toBe(`#${expectedId}`);
    expect(attr(all.find((n) => n.tagName === "path"), "d")).toBe("M0 0H10V10Z");
  });

  test("only surviving template IDs reserve names against copied content", () => {
    const before = compose('<div data-content-key="body"><span id="collision">Keep collision</span><span id="reusable">Keep reusable</span><a href="#collision">First</a><a href="#reusable">Second</a></div>');
    const original = nodes(htmlOf(before));
    const reusableId = attr(original.find((n) => text(n) === "Keep reusable"), "id");
    const template = '<section id="collision" data-node-id="layout"><div data-node-id="slot" data-content-key="body"><span id="reusable">Default</span></div></section>';
    const layoutId = attr(nodes(htmlOf(compose(template))).find((n) => n.tagName === "section"), "id");
    const saved = landing.applyVariantOperation(before, { op: "save", variant: {
      id: "collisions", name: "Collisions", html: template, css: "#collision{color:red}",
    } });
    const after = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "collisions" });
    const all = nodes(htmlOf(after));
    const collision = all.find((n) => n.tagName === "span" && text(n) === "Keep collision");
    expect(attr(all.find((n) => n.tagName === "section"), "id")).toBe(layoutId);
    expect(attr(collision, "id")).not.toBe(layoutId);
    expect(attr(all.find((n) => n.tagName === "span" && text(n) === "Keep reusable"), "id")).toBe(reusableId);
    expect(attr(all.find((n) => n.tagName === "a" && text(n) === "First"), "href")).toBe(`#${attr(collision, "id")}`);
    expect(attr(all.find((n) => n.tagName === "a" && text(n) === "Second"), "href")).toBe(`#${reusableId}`);
    expect(attr(all.find((n) => n.tagName === "section"), "data-node-id")).toBe("layout");
    expect(attr(all.find((n) => attr(n, "data-content-key") === "body"), "data-node-id")).toBe("slot");
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
    const nodeIds = all.map((n) => attr(n, "data-node-id"));
    expect(new Set(nodeIds).size).toBe(nodeIds.length);
  });

  test("a source slot ID without a destination ID remains a valid unique content target", () => {
    const before = compose('<h2 id="title" data-content-key="headline">Accepted title</h2><div data-content-key="body"><a href="#title">Read title</a></div>');
    const sourceId = attr(nodes(htmlOf(before)).find((n) => n.tagName === "h2"), "id");
    const saved = landing.applyVariantOperation(before, { op: "save", variant: {
      id: "inherited-title", name: "Inherited title", html: '<section id="title"><h2 data-content-key="headline"></h2><div data-content-key="body"></div></section>', css: "#title{color:red}",
    } });
    const after = landing.applySectionOperation(saved, { op: "apply-variant", id: "work", variant: "inherited-title" });
    const all = nodes(htmlOf(after));
    const titleId = attr(all.find((n) => n.tagName === "h2"), "id");
    expect(attr(all.find((n) => n.tagName === "section"), "id")).toBe(sourceId);
    expect(titleId).toBeDefined();
    expect(titleId).not.toBe(sourceId);
    expect(attr(all.find((n) => n.tagName === "a"), "href")).toBe(`#${titleId}`);
    expect(text(all.find((n) => n.tagName === "h2"))).toBe("Accepted title");
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a composition variant fails before dropping a missing content slot", () => {
    const before = landing.applyVariantOperation(compose(content), { op: "save", variant: { id: "lossy", name: "Missing image", html: '<h2 data-content-key="headline"></h2>', css: "" } });
    expect(() => landing.applySectionOperation(before, { op: "apply-variant", id: "work", variant: "lossy" })).toThrow();
    expect(attr(node(htmlOf(before), "photo"), "src")).toBe("https://example.com/product.png");
  });

  test("hero elements are editable without replacing the other page regions", () => {
    const before = page();
    const custom = landing.applySectionOperation(before, { op: "compose", id: "page:hero", html: '<h1 data-node-id="hero-title">A real hero</h1><a data-node-id="hero-action" href="#proof">Continue</a>', css: "" });
    const after = landing.applySectionOperation(custom, { op: "element", id: "page:hero", node: "hero-action", change: { kind: "remove" } });
    const root = landing.getEditableRoot(after, "page:hero");
    expect(text(node(root.html, "hero-title"))).toBe("A real hero");
    expect(node(root.html, "hero-action")).toBeUndefined();
    expect(after.sections).toEqual(before.sections);
    expect(after.nav).toEqual(before.nav);
    expect(after.footer).toEqual(before.footer);
  });

  test("root layout changes persist locally and can be removed without rewriting content", () => {
    const before = compose(content);
    const after = landing.applySectionOperation(before, { op: "element", id: "work", node: "root", change: { kind: "style", values: { display: "grid", gap: "2rem" } } });
    expect(landing.inspectEditableElement(after, "work", "root")!.style.display).toBe("grid");
    expect(landing.inspectEditableElement(after, "work", "root")!.style.gap).toBe("2rem");
    expect(htmlOf(after)).toBe(htmlOf(before));
    expect(after.sections[1]).toEqual(before.sections[1]);
    const reverted = landing.applySectionOperation(after, { op: "element", id: "work", node: "root", change: { kind: "style", values: { gap: null } } });
    expect(landing.inspectEditableElement(reverted, "work", "root")!.style.gap).toBeUndefined();
  });

  test("repeated diagram components have independent SVG references and editable identities", () => {
    const before = landing.applyVariantOperation(compose('<div data-node-id="box"></div>'), { op: "save", variant: {
      id: "diagram", name: "Diagram", css: "",
      html: '<svg data-node-id="diagram" viewBox="0 0 100 100"><defs><linearGradient id="ink"><stop offset="0" stop-color="#ffffff"></stop><stop offset="1" stop-color="#000000"></stop></linearGradient></defs><path d="M0 0H100V100H0Z" fill="url(#ink)"></path></svg>',
    } });
    const one = landing.applySectionOperation(before, { op: "insert-variant", id: "work", node: "box", variant: "diagram", where: "end" });
    const two = landing.applySectionOperation(one, { op: "insert-variant", id: "work", node: "box", variant: "diagram", where: "end" });
    const all = nodes(htmlOf(two));
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
    const refs = all
      .filter((n) => n.tagName === "path")
      .map((n) => attr(n, "fill")?.match(/^url\(["']?#([^"')]+)["']?\)$/)?.[1])
      .filter((ref): ref is string => ref !== undefined);
    expect(refs).toHaveLength(2);
    expect(new Set(refs).size).toBe(2);
    for (const ref of refs) expect(ids).toContain(ref);
    const nodeIds = all.map((n) => attr(n, "data-node-id"));
    expect(new Set(nodeIds).size).toBe(nodeIds.length);
  });

  test("a stale canvas snapshot cannot overwrite a newer section edit", () => {
    const before = compose(content);
    const old = landing.getEditableRoot(before, "work");
    const newer = landing.applySectionOperation(before, { op: "element", id: "work", node: "title", change: { kind: "text", value: "Newer accepted text" } });
    const after = landing.applyEdit(newer, { dither: "section-html", id: "work", revision: old.revision, html: '<p>Stale snapshot</p>', selectedNode: null });
    expect(text(node(htmlOf(after), "title"))).toBe("Newer accepted text");
  });
});
