import {
  ArrowDataTransferHorizontalIcon,
  Cancel01Icon,
  CodeIcon,
  ComputerIcon,
  ContrastIcon,
  Cursor01Icon,
  CursorDisabledIcon,
  DiceIcon,
  Download04Icon,
  FullScreenIcon,
  GridViewIcon,
  Image01Icon,
  ImageUploadIcon,
  Link01Icon,
  MinusSignIcon,
  Moon02Icon,
  PauseIcon,
  PlayIcon,
  PlusSignIcon,
  ShuffleIcon,
  SparklesIcon,
  Sun03Icon,
  Undo02Icon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type CSSProperties, type KeyboardEvent, type ReactElement, type ReactNode, useId, useState } from "react";

/* Control primitives, restated from the Superlens set canvas-agent uses
   (`.sec`, `.seg`, `.sw`, `.go`) so this app reads as the same family. */

/* Icons come from Hugeicons, the set canvas-agent uses, behind short local names. */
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

/** A collapsible pane section with an uppercase caption. */
export function Section({
  title,
  count,
  defaultOpen = true,
  children,
}: {
  title: string;
  count?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="sec">
      <h5>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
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

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** A radio group drawn as a segmented track. */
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
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const step = STEP[e.key];
    if (step === undefined) return;
    const idx = options.findIndex((o) => o.value === value);
    const next = options[(idx + step + options.length) % options.length];
    if (!next) return;
    e.preventDefault();
    onChange(next.value);
  };
  return (
    <div className="seg" role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.tip}
          tabIndex={o.value === value ? 0 : -1}
          data-tip={o.tip}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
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
    <button type="button" role="switch" className="sw" aria-checked={checked} onClick={() => onChange(!checked)}>
      <i />
      <span>{label}</span>
    </button>
  );
}

/** A labelled range with its value in mono; double-click the label to reset. */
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
  format?: (v: number) => string;
  onChange: (next: number) => void;
}): ReactElement {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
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
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/** A labelled native select, painted like the rest. */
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
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }): ReactElement {
  return <div className="row">{children}</div>;
}
