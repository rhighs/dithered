import { parseFragment } from "parse5";
import { describe, expect, test } from "vitest";
import {
  applySectionOperation,
  buildLanding,
  fontLink,
  getEditableRoot,
  LANDING_DEFAULTS,
  patchLanding,
} from "../../src/core/landing/index.ts";

function defined<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) {
    throw new Error(`missing: ${label}`);
  }
  return value;
}

type Node = {
  tagName?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: Node[];
  value?: string;
};

function nodes(html: string): Node[] {
  const found: Node[] = [];
  const visit = (node: Node): void => {
    if (node.tagName) {
      found.push(node);
    }
    node.childNodes?.forEach(visit);
  };
  visit(parseFragment(html) as Node);
  return found;
}

const attr = (node: Node, name: string) =>
  node.attrs?.find((attribute) => attribute.name === name)?.value;

const text = (node: Node): string => node.value ?? node.childNodes?.map(text).join("") ?? "";

describe("expanded landing library", () => {
  test.each(["columns", "steps", "faq", "quote"] as const)(
    "%s keeps its content container separate from the full section shell",
    (layout) => {
      const page = applySectionOperation(LANDING_DEFAULTS, {
        op: "add",
        layout,
        patch: {
          headline: "An authored introduction",
          body: "The accepted supporting copy.",
          items: [{ headline: "First authored item", body: "The accepted item detail." }],
        },
      });
      const id = defined(page.sections[0], "added section").id;
      const section = defined(
        nodes(buildLanding(page, "")).find(
          (node) => node.tagName === "section" && attr(node, "data-section-id") === id,
        ),
        "rendered section",
      );
      const children = section.childNodes?.filter((node) => node.tagName) ?? [];
      const container = defined(children.at(-1), "section container");
      const shellClasses = new Set(attr(section, "class")?.split(/\s+/));
      expect(
        attr(container, "class")
          ?.split(/\s+/)
          .some((name) => shellClasses.has(name)),
      ).toBe(false);

      if (layout === "quote") {
        expect(container.tagName).toBe("figure");
        expect(
          container.childNodes
            ?.filter((node) => node.tagName)
            .map((node) => [node.tagName, text(node)]),
        ).toEqual([
          ["blockquote", "An authored introduction"],
          ["figcaption", "The accepted supporting copy."],
        ]);
      } else {
        expect(children).toHaveLength(2);
        expect(
          children[0]?.childNodes
            ?.filter((node) => node.tagName)
            .map((node) => [node.tagName, text(node)]),
        ).toEqual([
          ["h2", "An authored introduction"],
          ["p", "The accepted supporting copy."],
        ]);
        const items = container.childNodes?.filter((node) => node.tagName) ?? [];
        const firstItem = defined(items[0], "first container item");
        expect(items).toHaveLength(1);
        expect(text(firstItem)).toBe("First authored itemThe accepted item detail.");
        if (layout === "steps") {
          expect([container.tagName, firstItem.tagName]).toEqual(["ol", "li"]);
        }
        if (layout === "faq") {
          expect(firstItem.tagName).toBe("details");
        }
      }

      expect(getEditableRoot(patchLanding(page, {}), id).html).toBe(getEditableRoot(page, id).html);
    },
  );

  test("a gallery accepts independent real images beyond its initial slots and round trips without drift", () => {
    const generated = applySectionOperation(LANDING_DEFAULTS, { op: "add", layout: "gallery" });
    const id = defined(generated.sections[0], "gallery section").id;
    const initial = getEditableRoot(generated, id);
    const slots = nodes(initial.html).filter((node) =>
      attr(node, "class")?.includes("gallery-slot"),
    );
    expect(slots).toHaveLength(3);

    let page = generated;
    for (const [index, slot] of slots.entries()) {
      page = applySectionOperation(page, {
        op: "element",
        id,
        node: defined(attr(slot, "data-node-id"), "slot node id"),
        change: {
          kind: "html",
          html: `<img src="https://example.com/${index}.png" alt="Work ${index}">`,
        },
      });
    }

    const grid = defined(
      nodes(getEditableRoot(page, id).html).find(
        (node) => attr(node, "class") === "section-gallery-grid",
      ),
      "gallery grid",
    );
    page = applySectionOperation(page, {
      op: "element",
      id,
      node: defined(attr(grid, "data-node-id"), "grid node id"),
      change: {
        kind: "insert",
        where: "end",
        html: '<img src="https://example.com/extra.png" alt="Extra work">',
      },
    });

    expect(
      nodes(getEditableRoot(page, id).html)
        .filter((node) => node.tagName === "img")
        .map((node) => attr(node, "src")),
    ).toEqual([
      "https://example.com/0.png",
      "https://example.com/1.png",
      "https://example.com/2.png",
      "https://example.com/extra.png",
    ]);
    expect(getEditableRoot(patchLanding(page, {}), id).html).toBe(getEditableRoot(page, id).html);
    expect(getEditableRoot(generated, id).html).toBe(initial.html);
  });

  test("FAQ uses native disclosures with authored question and answer content", () => {
    const page = applySectionOperation(LANDING_DEFAULTS, {
      op: "add",
      layout: "faq",
      patch: {
        items: [{ headline: "Can I bring my own images?", body: "Yes, upload your own work." }],
      },
    });
    const content = nodes(getEditableRoot(page, defined(page.sections[0], "faq section").id).html);
    expect(content.filter((node) => node.tagName === "details")).toHaveLength(1);
    expect(content.filter((node) => node.tagName === "summary").map(text)).toEqual([
      "Can I bring my own images?",
    ]);
    expect(
      content.some((node) => node.tagName === "p" && text(node) === "Yes, upload your own work."),
    ).toBe(true);
  });

  test("quote separates authored quotation and attribution", () => {
    const page = applySectionOperation(LANDING_DEFAULTS, {
      op: "add",
      layout: "quote",
      patch: { headline: "Make room for the work.", body: "Alex, designer" },
    });
    const content = nodes(
      getEditableRoot(page, defined(page.sections[0], "quote section").id).html,
    );
    expect(content.filter((node) => node.tagName === "blockquote").map(text)).toEqual([
      "Make room for the work.",
    ]);
    expect(content.filter((node) => node.tagName === "figcaption").map(text)).toEqual([
      "Alex, designer",
    ]);
  });

  test("header image marks stay canonical after materialization", () => {
    const generated = patchLanding(LANDING_DEFAULTS, { mark: "https://example.com/brand.svg" });
    const root = getEditableRoot(generated, "page:header");
    const image = defined(
      nodes(root.html).find((node) => node.tagName === "img"),
      "header image",
    );
    expect(attr(image, "src")).toBe("https://example.com/brand.svg");
    expect(attr(image, "alt")).toBe("");
    const owned = applySectionOperation(generated, {
      op: "element",
      id: root.id,
      node: defined(attr(image, "data-node-id"), "header image node id"),
      change: { kind: "attributes", values: { src: "https://example.com/new.svg" } },
    });
    const changed = patchLanding(owned, { mark: "https://example.com/stale.svg" });
    expect(
      nodes(getEditableRoot(changed, root.id).html)
        .filter((node) => node.tagName === "img")
        .map((node) => attr(node, "src")),
    ).toEqual(["https://example.com/new.svg"]);
  });

  test("oversized header images fail without truncating the accepted logo", () => {
    const page = patchLanding(LANDING_DEFAULTS, { mark: "https://example.com/accepted.svg" });
    expect(() =>
      patchLanding(page, { mark: `data:image/png;base64,${"A".repeat(4_000_000)}` }),
    ).toThrow("Header logo is too large");
    expect(page.mark).toBe("https://example.com/accepted.svg");
  });

  test("custom Google font names are encoded without losing curated weight ranges", () => {
    const html = fontLink({
      display: "Source Serif 4",
      body: "A Custom Family",
      mono: "DM Mono",
    });
    expect(html).toContain("family=Source+Serif+4:wght@200..900");
    expect(html).toContain("family=A+Custom+Family");
    expect(html).toContain("family=DM+Mono:wght@300;400;500");
  });
});
