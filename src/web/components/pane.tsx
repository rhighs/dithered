import type { ReactElement, ReactNode } from "react";

const SIDES = {
  left: "border-r max-lg:hidden",
  right: "border-t md:border-t-0 md:border-l md:group-data-focus/app:border-l-0",
};

export function Pane({
  side,
  title,
  subtitle,
  mono = false,
  mark,
  action,
  children,
}: {
  side: keyof typeof SIDES;
  title: string;
  subtitle: string;
  mono?: boolean;
  mark?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}): ReactElement {
  return (
    <aside
      className={`flex min-h-0 flex-col border-border bg-pane group-data-focus/app:invisible group-data-focus/app:overflow-hidden group-data-focus/app:border-0 max-md:group-data-focus/app:hidden ${SIDES[side]}`}
    >
      <header className="flex h-11 shrink-0 items-center gap-2 border-border border-b bg-surface px-3">
        {mark}
        <span className="whitespace-nowrap font-semibold">{title}</span>
        <span className={`min-w-0 flex-1 truncate text-fg-3 text-sm ${mono ? "font-mono" : ""}`}>
          {subtitle}
        </span>
        {action}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto max-md:overflow-visible">{children}</div>
    </aside>
  );
}
