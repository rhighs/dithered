import { describe, expect, test } from "vitest";
import { nextIndex } from "../../src/web/components/roving-focus.ts";

describe("nextIndex", () => {
  test.each([
    ["ArrowRight", 0, 1],
    ["ArrowRight", 2, 0],
    ["ArrowDown", 0, 1],
    ["ArrowDown", 2, 0],
    ["ArrowLeft", 2, 1],
    ["ArrowLeft", 0, 2],
    ["ArrowUp", 2, 1],
    ["ArrowUp", 0, 2],
    ["Home", 2, 0],
    ["End", 0, 2],
  ] as const)("%s in a row of three goes from %i to %i", (key, from, to) => {
    expect(nextIndex(key, from, 3)).toBe(to);
  });

  test.each([
    ["ArrowDown", 0, 2],
    ["ArrowDown", 3, 1],
    ["ArrowDown", 4, 0],
    ["ArrowUp", 4, 2],
    ["ArrowUp", 0, 4],
    ["ArrowUp", 1, 3],
    ["ArrowRight", 1, 2],
    ["ArrowLeft", 0, 4],
  ] as const)("%s in two columns with a short last row goes from %i to %i", (key, from, to) => {
    expect(nextIndex(key, from, 5, 2)).toBe(to);
  });

  test("other keys and a single option keep their place", () => {
    expect(nextIndex("Enter", 1, 3)).toBeNull();
    expect(nextIndex("Tab", 1, 3)).toBeNull();
    expect(nextIndex("ArrowUp", 0, 1)).toBe(0);
  });
});
