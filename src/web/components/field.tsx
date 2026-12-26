import type { ComponentProps, ReactElement, ReactNode } from "react";

const LAYOUTS = {
  column: "flex flex-col gap-1",
  inline: "flex items-center justify-between gap-1",
  action: "grid grid-cols-[minmax(0,1fr)_auto] gap-1",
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

export function Group({
  title,
  disabled = false,
  children,
}: {
  title?: string;
  disabled?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-3 disabled:pointer-events-none disabled:opacity-40"
      disabled={disabled}
    >
      {title ? (
        <legend className="mb-1 font-semibold text-2xs text-fg-3 uppercase tracking-caps">
          {title}
        </legend>
      ) : null}
      {children}
    </fieldset>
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
