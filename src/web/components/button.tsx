import type { ComponentProps, ReactElement } from "react";

const VARIANTS = {
  primary:
    "bg-inverse font-semibold text-on-inverse enabled:hover:bg-inverse-hover forced-colors:border",
  ghost: "border border-border bg-surface font-medium text-fg enabled:hover:bg-hover",
};

const SIZES = {
  md: "h-10 px-3 text-md md:h-7",
  sm: "h-6 px-2 text-sm",
  icon: "size-10 text-md md:size-7",
  "icon-sm": "size-6 text-sm",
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
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm transition-[background-color,opacity] disabled:opacity-30 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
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
      className={`rounded-xs border border-border bg-surface px-3 text-fg-2 hover:bg-hover aria-pressed:border-transparent aria-pressed:bg-selected-bg aria-pressed:text-selected-fg md:px-2 ${wide ? "h-6.5 text-sm" : "h-9 font-mono text-xs md:h-6"}`}
      {...props}
    />
  );
}
