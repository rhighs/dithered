import ArrowDataTransferHorizontalIcon from "@hugeicons/core-free-icons/ArrowDataTransferHorizontalIcon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import CodeIcon from "@hugeicons/core-free-icons/CodeIcon";
import ComputerIcon from "@hugeicons/core-free-icons/ComputerIcon";
import ContrastIcon from "@hugeicons/core-free-icons/ContrastIcon";
import Cursor01Icon from "@hugeicons/core-free-icons/Cursor01Icon";
import CursorDisabledIcon from "@hugeicons/core-free-icons/CursorDisabled01Icon";
import DiceIcon from "@hugeicons/core-free-icons/DiceIcon";
import Download04Icon from "@hugeicons/core-free-icons/Download04Icon";
import FullScreenIcon from "@hugeicons/core-free-icons/FullScreenIcon";
import GridViewIcon from "@hugeicons/core-free-icons/GridViewIcon";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import ImageUploadIcon from "@hugeicons/core-free-icons/ImageUploadIcon";
import Link01Icon from "@hugeicons/core-free-icons/Link01Icon";
import MinusSignIcon from "@hugeicons/core-free-icons/MinusSignIcon";
import Moon02Icon from "@hugeicons/core-free-icons/Moon02Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import PauseIcon from "@hugeicons/core-free-icons/PauseIcon";
import PlayIcon from "@hugeicons/core-free-icons/PlayIcon";
import PlusSignIcon from "@hugeicons/core-free-icons/PlusSignIcon";
import RotateCcwIcon from "@hugeicons/core-free-icons/RotateCcwIcon";
import ShuffleIcon from "@hugeicons/core-free-icons/ShuffleIcon";
import SlidersHorizontalIcon from "@hugeicons/core-free-icons/SlidersHorizontalIcon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import Sun03Icon from "@hugeicons/core-free-icons/Sun03Icon";
import Undo02Icon from "@hugeicons/core-free-icons/Undo02Icon";
import Video01Icon from "@hugeicons/core-free-icons/Video01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useRef,
} from "react";
import type { ThemePreference } from "../theme.ts";
import { Field } from "./field.tsx";
import { tip } from "./tooltip.tsx";

const ICONS = {
  shuffle: ShuffleIcon,
  download: Download04Icon,
  link: Link01Icon,
  play: PlayIcon,
  pause: PauseIcon,
  undo: Undo02Icon,
  plus: PlusSignIcon,
  minus: MinusSignIcon,
  swap: ArrowDataTransferHorizontalIcon,
  sun: Sun03Icon,
  moon: Moon02Icon,
  system: ComputerIcon,
  dice: DiceIcon,
  sparkle: SparklesIcon,
  image: Image01Icon,
  upload: ImageUploadIcon,
  x: Cancel01Icon,
  film: Video01Icon,
  code: CodeIcon,
  pointer: Cursor01Icon,
  pointerOff: CursorDisabledIcon,
  dither: GridViewIcon,
  invert: ContrastIcon,
  focus: FullScreenIcon,
  sliders: SlidersHorizontalIcon,
  more: MoreHorizontalIcon,
  reset: RotateCcwIcon,
} as const;

export type IconName = keyof typeof ICONS;

export function Ic({ name, size = 14 }: { name: IconName; size?: number }): ReactElement {
  return (
    <HugeiconsIcon
      icon={ICONS[name]}
      size={size}
      strokeWidth={1.5}
      className="shrink-0"
      aria-hidden="true"
    />
  );
}

export const CHEVRON =
  "before:mr-2 before:box-content before:size-1.5 before:shrink-0 before:-rotate-45 before:border-fg-4 before:border-r-[1.5px] before:border-b-[1.5px] motion-safe:before:transition-[rotate] motion-safe:before:duration-base aria-expanded:before:-mt-0.75 aria-expanded:before:rotate-45 group-open/section:before:-mt-0.75 group-open/section:before:rotate-45";

export function Section({
  title,
  count,
  defaultOpen = true,
  children,
}: {
  title: string;
  count?: string | undefined;
  defaultOpen?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <details className="group/section disclosure border-border border-b" open={defaultOpen}>
      <summary
        className={`flex min-h-control cursor-pointer select-none items-center px-3 py-2.5 text-xs -outline-offset-2 [&::-webkit-details-marker]:hidden ${CHEVRON}`}
      >
        <h5 className="font-semibold text-fg-2 uppercase tracking-caps">{title}</h5>
        {count ? <span className="ml-auto pl-2 font-medium text-fg-3">{count}</span> : null}
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-4">{children}</div>
    </details>
  );
}

const STEP_BY_KEY: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

export function Segmented<T extends string>({
  label,
  options,
  value,
  className = "",
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode; tip?: string }[];
  value: T;
  className?: string;
  onChange: (next: T) => void;
}): ReactElement {
  const onKeyDown = (event: KeyboardEvent<HTMLFieldSetElement>): void => {
    const step = STEP_BY_KEY[event.key];
    if (step === undefined) {
      return;
    }

    const index = options.findIndex((option) => option.value === value);
    const nextIndex = (index + step + options.length) % options.length;
    const next = options[nextIndex];
    if (!next) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.nativeEvent.stopPropagation();
    onChange(next.value);
    event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[nextIndex]?.focus();
  };

  return (
    <fieldset
      className={`flex min-w-0 gap-0.5 rounded-md border border-border bg-sunken p-0.5 ${className}`}
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {options.map((option) => {
        const hasVisibleText = typeof option.label === "string" || typeof option.label === "number";

        return (
          <button
            key={option.value}
            type="button"
            className="flex min-h-control-sm flex-1 select-none items-center justify-center gap-1.25 whitespace-nowrap rounded-segment px-1 font-medium text-fg-3 text-sm hover:text-fg aria-pressed:bg-raised aria-pressed:text-fg aria-pressed:shadow-raised"
            aria-pressed={option.value === value}
            aria-label={hasVisibleText ? undefined : option.tip}
            tabIndex={option.value === value ? 0 : -1}
            onClick={() => onChange(option.value)}
            {...(option.tip ? tip(option.tip, hasVisibleText ? option.tip : "") : {})}
          >
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      className="group inline-flex min-h-control-sm select-none items-center gap-2 self-start text-fg-2 text-sm"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <i className="relative h-3.75 w-6.5 rounded-full bg-border-strong transition-[background-color] duration-base after:absolute after:top-0.5 after:left-0.5 after:size-2.75 after:rounded-full after:bg-raised motion-safe:after:transition-[translate] motion-safe:after:duration-base motion-safe:after:ease-spring group-aria-checked:bg-inverse group-aria-checked:after:translate-x-2.75 forced-colors:group-aria-checked:bg-accent" />
      <span>{label}</span>
    </button>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  reset,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  reset: number;
  format?: (value: number) => string;
  onChange: (next: number) => void;
}): ReactElement {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  const shown = format ? format(value) : step >= 1 ? String(Math.round(value)) : value.toFixed(2);

  return (
    <div className="grid grid-cols-[1fr_auto] gap-y-1">
      <label
        htmlFor={id}
        className="cursor-default select-none text-fg-2 text-sm"
        onDoubleClick={() => onChange(reset)}
      >
        {label}
      </label>
      <output htmlFor={id} className="font-mono text-fg-3 text-xs">
        {shown}
      </output>
      <div className="col-span-full flex">
        <input
          ref={input}
          id={id}
          type="range"
          className="h-control-sm w-full min-w-0 focus-visible:outline-hidden"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ "--pct": `${pct}%` } as CSSProperties}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <button
          type="button"
          className={`grid size-control-sm shrink-0 place-items-center rounded-xs text-fg-3 hover:text-fg ${value === reset ? "invisible" : ""}`}
          aria-label={`Reset ${label}`}
          onClick={() => {
            onChange(reset);
            input.current?.focus();
          }}
          {...tip(`Reset ${label}`, "")}
        >
          <Ic name="reset" size={12} />
        </button>
      </div>
    </div>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (next: T) => void;
}): ReactElement {
  const id = useId();

  return (
    <Field id={id} label={label}>
      <select
        id={id}
        className="h-7.5 min-h-control-sm rounded-sm border border-border bg-surface px-2"
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Row({ children }: { children: ReactNode }): ReactElement {
  return <div className="flex flex-wrap gap-1.5">{children}</div>;
}

export function QuickToggle({
  on,
  icon,
  label,
  keyHint,
  onClick,
}: {
  on?: boolean;
  icon: IconName;
  label: string;
  keyHint: string;
  onClick: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="grid min-h-control-sm min-w-control place-items-center rounded-sm text-fg-3 transition-colors hover:text-fg aria-pressed:bg-raised aria-pressed:text-fg aria-pressed:shadow-raised"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      {...tip(`${label} (${keyHint})`)}
    >
      <Ic name={icon} size={15} />
    </button>
  );
}

const THEME_CHOICES: readonly {
  value: ThemePreference;
  label: string;
  icon: "sun" | "system" | "moon";
}[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "system", label: "Match system", icon: "system" },
  { value: "dark", label: "Dark", icon: "moon" },
];

export function ThemeToggle({
  value,
  onChange,
}: {
  value: ThemePreference;
  onChange: (next: ThemePreference) => void;
}): ReactElement {
  return (
    <fieldset
      className="inline-flex min-w-0 gap-px rounded-sm border border-border bg-sunken p-0.5 @md/main:ml-auto @3xl/main:ml-0"
      aria-label="Theme"
    >
      {THEME_CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          className="grid size-control-sm place-items-center rounded-xs text-fg-3 hover:text-fg aria-pressed:bg-raised aria-pressed:text-fg aria-pressed:shadow-raised"
          aria-pressed={value === choice.value}
          aria-label={choice.label}
          onClick={() => onChange(choice.value)}
          {...tip(choice.label, "")}
        >
          <Ic name={choice.icon} size={13} />
        </button>
      ))}
    </fieldset>
  );
}
