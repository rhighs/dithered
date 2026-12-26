import type { ComponentProps, ReactElement } from "react";

const VARIANTS = {
  primary:
    "bg-inverse font-semibold text-on-inverse enabled:hover:bg-inverse-hover forced-colors:border",
  ghost: "border border-border bg-surface font-medium text-fg enabled:hover:bg-hover",
};

const SIZES = {
  md: "min-h-control px-3 text-md",
  sm: "min-h-control-sm px-2 text-sm",
  icon: "size-control text-md",
  "icon-sm": "size-control-sm text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ComponentProps<"button"> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}): ReactElement {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm transition-[background-color,opacity] disabled:opacity-30 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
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
      className={`rounded-xs border border-border bg-surface px-2 text-fg-2 hover:bg-hover aria-pressed:border-transparent aria-pressed:bg-selected-bg aria-pressed:text-selected-fg ${wide ? "h-6.5 min-h-control-sm text-sm" : "min-h-control-sm min-w-control-sm font-mono text-xs"}`}
      {...props}
    />
  );
}
