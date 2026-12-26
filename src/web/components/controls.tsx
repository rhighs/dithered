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
import PauseIcon from "@hugeicons/core-free-icons/PauseIcon";
import PlayIcon from "@hugeicons/core-free-icons/PlayIcon";
import PlusSignIcon from "@hugeicons/core-free-icons/PlusSignIcon";
import ShuffleIcon from "@hugeicons/core-free-icons/ShuffleIcon";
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
  useState,
} from "react";
import type { ThemePreference } from "../theme.ts";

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
} as const;

export type IconName = keyof typeof ICONS;

export function Ic({ name, size = 14 }: { name: IconName; size?: number }): ReactElement {
  return <HugeiconsIcon icon={ICONS[name]} size={size} strokeWidth={1.5} aria-hidden="true" />;
}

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
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="sec">
      <h5>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span>{title}</span>
          {count ? <span className="c">{count}</span> : null}
        </button>
      </h5>
      <div className="body" id={id} hidden={!open}>
        {children}
      </div>
    </section>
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
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode; tip?: string }[];
  value: T;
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
    <fieldset className="seg" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => {
        const hasVisibleText = typeof option.label === "string" || typeof option.label === "number";

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            aria-label={hasVisibleText ? undefined : option.tip}
            aria-description={hasVisibleText ? option.tip : undefined}
            title={option.tip}
            tabIndex={option.value === value ? 0 : -1}
            data-tip={option.tip}
            onClick={() => onChange(option.value)}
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
      className="sw"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <i />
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
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  const shown = format ? format(value) : step >= 1 ? String(Math.round(value)) : value.toFixed(2);

  return (
    <div className="rng">
      <label htmlFor={id} onDoubleClick={() => onChange(reset)} title="Double-click to reset">
        {label}
      </label>
      <output htmlFor={id}>{shown}</output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--pct": `${pct}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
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
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }): ReactElement {
  return <div className="row">{children}</div>;
}

export function QuickToggle({
  on,
  icon,
  label,
  keyHint,
  onClick,
}: {
  on: boolean;
  icon: IconName;
  label: string;
  keyHint: string;
  onClick: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="qt"
      aria-pressed={on}
      aria-label={label}
      data-tip={`${label} (${keyHint})`}
      onClick={onClick}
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
    <fieldset className="ca-theme" aria-label="Theme">
      {THEME_CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={value === choice.value}
          aria-label={choice.label}
          data-tip={choice.label}
          onClick={() => onChange(choice.value)}
        >
          <Ic name={choice.icon} size={13} />
        </button>
      ))}
    </fieldset>
  );
}
