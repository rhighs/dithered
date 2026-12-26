import type { ComponentProps, ReactElement } from "react";

const VARIANTS = {
  primary:
    "bg-inverse font-semibold text-on-inverse not-aria-disabled:hover:bg-inverse-hover forced-colors:border",
  ghost:
    "border border-border bg-surface font-medium text-fg not-aria-disabled:hover:bg-hover aria-disabled:border-border/30 aria-disabled:bg-surface/30 aria-disabled:text-fg/30 forced-colors:aria-disabled:text-[GrayText]",
};

const SIZES = {
  md: "min-h-control px-3 py-0.5 text-md",
  sm: "min-h-control-sm px-2 py-0.5 text-sm",
  icon: "size-control text-md",
  "icon-sm": "size-control-sm text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  unavailable = false,
  onClick,
  ...props
}: Omit<ComponentProps<"button">, "disabled"> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  unavailable?: boolean;
}): ReactElement {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm transition-[background-color] ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      aria-disabled={unavailable || undefined}
      onClick={unavailable ? undefined : onClick}
      {...props}
    />
  );
}

export function Chip({
  wide = false,
  ...props
}: ComponentProps<"button"> & { wide?: boolean }): ReactElement {
  return (
    <button
      type="button"
      className={`rounded-xs border border-border bg-surface px-2 text-fg-2 hover:bg-hover aria-pressed:border-transparent aria-pressed:bg-selected-bg aria-pressed:text-selected-fg ${wide ? "min-h-control-sm py-1 text-sm" : "min-h-control-sm min-w-control-sm font-mono text-xs"}`}
      {...props}
    />
  );
}
