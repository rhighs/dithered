export type PopoverSide = "under" | "centered" | "after";

type Box = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type Size = {
  width: number;
  height: number;
};

type Point = {
  left: number;
  top: number;
};

const clamp = (at: number, most: number): number => Math.max(0, Math.min(at, most));

export function placePopover(
  side: PopoverSide,
  source: Box,
  size: Size,
  view: Size,
  margin: Point,
): Point {
  const mostLeft = view.width - size.width;
  const mostTop = view.height - size.height;

  if (side === "after") {
    const after = source.right + margin.left;
    const before = source.left - margin.left - size.width;
    const isLeft = after > mostLeft && source.left + source.right > view.width;
    return {
      left: clamp(isLeft ? before : after, mostLeft),
      top: clamp(source.top + margin.top, mostTop),
    };
  }

  const under = source.bottom + margin.top;
  const over = source.top - margin.top - size.height;
  const left =
    side === "centered" ? (source.left + source.right - size.width) / 2 : source.left + margin.left;
  return {
    left: clamp(left, mostLeft),
    top: clamp(under > mostTop && over >= 0 ? over : under, mostTop),
  };
}

export function movePopover(el: HTMLElement, source: HTMLElement, side: PopoverSide): void {
  if (CSS.supports("position-area: block-end")) {
    return;
  }

  const style = getComputedStyle(el);
  const margin = {
    left: Number.parseFloat(style.marginLeft),
    top: Number.parseFloat(style.marginTop),
  };
  const { left, top } = placePopover(
    side,
    source.getBoundingClientRect(),
    { width: el.offsetWidth, height: el.offsetHeight },
    { width: innerWidth, height: innerHeight },
    margin,
  );
  el.style.left = `${left - margin.left}px`;
  el.style.top = `${top - margin.top}px`;
}

export function showPopoverBeside(el: HTMLElement, source: HTMLElement, side: PopoverSide): void {
  el.showPopover({ source });
  movePopover(el, source, side);
}
