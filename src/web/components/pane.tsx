import type { MouseEvent, ReactElement, ReactNode } from "react";
import { useMediaQuery } from "../use-media-query.ts";
import { Button } from "./button.tsx";
import { Ic } from "./controls.tsx";

const SIDES = {
  left: {
    Landmark: "nav",
    Title: "span",
    column: "(width >= 68.8125em)",
    inline: "w-(--width-rail) border-r inert:-translate-x-full",
    drawer:
      "inset-y-0 left-0 h-auto w-[min(var(--width-rail),100%-64px)] border-r [--drawer-away:-100%_0]",
  },
  right: {
    Landmark: "aside",
    Title: "h2",
    column: "(width >= 56.25em)",
    inline:
      "w-(--width-inspector-compact) justify-self-end border-l inert:translate-x-full lg:w-(--width-inspector)",
    drawer:
      "inset-x-0 top-auto bottom-0 h-1/2 w-auto rounded-t-xl border-t pt-0 [--drawer-away:0_100%] sm:inset-y-0 sm:left-auto sm:h-auto sm:w-(--width-inspector) sm:rounded-none sm:border-t-0 sm:border-l sm:pt-(--safe-top) sm:[--drawer-away:100%_0]",
  },
} as const;

const INLINE =
  "group-has-[:is(nav,aside):popover-open]/app:pointer-events-none inert:invisible inert:opacity-0 motion-safe:transition-[translate,opacity,visibility] motion-safe:duration-base motion-safe:ease-[var(--ease-snappy),var(--ease-out),var(--ease-out)]";

const DRAWER = "drawer overflow-hidden p-safe-0 shadow-lg";

export function closeDrawer(event: MouseEvent<HTMLElement>): void {
  event.currentTarget.closest<HTMLElement>(":popover-open")?.hidePopover();
}

export function Pane({
  id,
  side,
  label,
  focus,
  title,
  subtitle,
  mono = false,
  mark,
  action,
  children,
}: {
  id: string;
  side: keyof typeof SIDES;
  label: string;
  focus: boolean;
  title: string;
  subtitle: string;
  mono?: boolean;
  mark?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}): ReactElement {
  const { Landmark, Title, column, inline, drawer } = SIDES[side];
  const isInline = useMediaQuery(column);

  return (
    <Landmark
      id={id}
      aria-label={label}
      popover={isInline ? undefined : "auto"}
      inert={isInline && focus}
      className={`flex min-h-0 min-w-0 flex-col border-border bg-pane text-fg ${isInline ? `${INLINE} ${inline}` : `${DRAWER} ${drawer}`}`}
    >
      <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-border border-b bg-surface px-3 py-0.5">
        {mark}
        <Title className="whitespace-nowrap font-semibold">{title}</Title>
        <span className={`flex-1 text-fg-3 text-sm ${mono ? "font-mono" : ""}`}>{subtitle}</span>
        <div className="ml-auto flex gap-2">
          {action}
          {isInline ? null : (
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={closeDrawer}>
              <Ic name="x" size={12} />
            </Button>
          )}
        </div>
      </header>
      <div
        className={`@container/pane min-h-0 flex-1 scroll-py-2 overflow-y-auto overscroll-contain scrollbar-thin ${isInline ? "pb-(--safe-bottom)" : ""}`}
      >
        {children}
      </div>
    </Landmark>
  );
}
