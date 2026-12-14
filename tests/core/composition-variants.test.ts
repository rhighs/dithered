import { describe, expect, test } from "vitest";
import * as landing from "../../src/core/landing/index.ts";
import {
  attr,
  composeWork,
  node,
  nodes,
  SAMPLE_CONTENT,
  text,
  workHtml,
} from "./landing-dom-helpers.ts";

describe("composition variants and slot preservation", () => {
  test("layout variants reject void destinations that would discard accepted copy", () => {
    const before = landing.applyVariantOperation(
      composeWork('<p data-content-key="headline">Accepted copy</p>'),
      {
        op: "save",
        variant: {
          id: "bad-layout",
          name: "Bad layout",
          html: '<br data-content-key="headline">',
          css: "",
        },
      },
    );
    expect(() =>
      landing.applySectionOperation(before, {
        op: "apply-variant",
        id: "work",
        variant: "bad-layout",
      }),
    ).toThrow();
    expect(text(nodes(workHtml(before))[0])).toBe("Accepted copy");
  });

  test("CSS-only layout variants retain every piece of accepted content", () => {
    const before = composeWork(SAMPLE_CONTENT);
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "editorial",
        name: "Editorial",
        css: ":scope {display:grid;grid-template-columns:1fr 1fr;gap:3rem}",
      },
    });
    const after = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "editorial",
    });
    expect(workHtml(after)).toBe(workHtml(before));
    expect(after.tokens).toEqual(before.tokens);
    expect(after.sections[1]).toEqual(before.sections[1]);
  });

  test("composition variants preserve keyed rich text, images and link destinations", () => {
    const before = composeWork(SAMPLE_CONTENT);
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "reordered",
        name: "Reordered",
        html: '<section><a data-content-key="action">Default action</a><img data-content-key="image" src="https://example.com/default.png"><div data-content-key="headline">Default heading</div><div data-content-key="body">Default body</div></section>',
        css: ":scope {display:block}",
      },
    });
    const after = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "reordered",
    });
    const all = nodes(workHtml(after));
    const headline = all.find((n) => attr(n, "data-content-key") === "headline");
    const image = all.find((n) => n.tagName === "img");
    const link = all.find((n) => n.tagName === "a");
    expect(text(headline)).toBe("An accepted heading");
    expect(all.some((n) => n.tagName === "em" && text(n) === "accepted")).toBe(true);
    expect(attr(image, "src")).toBe("https://example.com/product.png");
    expect(attr(link, "href")).toBe("#proof");
  });

  test("applying a section saved as its own variant retains its styled slot IDs", () => {
    const before = composeWork(
      '<h2 id="title" data-content-key="headline">Hello <em>again</em></h2>',
      "#title{color:red}",
    );
    const beforeHeading = nodes(workHtml(before)).find((n) => n.tagName === "h2");
    const titleId = attr(beforeHeading, "id");
    const saved = landing.applyVariantOperation(before, {
      op: "save",
      variant: {
        id: "own-layout",
        name: "Own layout",
        html: workHtml(before),
        css: "#title{color:red}",
      },
    });
    const once = landing.applySectionOperation(saved, {
      op: "apply-variant",
      id: "work",
      variant: "own-layout",
    });
    const twice = landing.applySectionOperation(once, {
      op: "apply-variant",
      id: "work",
      variant: "own-layout",
    });
    for (const result of [once, twice]) {
      const all = nodes(workHtml(result));
      const heading = all.find((n) => n.tagName === "h2");
      expect(attr(heading, "id")).toBe(titleId);
      expect(text(heading)).toBe("Hello again");
      expect(all.filter((n) => attr(n, "id") === titleId)).toHaveLength(1);
    }
  });

  test("a composition variant fails before dropping a missing content slot", () => {
    const before = landing.applyVariantOperation(composeWork(SAMPLE_CONTENT), {
      op: "save",
      variant: {
        id: "lossy",
        name: "Missing image",
        html: '<h2 data-content-key="headline"></h2>',
        css: "",
      },
    });
    expect(() =>
      landing.applySectionOperation(before, {
        op: "apply-variant",
        id: "work",
        variant: "lossy",
      }),
    ).toThrow();
    expect(attr(node(workHtml(before), "photo"), "src")).toBe("https://example.com/product.png");
  });
});
