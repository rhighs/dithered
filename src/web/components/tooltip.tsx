import { type ReactElement, useEffect, useRef } from "react";
import { movePopover, showPopoverBeside } from "../popover-placement.ts";

const TOOLTIP_ID = "tooltip";

const DELAY_MS = 500;

export function tip(
  text: string,
  description = text,
): { "data-tip": string; interestfor: string; "aria-description": string } {
  return { "data-tip": text, interestfor: TOOLTIP_ID, "aria-description": description };
}

function tipOf(target: EventTarget | null): HTMLElement | null {
  const el = target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;
  const isServed =
    !el ||
    el.matches(":disabled") ||
    ("interestForElement" in el && el.hasAttribute("interestfor"));
  return isServed ? null : el;
}

export function Tooltip(): ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }

    let shown: HTMLElement | null = null;
    let wanted: HTMLElement | null = null;
    let timer = 0;

    const describe = (source: HTMLElement): void => {
      shown = source;
      el.textContent = source.dataset["tip"] ?? "";
    };

    const want = (next: HTMLElement | null): void => {
      if (next === wanted) {
        return;
      }

      window.clearTimeout(timer);
      wanted = next;
      if (next === shown) {
        return;
      }

      timer = window.setTimeout(() => {
        el.hidePopover();
        if (next) {
          describe(next);
          showPopoverBeside(el, next, "centered");
        }
      }, DELAY_MS);
    };

    const focusedTip = (): HTMLElement | null =>
      document.activeElement?.matches(":focus-visible") ? tipOf(document.activeElement) : null;

    const onPointerOver = ({ target, pointerType }: PointerEvent): void => {
      if (pointerType === "touch") {
        return;
      }

      const isOverTip = target instanceof Node && el.contains(target);
      want((isOverTip ? tipOf(shown) : tipOf(target)) ?? focusedTip());
    };

    const onFocusIn = (): void => want(focusedTip());
    const onFocusOut = (): void => want(null);

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        el.hidePopover();
      }
    };

    const onInterest = ({ source }: InterestEvent): void => {
      window.clearTimeout(timer);
      wanted = null;
      if (source) {
        el.hidePopover();
        describe(source);
      }
    };

    const onToggle = (event: ToggleEvent): void => {
      if (event.newState === "open" && shown) {
        movePopover(el, shown, "centered");
        return;
      }

      shown = null;
      el.textContent = "";
    };

    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKeyDown);
    el.addEventListener("interest", onInterest);
    el.addEventListener("toggle", onToggle);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("interest", onInterest);
      el.removeEventListener("toggle", onToggle);
    };
  }, []);

  return (
    <div
      ref={ref}
      id={TOOLTIP_ID}
      popover="hint"
      role="tooltip"
      className="tip-centered wrap-anywhere m-1.5 w-max max-w-60 animate-fade-fast rounded-xs bg-inverse px-1.75 py-0.75 font-medium text-on-inverse text-xs shadow-sm forced-colors:border"
    />
  );
}
