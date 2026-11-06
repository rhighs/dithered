import { describe, expect, test } from "bun:test";
import { DECK_DEFAULTS, NO_CROP, applyDeckEdit, buildDeck, makeSlide, patchDeck, setImageAt, starterSlide } from "../src/deck.ts";

const art = { live: "", stills: [], palette: ["#000000", "#ffffff"] };
const svg = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10H0z"/></svg>')}`;

describe("deck layout library", () => {
  test("photo, process and divider retain their kinds through recipe loading", () => {
    const slides = [starterSlide("photo"), starterSlide("process"), starterSlide("divider")];
    const restored = patchDeck(DECK_DEFAULTS, { slides: JSON.parse(JSON.stringify(slides)) });
    expect(restored.slides.map((slide) => slide.kind)).toEqual(["photo", "process", "divider"]);
    expect(restored.slides[1]!.items.length).toBeGreaterThan(1);
    expect(restored.slides.every((slide) => slide.headline && slide.notes)).toBe(true);
  });

  test("photo renders supplied media and caption in every delivery mode", () => {
    const deck = patchDeck(DECK_DEFAULTS, { slides: [makeSlide("photo", { image: svg, headline: "Field research", body: "At the workshop, October 2026." })] });
    for (const mode of ["editor", "present", "thumb"] as const) {
      const html = buildDeck(deck, art, { mode });
      expect(html).toContain('<figure class="photo-frame"');
      expect(html).toContain(svg);
      expect(html).toContain("Field research");
      expect(html).toContain("At the workshop, October 2026.");
    }
  });

  test("process presents ordered real items and keeps existing edit/image slot semantics", () => {
    const first = { title: "Research", value: "Week 1", body: "Talk with customers.", image: "", crop: { x: 20, y: 30, z: 2, s: 0 } };
    const second = { title: "Prototype", value: "Week 2", body: "Test the workflow.", image: "", crop: NO_CROP };
    const before = patchDeck(DECK_DEFAULTS, { slides: [makeSlide("process", { headline: "A repeatable method", items: [first, second] })] });
    const edited = applyDeckEdit(before, { dither: "deck", slide: 0, key: "item:0:title", value: "Discover" });
    const imported = setImageAt(edited, 0, "item:0", svg);
    expect(imported.slides[0]!.items[0]!.crop).toEqual(NO_CROP);
    expect(imported.slides[0]!.items[1]).toEqual(before.slides[0]!.items[1]);
    const html = buildDeck(imported, art, { mode: "present" });
    expect(html).toContain('<ol class="process-steps n2">');
    expect(html.indexOf("Discover")).toBeLessThan(html.indexOf("Prototype"));
    expect(html).toContain("Talk with customers.");
    expect(html).toContain("Week 1");
    expect(html).toContain(svg);
  });

  test("divider keeps its authored section label when ordinary slide labels are disabled", () => {
    const deck = patchDeck(DECK_DEFAULTS, { tokens: { labels: false }, slides: [makeSlide("divider", { eyebrow: "02 · The approach", headline: "Make room for the next chapter", body: "A clear change of pace." })] });
    const html = buildDeck(deck, art, { mode: "thumb" });
    expect(html).toContain("02 · The approach");
    expect(html).toContain("Make room for the next chapter");
    expect(html).toContain("A clear change of pace.");
    expect(html).toContain('<div class="main divider">');
  });

  test("image header marks are portable without the inline SVG text limit", () => {
    const mark = `data:image/png;base64,${"A".repeat(24_000)}`;
    const deck = patchDeck(DECK_DEFAULTS, { mark, slides: [makeSlide("cover", { headline: "Custom identity" })] });
    expect(deck.mark).toBe(mark);
    expect(buildDeck(deck, art, { mode: "thumb" })).toContain(`<img src="${mark}" alt=""`);
    expect(patchDeck(deck, { mark: `data:image/png;base64,${"A".repeat(4_000_000)}` }).mark).toBe(mark);
    expect(buildDeck(patchDeck(deck, { mark: "none" }), art, { mode: "thumb" })).not.toContain(`<img src="${mark}"`);
  });
});
