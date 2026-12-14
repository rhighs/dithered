import { describe, expect, test } from "vitest";
import * as landing from "../../src/core/landing/index.ts";
import {
  applyEdit,
  applyLandingUpdate,
  LANDING_DEFAULTS,
  patchLanding,
} from "../../src/core/landing/index.ts";
import { BACKGROUND_DEFAULTS } from "../../src/core/params.ts";

function defined<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) {
    throw new Error(`missing: ${label}`);
  }
  return value;
}

const page = () =>
  patchLanding(LANDING_DEFAULTS, {
    headline: "Keep the hero",
    sections: [
      {
        id: "workflow",
        layout: "text",
        headline: "How it works",
        body: "A real workflow.",
        image: "",
        alt: "",
        items: [],
      },
      {
        id: "proof",
        layout: "columns",
        headline: "Evidence",
        body: "",
        image: "",
        alt: "",
        items: [{ headline: "Measured", body: "From real runs." }],
      },
    ],
  });

describe("landing section edits", () => {
  test("loading an older recipe retains its hero and starts without sections", () => {
    const restored = patchLanding(LANDING_DEFAULTS, {
      headline: "An existing page",
      tokens: { accent: "#f98765" },
    });
    expect(restored.headline).toBe("An existing page");
    expect(restored.tokens.accent).toBe("#f98765");
    expect(restored.sections).toEqual([]);
  });

  test("editing a section preserves its identity, neighbors, hero and shared look", () => {
    const before = page();
    const after = landing.applySectionOperation(before, {
      op: "edit",
      id: "workflow",
      patch: { headline: "A clearer explanation" },
    });
    const firstAfter = defined(after.sections[0], "first section after edit");
    const firstBefore = defined(before.sections[0], "first section before edit");
    expect(firstAfter.id).toBe("workflow");
    expect(firstAfter.headline).toBe("A clearer explanation");
    expect(after.sections[1]).toEqual(before.sections[1]);
    expect(after.headline).toBe(before.headline);
    expect(after.fonts).toEqual(before.fonts);
    expect(after.tokens).toEqual(before.tokens);
    expect(firstBefore.headline).toBe("How it works");
  });

  test("a duplicate has independent content and a fresh identity immediately after its source", () => {
    const before = page();
    const copied = landing.applySectionOperation(before, { op: "duplicate", id: "proof" });
    const duplicate = defined(copied.sections[2], "duplicated section");
    expect(copied.sections.map((s) => s.id)).toEqual(["workflow", "proof", duplicate.id]);
    expect(duplicate.id).not.toBe("proof");
    const edited = landing.applySectionOperation(copied, {
      op: "edit",
      id: duplicate.id,
      patch: { items: [{ headline: "Independent", body: "Only this copy." }] },
    });
    expect(defined(edited.sections[1], "original section").items).toEqual(
      defined(before.sections[1], "original section before").items,
    );
    expect(
      defined(defined(edited.sections[2], "edited duplicate").items[0], "first item").headline,
    ).toBe("Independent");
  });

  test("moving uses the final index and removing the last section returns to a hero-only page", () => {
    const moved = landing.applySectionOperation(page(), { op: "move", id: "workflow", to: 1 });
    expect(moved.sections.map((s) => s.id)).toEqual(["proof", "workflow"]);
    const one = landing.applySectionOperation(moved, { op: "remove", id: "proof" });
    const none = landing.applySectionOperation(one, { op: "remove", id: "workflow" });
    expect(none.sections).toEqual([]);
    expect(none.headline).toBe("Keep the hero");
  });

  test("unknown section IDs fail rather than editing an unintended section", () => {
    const before = page();
    expect(() =>
      landing.applySectionOperation(before, {
        op: "edit",
        id: "missing",
        patch: { headline: "Wrong" },
      }),
    ).toThrow();
    expect(before.sections.map((s) => s.headline)).toEqual(["How it works", "Evidence"]);
  });

  test("inline section text does not fall through to the hero headline", () => {
    const before = page();
    const after = applyEdit(before, {
      dither: "section-text",
      id: "workflow",
      key: "headline",
      value: "Edited on the canvas",
    });
    expect(defined(after.sections[0], "edited section").headline).toBe("Edited on the canvas");
    expect(after.headline).toBe("Keep the hero");
  });

  test("applyLandingUpdate applies preset, patch, variants, and sections atomically", () => {
    const start = page();
    const updated = applyLandingUpdate(start, BACKGROUND_DEFAULTS, {
      preset: "editorial",
      patch: { brand: "Orbit" },
      variants: [
        {
          op: "save",
          variant: {
            id: "grid-two",
            name: "Two column",
            css: ":scope { display: grid; gap: 2rem }",
          },
        },
      ],
      sections: [{ op: "apply-variant", id: "workflow", variant: "grid-two" }],
    });

    expect(updated.landing.brand).toBe("Orbit");
    expect(updated.landing.sectionVariants.map((entry) => entry.id)).toEqual(["grid-two"]);
    expect(defined(updated.landing.sections[0], "updated workflow section").variant).toBe(
      "grid-two",
    );
    expect(updated.background.pattern).toBe("folds");

    expect(() =>
      applyLandingUpdate(start, BACKGROUND_DEFAULTS, {
        patch: { brand: "ShouldNotStick" },
        sections: [{ op: "remove", id: "nonexistent" }],
      }),
    ).toThrow(/Unknown section/);
    expect(start.brand).toBe("Studio");
  });
});
