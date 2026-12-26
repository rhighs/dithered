import { describe, expect, test } from "vitest";
import { type PopoverSide, placePopover } from "../../src/web/popover-placement.ts";

const VIEW = { width: 800, height: 600 };

const NONE = { left: 0, top: 0 };

const point = (x: number, y: number) => ({ left: x, top: y, right: x, bottom: y });

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe("placePopover", () => {
  test("opens a menu down and to the right of the pointer, overlapping it", () => {
    expect(
      placePopover("under", point(300, 200), { width: 220, height: 300 }, VIEW, {
        left: -3,
        top: -3,
      }),
    ).toEqual({ left: 297, top: 197 });
  });

  test("keeps the pointer over a menu opened in each corner", () => {
    const size = { width: 220, height: 300 };
    for (const [x, y] of [
      [3, 3],
      [797, 3],
      [3, 597],
      [797, 597],
      [400, 300],
    ] as const) {
      const { left, top } = placePopover("under", point(x, y), size, VIEW, { left: -3, top: -3 });
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(left + size.width).toBeLessThanOrEqual(VIEW.width);
      expect(top + size.height).toBeLessThanOrEqual(VIEW.height);
      expect(x >= left && x <= left + size.width && y >= top && y <= top + size.height).toBe(true);
    }
  });

  test("centres a tooltip under its button, flips it over the button, and keeps it inside", () => {
    const size = { width: 100, height: 20 };
    const gap = { left: 6, top: 6 };
    expect(placePopover("centered", box(300, 100, 40, 28), size, VIEW, gap)).toEqual({
      left: 270,
      top: 134,
    });
    expect(placePopover("centered", box(300, 560, 40, 28), size, VIEW, gap)).toEqual({
      left: 270,
      top: 534,
    });
    expect(placePopover("centered", box(0, 100, 40, 28), size, VIEW, gap).left).toBe(0);
    expect(placePopover("centered", box(760, 100, 40, 28), size, VIEW, gap).left).toBe(700);
  });

  test("puts a submenu after its item, else before it, else over the far side of the menu", () => {
    const size = { width: 220, height: 500 };
    const gap = { left: 5, top: -5 };
    const place = (left: number, width = VIEW.width) =>
      placePopover("after", box(left, 200, 210, 28), size, { ...VIEW, width }, gap);
    expect(place(100)).toEqual({ left: 315, top: 100 });
    expect(place(500)).toEqual({ left: 275, top: 100 });
    expect(place(10, 375).left).toBe(155);
    expect(place(155, 375).left).toBe(0);
  });

  test.each<PopoverSide>(["under", "centered", "after"])(
    "pins a popover larger than the window to its top left corner, opened %s",
    (side) => {
      const size = { width: 900, height: 700 };
      expect(placePopover(side, box(700, 500, 40, 28), size, VIEW, NONE)).toEqual(NONE);
    },
  );
});
