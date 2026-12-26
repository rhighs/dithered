import { type ReactElement, useState } from "react";
import { FORMATS, type Format, formatOf } from "../../core/params.ts";
import { Button } from "../components/button.tsx";
import { Ic, Section } from "../components/controls.tsx";
import { Caption } from "../components/field.tsx";
import { tip } from "../components/tooltip.tsx";

const FORMAT_GROUPS = [...new Set(FORMATS.map((entry) => entry.group))];

export function AspectGlyph({ width, height }: { width: number; height: number }): ReactElement {
  const scale = 14 / Math.max(width, height);
  return (
    <span className="grid size-4 shrink-0 place-items-center">
      <i
        className="rounded-2xs border-[1.5px] border-current opacity-80"
        style={{ width: Math.max(3, width * scale), height: Math.max(3, height * scale) }}
      />
    </span>
  );
}

function SizeInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (next: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (): void => {
    setDraft(null);
    if (draft && Number(draft) !== value) {
      onCommit(Number(draft));
    }
  };

  return (
    <input
      type="number"
      className="h-6.5 min-h-control-sm w-18 rounded-sm border border-border bg-surface px-2 font-mono text-sm"
      aria-label={label}
      value={draft ?? value}
      min={16}
      max={4096}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          commit();
        } else if (event.key === "Escape") {
          setDraft(null);
        }
      }}
    />
  );
}

export function FormatPanel({
  format,
  onChange,
}: {
  format: Format;
  onChange: (next: Format) => void;
}): ReactElement {
  return (
    <Section title="Format" count={`${format.width}×${format.height}`}>
      {FORMAT_GROUPS.filter((group) => group !== "Custom").map((group) => (
        <div key={group} className="flex flex-col gap-1">
          <Caption>{group}</Caption>
          <div className="flex flex-col gap-px">
            {FORMATS.filter((entry) => entry.group === group).map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="group flex min-h-control items-center gap-2 rounded-sm px-2 text-left text-fg-2 text-sm hover:bg-hover aria-pressed:bg-selected-bg aria-pressed:text-selected-fg"
                aria-pressed={format.id === entry.id}
                onClick={() => onChange(formatOf(entry.id))}
              >
                <AspectGlyph width={entry.width} height={entry.height} />
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                <span className="shrink-0 font-mono text-2xs text-fg-3 group-aria-pressed:text-selected-fg-2">
                  {entry.width}×{entry.height}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-col gap-1">
        <Caption>Custom</Caption>
        <div className="flex items-center gap-1.5 text-fg-3">
          <SizeInput
            label="Width"
            value={format.width}
            onCommit={(width) => onChange(formatOf("custom", { width, height: format.height }))}
          />
          <span>×</span>
          <SizeInput
            label="Height"
            value={format.height}
            onCommit={(height) => onChange(formatOf("custom", { width: format.width, height }))}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Swap width and height"
            onClick={() =>
              onChange(formatOf("custom", { width: format.height, height: format.width }))
            }
            {...tip("Rotate")}
          >
            <Ic name="swap" size={12} />
          </Button>
        </div>
      </div>
    </Section>
  );
}
