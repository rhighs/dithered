import type { ComponentProps, ReactElement, ReactNode } from "react";

const LAYOUTS = {
  column: "flex flex-col gap-1",
  inline: "flex items-center justify-between gap-1",
  action: "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1",
};

export function Field({
  id,
  label,
  layout = "column",
  children,
  ...props
}: ComponentProps<"div"> & {
  id: string;
  label: string;
  layout?: keyof typeof LAYOUTS;
}): ReactElement {
  return (
    <div className={LAYOUTS[layout]} {...props}>
      <label htmlFor={id} className="col-span-full text-fg-2 text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }): ReactElement {
  return <p className="text-fg-3 text-xs">{children}</p>;
}

export function Caption({ children }: { children: ReactNode }): ReactElement {
  return (
    <span className="font-semibold text-2xs text-fg-3 uppercase tracking-caps">{children}</span>
  );
}

export function ColorSwatch({
  color,
  tip,
  onPick,
  ...props
}: Omit<ComponentProps<"input">, "color"> & {
  color: string;
  tip?: string;
  onPick: (color: string) => void;
}): ReactElement {
  return (
    <label
      className="focus-ring-within relative block size-control-sm shrink-0 cursor-pointer rounded-xs inset-ring inset-ring-edge forced-color-adjust-none"
      style={{ background: color }}
      data-tip={tip}
    >
      <input
        type="color"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        value={color}
        onChange={(event) => onPick(event.target.value)}
        {...props}
      />
    </label>
  );
}
