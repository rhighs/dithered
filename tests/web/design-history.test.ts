import { describe, expect, test } from "vitest";
import { DEFAULT_DESIGN, type Design } from "../../src/core/params.ts";
import { MAX_HISTORY } from "../../src/core/studio-model.ts";
import {
  commitEdit,
  type DesignHistory,
  redoEdit,
  syncDesign,
  undoEdit,
} from "../../src/web/design-history.ts";

const seeded = (seed: number): Design => ({
  ...DEFAULT_DESIGN,
  avatar: { ...DEFAULT_DESIGN.avatar, seed },
});

const start: DesignHistory = { past: [], design: seeded(1), future: [], group: null };

const edit = (
  history: DesignHistory,
  seed: number,
  at: number,
  key = "avatar.seed",
): DesignHistory => commitEdit(history, seeded(seed), { key, at });

const seeds = ({ past, design, future }: DesignHistory): [number[], number, number[]] => [
  past.map((entry) => entry.avatar.seed),
  design.avatar.seed,
  future.map((entry) => entry.avatar.seed),
];

describe("design history", () => {
  test("a commit adds one step and an equal design adds none", () => {
    const edited = commitEdit(start, seeded(2), null);
    expect(seeds(edited)).toEqual([[1], 2, []]);
    expect(commitEdit(edited, seeded(2), null)).toBe(edited);
    expect(edit(edited, 2, 0)).toBe(edited);
    expect(seeds(commitEdit(edited, seeded(3), null))).toEqual([[1, 2], 3, []]);
  });

  test("edits of one parameter join while each follows the last within 700 ms", () => {
    const grouped = edit(edit(edit(start, 2, 0), 3, 700), 4, 1400);
    expect(seeds(grouped)).toEqual([[1], 4, []]);
    expect(seeds(edit(grouped, 5, 2101))).toEqual([[1, 4], 5, []]);
    expect(seeds(edit(grouped, 5, 1500, "avatar.cells"))).toEqual([[1, 4], 5, []]);
    expect(seeds(commitEdit(grouped, seeded(5), null))).toEqual([[1, 4], 5, []]);
  });

  test("a grouped edit that returns to its start leaves no step and ends the group", () => {
    const returned = edit(edit(edit(commitEdit(start, seeded(5), null), 6, 0), 7, 100), 5, 200);
    expect(seeds(returned)).toEqual([[1], 5, []]);

    const further = edit(returned, 8, 300);
    expect(seeds(further)).toEqual([[1, 5], 8, []]);
    expect(seeds(undoEdit(further))).toEqual([[1], 5, [8]]);
  });

  test("returning to the start in a later edit is a step of its own", () => {
    expect(seeds(edit(edit(start, 2, 0), 1, 701))).toEqual([[1, 2], 1, []]);
    expect(seeds(edit(edit(start, 2, 0), 1, 100, "avatar.cells"))).toEqual([[1, 2], 1, []]);
  });

  test("undo and redo walk the steps and stop at both ends", () => {
    const edited = commitEdit(commitEdit(start, seeded(2), null), seeded(3), null);
    const undone = undoEdit(undoEdit(edited));
    expect(seeds(undone)).toEqual([[], 1, [3, 2]]);
    expect(undoEdit(undone)).toBe(undone);

    expect(seeds(redoEdit(undone))).toEqual([[1], 2, [3]]);
    const redone = redoEdit(redoEdit(undone));
    expect(redone).toEqual(edited);
    expect(redoEdit(redone)).toBe(redone);
  });

  test("a new edit clears redo and never joins the group before an undo or redo", () => {
    const grouped = edit(commitEdit(start, seeded(2), null), 3, 0);
    expect(seeds(edit(undoEdit(grouped), 4, 100))).toEqual([[1, 2], 4, []]);
    expect(seeds(edit(redoEdit(undoEdit(grouped)), 4, 100))).toEqual([[1, 2, 3], 4, []]);
  });

  test("keeps the last 50 steps in both directions", () => {
    let history = start;
    for (let seed = 2; seed <= MAX_HISTORY + 11; seed++) {
      history = commitEdit(history, seeded(seed), null);
    }
    expect(MAX_HISTORY).toBe(50);
    expect(history.past).toHaveLength(50);
    expect(history.past[0]?.avatar.seed).toBe(11);

    for (let step = 0; step < 60; step++) {
      history = undoEdit(history);
    }
    expect(history.design.avatar.seed).toBe(11);
    expect(history.future).toHaveLength(50);
  });

  test("a server sync that changes the design clears redo and ends the group", () => {
    const grouped = edit(start, 2, 0);
    const synced = syncDesign({ ...grouped, future: [seeded(9)] }, seeded(3), true);
    expect(seeds(synced)).toEqual([[1, 2], 3, []]);
    expect(seeds(edit(synced, 4, 100))).toEqual([[1, 2, 3], 4, []]);

    expect(seeds(syncDesign(undoEdit(grouped), seeded(3), false))).toEqual([[], 3, []]);
  });

  test("a server sync with an equal design keeps the steps, redo, and the group", () => {
    const undone = undoEdit(commitEdit(start, seeded(2), null));
    expect(syncDesign(undone, seeded(1), true)).toBe(undone);

    const grouped = edit(start, 2, 0);
    expect(seeds(edit(syncDesign(grouped, seeded(2), true), 3, 100))).toEqual([[1], 3, []]);
  });
});
