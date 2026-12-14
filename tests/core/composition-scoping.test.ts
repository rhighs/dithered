import { describe, expect, test } from "vitest";
import * as landing from "../../src/core/landing/index.ts";
import { attr, composeWork, nodes, text, workHtml } from "./landing-dom.ts";

describe("composition identity and reference scoping", () => {
  test("native disclosure groups stay local to their owning section", () => {
    const html =
      '<details name="shared"><summary>One</summary></details><details name="shared"><summary>Two</summary></details>';
    const after = landing.applySectionOperation(composeWork(html), {
      op: "compose",
      id: "proof",
      html,
    });
    const work = nodes(workHtml(after))
      .filter((n) => n.tagName === "details")
      .map((n) => attr(n, "name"));
    const proof = nodes(landing.getEditableRoot(after, "proof").html)
      .filter((n) => n.tagName === "details")
      .map((n) => attr(n, "name"));
    expect(work[0]).toBe(work[1]);
    expect(proof[0]).toBe(proof[1]);
    expect(work[0]).not.toBe(proof[0]);
    expect(landing.patchLanding(after, {}).sections).toEqual(after.sections);
  });

  test("repeated components retain independent native disclosure groups", () => {
    const before = landing.applyVariantOperation(composeWork('<div data-node-id="box"></div>'), {
      op: "save",
      variant: {
        id: "disclosures",
        name: "Disclosures",
        html: '<details name="shared"><summary>One</summary></details><details name="shared"><summary>Two</summary></details>',
        css: "",
      },
    });
    const one = landing.applySectionOperation(before, {
      op: "insert-variant",
      id: "work",
      node: "box",
      variant: "disclosures",
      where: "end",
    });
    const two = landing.applySectionOperation(one, {
      op: "insert-variant",
      id: "work",
      node: "box",
      variant: "disclosures",
      where: "end",
    });
    const groups = nodes(workHtml(two))
      .filter((n) => n.tagName === "details")
      .map((n) => attr(n, "name"));
    expect(groups).toHaveLength(4);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[2]).toBe(groups[3]);
    expect(groups[0]).not.toBe(groups[2]);
  });

  test("variant destination IDs retain copied anchor and ARIA targets", () => {
    const template =
      '<section><h2 id="layout-title" data-content-key="headline">Default title</h2><div data-content-key="body">Default body</div></section>';
    const expectedHeading = nodes(workHtml(composeWork(template))).find((n) => n.tagName === "h2");
    const expectedId = attr(expectedHeading, "id");
    const before = composeWork(
      '<h2 id="accepted-title" data-content-key="headline">Accepted title</h2><div data-content-key="body"><a href="#accepted-title">Jump to title</a><p aria-labelledby="accepted-title">Accepted description</p></div>',
    );
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "new-title",
        name: "New title",
        html: template,
        css: "#layout-title{color:red}",
      },
    });
    const after = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "new-title",
    });
    const all = nodes(workHtml(after));
    const heading = all.find((n) => n.tagName === "h2");
    const anchor = all.find((n) => n.tagName === "a");
    const paragraph = all.find((n) => n.tagName === "p");
    expect(attr(heading, "id")).toBe(expectedId);
    expect(attr(anchor, "href")).toBe(`#${expectedId}`);
    expect(attr(paragraph, "aria-labelledby")).toBe(expectedId);
    expect(text(heading)).toBe("Accepted title");
    expect(text(paragraph)).toBe("Accepted description");
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("copied SVG references follow their destination content slot ID", () => {
    const template =
      '<svg id="layout-icon" data-content-key="icon"></svg><div data-content-key="body"></div>';
    const expectedIcon = nodes(workHtml(composeWork(template))).find((n) => n.tagName === "svg");
    const expectedId = attr(expectedIcon, "id");
    const before = composeWork(
      '<svg id="accepted-icon" data-content-key="icon" viewBox="0 0 10 10"><path d="M0 0H10V10Z"></path></svg><div data-content-key="body"><svg><use href="#accepted-icon"></use></svg></div>',
    );
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "new-icon",
        name: "New icon",
        html: template,
        css: "#layout-icon{fill:red}",
      },
    });
    const after = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "new-icon",
    });
    const all = nodes(workHtml(after));
    const icon = all.find((n) => attr(n, "data-content-key") === "icon");
    const useEl = all.find((n) => n.tagName === "use");
    const pathEl = all.find((n) => n.tagName === "path");
    expect(attr(icon, "id")).toBe(expectedId);
    expect(attr(useEl, "href")).toBe(`#${expectedId}`);
    expect(attr(pathEl, "d")).toBe("M0 0H10V10Z");
  });

  test("only surviving template IDs reserve names against copied content", () => {
    const before = composeWork(
      '<div data-content-key="body"><span id="collision">Keep collision</span><span id="reusable">Keep reusable</span><a href="#collision">First</a><a href="#reusable">Second</a></div>',
    );
    const original = nodes(workHtml(before));
    const reusableId = attr(
      original.find((n) => text(n) === "Keep reusable"),
      "id",
    );
    const template =
      '<section id="collision" data-node-id="layout"><div data-node-id="slot" data-content-key="body"><span id="reusable">Default</span></div></section>';
    const layoutId = attr(
      nodes(workHtml(composeWork(template))).find((n) => n.tagName === "section"),
      "id",
    );
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "collisions",
        name: "Collisions",
        html: template,
        css: "#collision{color:red}",
      },
    });
    const after = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "collisions",
    });
    const all = nodes(workHtml(after));
    const section = all.find((n) => n.tagName === "section");
    const collision = all.find((n) => n.tagName === "span" && text(n) === "Keep collision");
    const reusable = all.find((n) => n.tagName === "span" && text(n) === "Keep reusable");
    const firstLink = all.find((n) => n.tagName === "a" && text(n) === "First");
    const secondLink = all.find((n) => n.tagName === "a" && text(n) === "Second");
    const bodySlot = all.find((n) => attr(n, "data-content-key") === "body");
    expect(attr(section, "id")).toBe(layoutId);
    expect(attr(collision, "id")).not.toBe(layoutId);
    expect(attr(reusable, "id")).toBe(reusableId);
    expect(attr(firstLink, "href")).toBe(`#${attr(collision, "id")}`);
    expect(attr(secondLink, "href")).toBe(`#${reusableId}`);
    expect(attr(section, "data-node-id")).toBe("layout");
    expect(attr(bodySlot, "data-node-id")).toBe("slot");
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
    const nodeIds = all.map((n) => attr(n, "data-node-id"));
    expect(new Set(nodeIds).size).toBe(nodeIds.length);
  });

  test("a source slot ID without a destination ID remains a valid unique content target", () => {
    const before = composeWork(
      '<h2 id="title" data-content-key="headline">Accepted title</h2><div data-content-key="body"><a href="#title">Read title</a></div>',
    );
    const sourceHeading = nodes(workHtml(before)).find((n) => n.tagName === "h2");
    const sourceId = attr(sourceHeading, "id");
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "inherited-title",
        name: "Inherited title",
        html: '<section id="title"><h2 data-content-key="headline"></h2><div data-content-key="body"></div></section>',
        css: "#title{color:red}",
      },
    });
    const after = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "inherited-title",
    });
    const all = nodes(workHtml(after));
    const heading = all.find((n) => n.tagName === "h2");
    const section = all.find((n) => n.tagName === "section");
    const anchor = all.find((n) => n.tagName === "a");
    const titleId = attr(heading, "id");
    expect(attr(section, "id")).toBe(sourceId);
    expect(titleId).toBeDefined();
    expect(titleId).not.toBe(sourceId);
    expect(attr(anchor, "href")).toBe(`#${titleId}`);
    expect(text(heading)).toBe("Accepted title");
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("repeated diagram components have independent SVG references and editable identities", () => {
    const before = landing.applyVariantOperation(composeWork('<div data-node-id="box"></div>'), {
      op: "save",
      variant: {
        id: "diagram",
        name: "Diagram",
        css: "",
        html: '<svg data-node-id="diagram" viewBox="0 0 100 100"><defs><linearGradient id="ink"><stop offset="0" stop-color="#ffffff"></stop><stop offset="1" stop-color="#000000"></stop></linearGradient></defs><path d="M0 0H100V100H0Z" fill="url(#ink)"></path></svg>',
      },
    });
    const one = landing.applySectionOperation(before, {
      op: "insert-variant",
      id: "work",
      node: "box",
      variant: "diagram",
      where: "end",
    });
    const two = landing.applySectionOperation(one, {
      op: "insert-variant",
      id: "work",
      node: "box",
      variant: "diagram",
      where: "end",
    });
    const all = nodes(workHtml(two));
    const ids = all.map((n) => attr(n, "id")).filter((id) => id !== undefined);
    expect(new Set(ids).size).toBe(ids.length);
    const refs = all
      .filter((n) => n.tagName === "path")
      .map((n) => attr(n, "fill")?.match(/^url\(["']?#([^"')]+)["']?\)$/)?.[1])
      .filter((ref): ref is string => ref !== undefined);
    expect(refs).toHaveLength(2);
    expect(new Set(refs).size).toBe(2);
    for (const ref of refs) {
      expect(ids).toContain(ref);
    }
    const nodeIds = all.map((n) => attr(n, "data-node-id"));
    expect(new Set(nodeIds).size).toBe(nodeIds.length);
  });
});
